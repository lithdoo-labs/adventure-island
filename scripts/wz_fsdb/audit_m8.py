"""Audit the published map set's CMS079 mob and selected skill source closure.

This is a read-only WZ/FSDB inspection. It emits metadata, never WZ pixels or
source archives. A pinned local wzpy checkout is required for raw WZ parsing.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
DEFAULT_MAPS = REPO / "scripts/wz_fsdb/village-walk-map-ids.txt"
DEFAULT_ADVENTURE = REPO / "content/[FSDB]adventure"
SKILLS = ("0001000", "1001004", "2001004")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def scalar_children(node):
    return {child.name: child.value for child in node.children()}


def write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--maps", type=Path, default=DEFAULT_MAPS)
    parser.add_argument("--adventure", type=Path, default=DEFAULT_ADVENTURE)
    parser.add_argument("--life", type=Path, required=True, help="Converted [group]Life directory")
    parser.add_argument("--map-wz", type=Path, required=True)
    parser.add_argument("--mob-wz", type=Path, required=True)
    parser.add_argument("--skill-wz", type=Path, required=True)
    parser.add_argument("--archive", type=Path, help="Original client archive for source identity")
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--require-no-gaps", action="store_true", help="Fail if source gaps remain")
    args = parser.parse_args()

    ids = args.maps.read_text(encoding="utf-8").splitlines()
    if not ids or len(ids) != len(set(ids)) or any(len(x) != 9 or not x.isdigit() for x in ids):
        raise ValueError("invalid published map list")
    actual = {p.stem.removeprefix("map.") for p in (args.adventure / "[struct]map.Map").glob("map.*.json")}
    if actual != set(ids):
        raise ValueError(f"published map mismatch: missing={sorted(set(ids)-actual)}, extra={sorted(actual-set(ids))}")

    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def open_wz(path: Path):
        wz = WzFile.open(str(path), region="EMS")
        if wz.version != 79:
            raise ValueError(f"{path.name}: expected version 79, got {wz.version}")
        return wz

    map_wz, mob_wz, skill_wz = (open_wz(p) for p in (args.map_wz, args.mob_wz, args.skill_wz))
    try:
        map_images = defaultdict(list)
        for name, img in map_wz.root.walk_images():
            if name.startswith("Map/") and name.endswith(".img"):
                map_images[name.rsplit("/", 1)[-1][:-4]].append(img)
        mob_images = {name[:-4]: img for name, img in mob_wz.root.walk_images() if "/" not in name and name.endswith(".img")}
        skill_images = {name: img for name, img in skill_wz.root.walk_images()}

        map_rows = []
        placement_rows = []
        issues = []
        for map_id in ids:
            paths = map_images[map_id]
            if len(paths) != 1:
                raise ValueError(f"map {map_id}: raw WZ candidates {len(paths)}")
            life = paths[0].parse().child("life")
            native = [] if life is None else [scalar_children(row) for row in life.children()]
            source = args.life / f"{map_id}.jsonl"
            if not source.is_file():
                raise ValueError(f"missing converted Life: {map_id}")
            converted = [json.loads(line) for line in source.read_text(encoding="utf-8").splitlines() if line.strip()]
            if native != converted:
                raise ValueError(f"source Life differs from raw Map.wz: {map_id}")
            mobs = [(index, row) for index, row in enumerate(native) if row.get("type") == "m"]
            for index, row in mobs:
                template = row.get("id")
                if not isinstance(template, str) or len(template) != 7 or not template.isdigit():
                    issues.append(f"{map_id}/life/{index}: invalid mob id {template!r}")
                    continue
                if not all(isinstance(row.get(k), int) and not isinstance(row.get(k), bool) for k in ("x", "y")):
                    issues.append(f"{map_id}/life/{index}: invalid x/y")
                placement_rows.append({"map_id": map_id, "source_index": index, "mob_id": template,
                                       "x": row.get("x"), "y": row.get("y"), "fh": row.get("fh", ""),
                                       "f": row.get("f", ""), "cy": row.get("cy", ""),
                                       "rx0": row.get("rx0", ""), "rx1": row.get("rx1", ""),
                                       "mobTime": row.get("mobTime", ""), "hide": row.get("hide", "")})
            map_rows.append({"map_id": map_id, "life_rows": len(native), "mob_placements": len(mobs),
                             "mob_templates": len({row.get('id') for _, row in mobs}),
                             "published_map": "yes", "raw_life_match": "yes"})

        decoded = 0
        decode_errors = []

        def resolve_uol(node):
            seen = set()
            while isinstance(node, WzUolProperty):
                if id(node) in seen or node.parent is None:
                    return None
                seen.add(id(node))
                node = node.parent.get(str(node.value))
            return node

        def decode(frame, source_path):
            nonlocal decoded
            if frame.width < 1 or frame.height < 1 or not frame.has_pixels():
                decode_errors.append(f"{source_path}: empty canvas")
                return
            try:
                image = decode_canvas(frame, region="EMS")
                if image.size != (frame.width, frame.height):
                    raise ValueError("decoded dimensions differ")
                image.close()
                decoded += 1
            except Exception as exc:
                decode_errors.append(f"{source_path}: {type(exc).__name__}: {exc}")

        def inspect_frames(node, source_path):
            nonlocal decoded
            frames = [child for child in node.children() if child.name.isdigit()]
            canvases = []
            missing_rect = []
            missing_origin = []
            other_frames = []
            for frame in frames:
                frame = resolve_uol(frame)
                if not isinstance(frame, WzCanvasProperty):
                    other_frames.append(f"{source_path}: unresolved/non-canvas frame")
                    continue
                canvases.append(frame)
                lt, rb = frame.child("lt"), frame.child("rb")
                if lt is None or rb is None or len(lt.value) != 2 or len(rb.value) != 2 or lt.value[0] >= rb.value[0] or lt.value[1] >= rb.value[1]:
                    missing_rect.append(f"{source_path}/{frame.name}")
                if frame.child("origin") is None:
                    missing_origin.append(f"{source_path}/{frame.name}")
                decode(frame, f"{source_path}/{frame.name}")
            return len(frames), len(canvases), missing_rect, missing_origin, other_frames

        template_rows = []
        action_rows = []
        template_ids = sorted({row["mob_id"] for row in placement_rows})
        for mob_id in template_ids:
            image = mob_images.get(mob_id)
            if image is None:
                issues.append(f"Mob.wz/{mob_id}.img: missing")
                continue
            root = image.parse()
            link_chain = [mob_id]
            while True:
                info = root.child("info")
                link = None if info is None else info.child("link")
                if link is None:
                    break
                target = str(link.value).zfill(7)
                if target in link_chain or target not in mob_images:
                    issues.append(f"Mob.wz/{mob_id}.img: cyclic/missing link {target}")
                    break
                link_chain.append(target)
                root = mob_images[target].parse()
            actions = [child for child in root.children() if child.name != "info"]
            for action in actions:
                count, canvases, rects, origins, other = inspect_frames(action, f"Mob.wz/{link_chain[-1]}.img/{action.name}")
                action_rows.append({"mob_id": mob_id, "artwork_id": link_chain[-1], "action": action.name,
                                    "frames": count, "canvases": canvases, "missing_body_rects": len(rects),
                                    "missing_origins": len(origins), "non_canvas_frames": len(other)})
                if action.name not in ("regen",) and not action.name.startswith("die"):
                    issues.extend(f"missing gameplay body rect: {p}" for p in rects)
                issues.extend(f"missing origin: {p}" for p in origins)
                issues.extend(f"non canvas frame: {p}" for p in other)
            info = image.parse().child("info")
            speed = None if info is None or info.child("speed") is None else info.child("speed").value
            template_rows.append({"mob_id": mob_id, "artwork_id": link_chain[-1], "link_chain": ">".join(link_chain),
                                  "speed": "" if speed is None else speed,
                                  "actions": "|".join(child.name for child in actions),
                                  "action_count": len(actions), "frame_count": sum(x["frames"] for x in action_rows if x["mob_id"] == mob_id),
                                  "canvas_count": sum(x["canvases"] for x in action_rows if x["mob_id"] == mob_id),
                                  "body_rect_gaps": sum(x["missing_body_rects"] for x in action_rows if x["mob_id"] == mob_id),
                                  "has_move": int(any(child.name == "move" for child in actions)),
                                  "has_fly": int(any(child.name == "fly" for child in actions)),
                                  "has_stand": int(any(child.name == "stand" for child in actions)),
                                  "has_hit": int(any(child.name.startswith("hit") for child in actions)),
                                  "has_die": int(any(child.name.startswith("die") for child in actions))})

        skill_rows = []
        for skill_id in SKILLS:
            matches = []
            for book_name, image in skill_images.items():
                if not book_name.endswith(".img") or book_name == "ItemSkill.img":
                    continue
                book = image.parse()
                skill_group = book.child("skill")
                candidate = None if skill_group is None else skill_group.child(skill_id)
                if candidate is not None:
                    matches.append((book_name, candidate))
            if len(matches) != 1:
                issues.append(f"Skill.wz/{skill_id}: expected one source, found {len(matches)}")
                continue
            book, skill = matches[0]
            names = [child.name for child in skill.children()]
            visual = []
            visual_canvases = 0
            seen_canvases = set()

            def inspect_visual(node, path):
                nonlocal visual_canvases
                node = resolve_uol(node)
                if node is None:
                    issues.append(f"Skill.wz/{book}/{skill_id}/{path}: unresolved UOL")
                    return
                if isinstance(node, WzCanvasProperty):
                    if id(node) not in seen_canvases:
                        seen_canvases.add(id(node))
                        visual_canvases += 1
                        decode(node, f"Skill.wz/{book}/{skill_id}/{path}")
                    return
                for child in node.children():
                    inspect_visual(child, path + "/" + child.name)

            for child in skill.children():
                if child.name in ("effect", "hit", "ball", "affected"):
                    visual.append(child.name)
                    inspect_visual(child, child.name)
                elif child.name == "level":
                    for level in child.children():
                        for branch in level.children():
                            if branch.name in ("effect", "hit", "ball", "affected"):
                                visual.append("level/" + level.name + "/" + branch.name)
                                inspect_visual(branch, "level/" + level.name + "/" + branch.name)
            skill_rows.append({"skill_id": skill_id, "book": book,
                               "branches": "|".join(names), "visual_branches": "|".join(visual),
                               "visual_branch_count": len(visual), "visual_canvases": visual_canvases})

        args.out.mkdir(parents=True, exist_ok=True)
        write_csv(args.out / "maps.csv", map_rows, ["map_id", "life_rows", "mob_placements", "mob_templates", "published_map", "raw_life_match"])
        write_csv(args.out / "placements.csv", placement_rows, ["map_id", "source_index", "mob_id", "x", "y", "fh", "f", "cy", "rx0", "rx1", "mobTime", "hide"])
        write_csv(args.out / "mob-templates.csv", template_rows, ["mob_id", "artwork_id", "link_chain", "speed", "actions", "action_count", "frame_count", "canvas_count", "body_rect_gaps", "has_move", "has_fly", "has_stand", "has_hit", "has_die"])
        write_csv(args.out / "mob-actions.csv", action_rows, ["mob_id", "artwork_id", "action", "frames", "canvases", "missing_body_rects", "missing_origins", "non_canvas_frames"])
        write_csv(args.out / "skill-candidates.csv", skill_rows, ["skill_id", "book", "branches", "visual_branches", "visual_branch_count", "visual_canvases"])
        report = {"source": {"archiveSha256": sha256(args.archive) if args.archive else None,
                             "mapWzSha256": sha256(args.map_wz), "mobWzSha256": sha256(args.mob_wz),
                             "skillWzSha256": sha256(args.skill_wz), "wzVersion": 79, "region": "EMS"},
                  "counts": {"publishedMaps": len(ids), "mapsWithMobs": sum(bool(x["mob_placements"]) for x in map_rows),
                             "placements": len(placement_rows), "templates": len(template_ids),
                             "templatesResolved": len(template_rows), "mobActions": len(action_rows),
                             "canvasDecodePasses": decoded, "skillCandidates": len(skill_rows),
                             "skillVisualCanvases": sum(x["visual_canvases"] for x in skill_rows)},
                  "issues": sorted(set(issues)), "decodeErrors": sorted(set(decode_errors)),
                  "notes": ["Life rows match raw Map.wz for every published map; records are source metadata, not live spawn authority.",
                            "Action availability and body rectangles do not establish mob AI, contact damage, or skill timing.",
                            "Mob/Skill assets are audited in source WZ but not yet published in [FSDB]adventure."]}
        (args.out / "summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps(report["counts"], ensure_ascii=False))
        print(f"issues={len(report['issues'])} decodeErrors={len(report['decodeErrors'])}")
        if decode_errors or (args.require_no_gaps and issues):
            raise SystemExit(2)
    finally:
        skill_wz.close()
        mob_wz.close()
        map_wz.close()


if __name__ == "__main__":
    main()
