"""Publish mob source records used by the released maps from a CMS079 client.

This publishes authored placements, mob metadata, and animation canvases. It
does not infer gameplay collision boxes, spawn rules, AI, or drop rates.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
EXPECTED_MAP_SHA256 = "9e0d2a0fcecac2c99ee3cb15b03c41b5617d7d0637b55fb132f0eeed27155f69"
EXPECTED_MOB_SHA256 = "6d5503fb78ec5a94f9f714d8712ab36b47257ac0b9ad8640e016e10fe67826ec"
EXPECTED_STRING_SHA256 = "76aa28a540296c91633f097c9429caa2f16e0f7d0a8d9d0f449192ec51abc510"
TABLES = {
    "[struct]mob.Mob": "CMS079 怪物原始属性、名称及资源链接；碰撞矩形缺失时标为 source-incomplete。",
    "[group]mob.Placement": "Map.wz/life 中 type=m 的原始刷怪放置记录；不是运行时刷新指令。",
    "[group]mob.ActionFrame": "Mob.wz 动作帧、原始属性及资源引用；source-absent 不提供碰撞矩形。",
    "[resource]Mob": "Mob.wz 怪物动画画布；逻辑资源 key 为 mob/<artworkId>/<action>/<frame>。",
}
SCHEMA = {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object",
          "additionalProperties": {"anyOf": [{"type": kind} for kind in
                                          ("null", "boolean", "number", "string", "array", "object")]}}


def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def write_rows(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows),
                    encoding="utf-8", newline="\n")


def content_digest(root: Path) -> str:
    """Hash every published table byte in sorted, relative-path order."""
    result = hashlib.sha256()
    for table in sorted(TABLES):
        for path in sorted((root / table).rglob("*")):
            if path.is_dir() and not path.is_symlink():
                continue
            if not path.is_file() or path.is_symlink():
                raise ValueError(f"invalid mob content file: {path}")
            relative = path.relative_to(root).as_posix().encode("utf-8")
            result.update(relative + b"\0" + bytes.fromhex(digest(path)))
    return result.hexdigest()


def property_value(node):
    # WzSubProperty.value is None even when it contains authored children.
    children = list(node.children())
    if children:
        return {item.name: property_value(item) for item in children}
    value = node.value
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, (tuple, list)):
        return list(value)
    raise ValueError(f"unhandled mob property {node.name}: {type(value).__name__}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--maps", type=Path, default=REPO / "scripts/wz_fsdb/village-walk-map-ids.txt")
    parser.add_argument("--life", type=Path, help="Audited CMS079 [group]Life directory; required for full import")
    parser.add_argument("--map-wz", type=Path, help="Required for full import")
    parser.add_argument("--mob-wz", type=Path, required=True)
    parser.add_argument("--string-wz", type=Path, help="Required for full import")
    parser.add_argument("--ordinary-only", action="store_true", help="Only add ordinary attack definitions and auxiliary artwork; never import MobSkill")
    parser.add_argument("--source-fsdb", type=Path, default=REPO / "content/[FSDB]adventure",
                        help="Existing audited map/template/body source for ordinary-only mode")
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="New, empty FSDB root; stage before publishing")
    args = parser.parse_args()

    if args.out.exists() and any(args.out.iterdir()):
        raise ValueError(f"output must be empty: {args.out}")
    if args.ordinary_only:
        if any(value is not None for value in (args.life, args.map_wz, args.string_wz)):
            parser.error("--ordinary-only does not accept --life, --map-wz or --string-wz")
        from import_mob_ordinary_content import import_ordinary_content
        manifest = import_ordinary_content(args.mob_wz, args.wzpy_root, args.source_fsdb, args.out)
        print(json.dumps(manifest, ensure_ascii=False))
        return
    if any(value is None for value in (args.life, args.map_wz, args.string_wz)):
        parser.error("full import requires --life, --map-wz and --string-wz")
    if digest(args.map_wz) != EXPECTED_MAP_SHA256:
        raise ValueError("Map.wz differs from the audited CMS079 source")
    if digest(args.mob_wz) != EXPECTED_MOB_SHA256:
        raise ValueError("Mob.wz differs from the audited CMS079 source")
    if digest(args.string_wz) != EXPECTED_STRING_SHA256:
        raise ValueError("String.wz differs from the audited CMS079 source")
    map_ids = args.maps.read_text(encoding="utf-8").splitlines()
    if len(map_ids) != 122 or len(set(map_ids)) != len(map_ids) or any(len(x) != 9 or not x.isdigit() for x in map_ids):
        raise ValueError("expected 122 distinct nine-digit published maps")

    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def properties(node):
        return {child.name: property_value(child) for child in node.children()}

    def resolve(node):
        seen = set()
        while isinstance(node, WzUolProperty):
            if id(node) in seen or node.parent is None:
                raise ValueError("cyclic or unparented mob frame UOL")
            seen.add(id(node))
            node = node.parent.get(str(node.value))
            if node is None:
                raise ValueError("unresolved mob frame UOL")
        return node

    map_wz = WzFile.open(str(args.map_wz), region="EMS")
    if map_wz.version != 79:
        map_wz.close()
        raise ValueError("expected CMS079 Map.wz")
    map_images = {}
    for path, image in map_wz.root.walk_images():
        if path.startswith("Map/") and path.endswith(".img"):
            map_images.setdefault(path.rsplit("/", 1)[-1][:-4], []).append(image)
    placements = {}
    mob_ids = set()
    for map_id in map_ids:
        if not (REPO / "content/[FSDB]adventure/[struct]map.Map" / f"map.{map_id}.json").is_file():
            raise ValueError(f"unpublished map {map_id}")
        source = args.life / f"{map_id}.jsonl"
        if not source.is_file():
            raise ValueError(f"missing Life rows for {map_id}")
        rows = [json.loads(line) for line in source.read_text(encoding="utf-8").splitlines() if line.strip()]
        native_images = map_images.get(map_id, [])
        if len(native_images) != 1:
            raise ValueError(f"expected one Map.wz source for {map_id}, got {len(native_images)}")
        native_life = native_images[0].parse().child("life")
        native_rows = ([] if native_life is None else
                       [{child.name: property_value(child) for child in item.children()}
                        for item in native_life.children()])
        if rows != native_rows:
            raise ValueError(f"converted Life differs from Map.wz: {map_id}")
        selected = []
        for source_index, row in enumerate(rows):
            if row.get("type") != "m":
                continue
            mob_id = row.get("id")
            if not isinstance(mob_id, str) or len(mob_id) != 7 or not mob_id.isdigit():
                raise ValueError(f"invalid mob ID in {map_id}/life/{source_index}")
            mob_ids.add(mob_id)
            selected.append({"sourceIndex": source_index, **row})
        placements[map_id] = selected

    map_wz.close()
    wz = WzFile.open(str(args.mob_wz), region="EMS")
    strings = WzFile.open(str(args.string_wz), region="EMS")
    try:
        if wz.version != 79 or strings.version != 79:
            raise ValueError("expected CMS079 Mob.wz and String.wz")
        name_images = [image for path, image in strings.root.walk_images() if path == "Mob.img"]
        if len(name_images) != 1:
            raise ValueError("String.wz must contain exactly one Mob.img")
        names = name_images[0].parse()
        images = {name[:-4]: image for name, image in wz.root.walk_images()
                  if "/" not in name and name.endswith(".img")}
        templates = {}
        frames = {}
        resources = {}
        for mob_id in sorted(mob_ids):
            if mob_id not in images:
                raise ValueError(f"missing Mob.wz/{mob_id}.img")
            name_node = names.child(mob_id)
            name_value = None if name_node is None else name_node.child("name")
            if (name_value is None or not isinstance(name_value.value, str)
                    or not name_value.value.strip() or "\ufffd" in name_value.value):
                raise ValueError(f"missing String.wz/Mob.img/{mob_id}/name")
            source_root = images[mob_id].parse()
            source_info = source_root.child("info")
            if source_info is None:
                raise ValueError(f"missing Mob.wz/{mob_id}.img/info")
            chain = [mob_id]
            artwork = source_root
            while artwork.child("info") and artwork.child("info").child("link"):
                target = str(artwork.child("info").child("link").value).zfill(7)
                if target in chain or target not in images:
                    raise ValueError(f"invalid mob artwork link: {chain} -> {target}")
                chain.append(target)
                artwork = images[target].parse()
            actions = [item for item in artwork.children() if item.name != "info"]
            output_frames = []
            missing_rects = 0
            for action in actions:
                numbered = [item for item in action.children() if item.name.isdigit()]
                if len({item.name for item in numbered}) != len(numbered):
                    raise ValueError(f"duplicate frame keys in {mob_id}/{action.name}")
                for frame_node in sorted(numbered, key=lambda item: int(item.name)):
                    canvas = resolve(frame_node)
                    if not isinstance(canvas, WzCanvasProperty) or canvas.width < 1 or canvas.height < 1 or not canvas.has_pixels():
                        raise ValueError(f"invalid canvas in {mob_id}/{action.name}/{frame_node.name}")
                    raw = properties(canvas)
                    origin = raw.get("origin")
                    if not isinstance(origin, list) or len(origin) != 2:
                        raise ValueError(f"missing origin in {mob_id}/{action.name}/{frame_node.name}")
                    lt, rb = raw.get("lt"), raw.get("rb")
                    has_rect = (isinstance(lt, list) and isinstance(rb, list) and len(lt) == len(rb) == 2
                                and lt[0] < rb[0] and lt[1] < rb[1])
                    if (lt is None) != (rb is None) or (lt is not None and not has_rect):
                        raise ValueError(f"invalid body rectangle in {mob_id}/{action.name}/{frame_node.name}")
                    if not has_rect and action.name not in ("regen",) and not action.name.startswith("die"):
                        missing_rects += 1
                    resource = f"mob/{chain[-1]}/{action.name}/{frame_node.name}"
                    dimensions = (canvas.width, canvas.height)
                    if resource in resources:
                        if resources[resource] != dimensions:
                            raise ValueError(f"linked mob resource dimensions differ: {resource}")
                    else:
                        image = decode_canvas(canvas, region="EMS")
                        if image.size != dimensions:
                            raise ValueError(f"canvas dimensions differ: {resource}")
                        target = args.out / "[resource]Mob" / f"{resource}.png"
                        target.parent.mkdir(parents=True, exist_ok=True)
                        image.save(target, format="PNG", compress_level=1)
                        image.close()
                        resources[resource] = dimensions
                    output_frames.append({"action": action.name, "frame": frame_node.name,
                                          "width": canvas.width, "height": canvas.height,
                                          "resource": resource, "properties": raw,
                                          "bodyRectStatus": "source" if has_rect else "source-absent"})
            templates[mob_id] = {"mobId": mob_id, "name": name_value.value,
                                 "artworkId": chain[-1], "linkChain": chain,
                                 "info": properties(source_info), "actions": [item.name for item in actions],
                                 "missingGameplayBodyRects": missing_rects,
                                 "gameplayBodyRectStatus": "source-incomplete" if missing_rects else "source-complete"}
            frames[mob_id] = output_frames

        # The caller stages into a new directory and promotes it only after
        # checking the manifest. A failed run leaves incomplete staging data.
        for map_id, rows in placements.items():
            if rows:
                write_rows(args.out / "[group]mob.Placement" / f"map.{map_id}.jsonl", rows)
        for mob_id, record in templates.items():
            write_json(args.out / "[struct]mob.Mob" / f"mob.{mob_id}.json", record)
            write_rows(args.out / "[group]mob.ActionFrame" / f"mob.{mob_id}.jsonl", frames[mob_id])
        for table, description in TABLES.items():
            folder = args.out / table
            folder.mkdir(parents=True, exist_ok=True)
            (folder / ".desc.meta").write_text(description + "\n", encoding="utf-8", newline="\n")
            if not table.startswith("[resource]"):
                write_json(folder / ".info.meta", SCHEMA)
        write_json(args.out / "mob-import-manifest.json", {
            "source": "CMS079/Mob.wz + String.wz/Mob.img + Map.wz/Life",
            "mapSha256": EXPECTED_MAP_SHA256, "mobSha256": EXPECTED_MOB_SHA256,
            "stringSha256": EXPECTED_STRING_SHA256,
            "maps": len(map_ids), "mapsWithMobs": sum(bool(rows) for rows in placements.values()),
            "placements": sum(map(len, placements.values())), "templates": len(templates),
            "frames": sum(map(len, frames.values())), "resources": len(resources), "missingGameplayBodyRects": sum(
                item["missingGameplayBodyRects"] for item in templates.values()),
            "contentSha256": content_digest(args.out),
        })
        print(json.dumps(json.loads((args.out / "mob-import-manifest.json").read_text(encoding="utf-8"))))
    finally:
        strings.close()
        wz.close()


if __name__ == "__main__":
    main()
