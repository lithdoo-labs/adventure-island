"""Read-only CMS079 NPC/content audit; emits metadata, never runtime content.

Run with an existing wz-python checkout. No archive or source file is modified.
Numeric frame names, source child order and raw missing values remain distinct.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
EXPECTED = {
    "Map": "9e0d2a0fcecac2c99ee3cb15b03c41b5617d7d0637b55fb132f0eeed27155f69",
    "String": "76aa28a540296c91633f097c9429caa2f16e0f7d0a8d9d0f449192ec51abc510",
    "Npc": "19562193d7cb93213110f4a54cc62568ec536251e8b7d546bd3915b3a009df65",
    "UI": "f5d804c30a707c968d1d7d1f522935cd7c3fd455e3d02891e996abc7c033848d",
    "Quest": "48716b137d84b7e80dc4e6a4ef7e1cf4f908e90370d48ad4cb9aad9052fbeffe",
}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def raw(node):
        if node is None:
            return None
        if isinstance(node, WzUolProperty):
            return {"uol": node.value}
        children = node.children()
        if children:
            return {c.name: raw(c) for c in children}
        return node.value

    def path_of(node):
        parts = []
        while node is not None:
            parts.append(node.name)
            node = node.parent
        return "/".join(reversed(parts))

    def resolve_uol(node):
        chain, seen = [], set()
        while isinstance(node, WzUolProperty):
            if id(node) in seen or len(chain) >= 64:
                return None, chain, "uol-cycle-or-limit"
            seen.add(id(node))
            chain.append({"path": path_of(node), "value": node.value})
            node = node.parent.get(str(node.value)) if node.parent else None
        return node, chain, None if node is not None else "missing-uol-target"

    files, sources = {}, {}
    try:
        for name, expected in EXPECTED.items():
            path = args.source_root / (name + ".wz")
            identity = sha(path)
            if identity != expected:
                raise ValueError(f"{name}.wz: unexpected source SHA-256")
            wz = WzFile.open(str(path), region="EMS")
            files[name] = wz
            if wz.version != 79:
                raise ValueError(f"{name}.wz: expected version 79")
            sources[name] = {"file": name + ".wz", "bytes": path.stat().st_size,
                             "sha256": identity, "version": wz.version}
        images = {name: dict(wz.root.walk_images()) for name, wz in files.items()}
        ids_path = REPO / "scripts/wz_fsdb/village-walk-map-ids.txt"
        ids = ids_path.read_text(encoding="utf-8").splitlines()
        if len(ids) != 122 or len(set(ids)) != 122:
            raise ValueError("expected the reviewed 122-map set")
        map_images = {}
        for name, img in images["Map"].items():
            if name.startswith("Map/") and name.endswith(".img"):
                mid = name.rsplit("/", 1)[-1][:-4]
                map_images.setdefault(mid, []).append((name, img))
        maps, placements, map_roots = [], [], {}
        issues, canvases, pixel_cache = [], {}, {}
        templates, artwork_ids = {}, set()

        def audit_canvas(node, reference):
            target, chain, error = resolve_uol(node)
            row = {"sourcePath": reference, "sourceType": type(node).__name__,
                   "uolChain": chain}
            if error or not isinstance(target, WzCanvasProperty):
                row["error"] = error or "not-canvas"
                issues.append({"path": reference, "code": row["error"]})
                return row
            identity = path_of(target)
            row.update({"resolvedPath": identity, "width": target.width,
                        "height": target.height, "fields": raw(target)})
            if identity not in canvases:
                try:
                    if not target.has_pixels():
                        raise ValueError("canvas without pixel payload")
                    image = decode_canvas(target, region="EMS").convert("RGBA")
                    if image.size != (target.width, target.height):
                        raise ValueError("canvas size mismatch")
                    rgba = image.tobytes()
                    info = {"width": image.width, "height": image.height,
                            "rgbaBytes": len(rgba), "rgbaSha256": hashlib.sha256(rgba).hexdigest()}
                    pixel_cache[identity] = image if args.preview and reference.startswith("UI.wz:") else None
                    if pixel_cache[identity] is None:
                        image.close()
                    canvases[identity] = info
                except Exception as exc:
                    issues.append({"path": reference, "code": "decode-error", "detail": str(exc)})
                    canvases[identity] = {"error": str(exc)}
            row["pixels"] = canvases[identity]
            return row

        def audit_tree(node, reference, stack=()):
            target, _, error = resolve_uol(node)
            if error:
                issues.append({"path": reference, "code": error})
                return []
            if isinstance(target, WzCanvasProperty):
                return [audit_canvas(node, reference)]
            if id(target) in stack:
                issues.append({"path": reference, "code": "recursive-uol"})
                return []
            rows = []
            for child in target.children():
                rows.extend(audit_tree(child, reference + "/" + child.name, stack + (id(target),)))
            return rows

        for mid in ids:
            candidates = map_images.get(mid, [])
            if len(candidates) != 1:
                raise ValueError(f"{mid}: missing/duplicate raw map")
            img_path, img = candidates[0]
            root = img.parse()
            map_roots[mid] = root
            life = root.child("life")
            rows = [] if life is None else life.children()
            local = []
            footholds = {}
            fh_root = root.child("foothold")
            if fh_root:
                for layer in fh_root.children():
                    for group in layer.children():
                        for fh in group.children():
                            footholds[fh.name] = {"layer": layer.name, "group": group.name, **raw(fh)}
            for order, entry in enumerate(rows):
                fields = raw(entry)
                if fields.get("type") != "n":
                    continue
                npc_id = fields.get("id")
                if not isinstance(npc_id, str) or len(npc_id) != 7 or not npc_id.isdigit():
                    raise ValueError(f"invalid NPC id {mid}/{entry.name}")
                p = {"mapId": mid, "sourceIndex": entry.name, "sourceOrder": order,
                     "sourcePath": f"Map.wz:{img_path}/life/{entry.name}", "fields": fields}
                fh = footholds.get(str(fields.get("fh")))
                p["authoredFoothold"] = fh
                if fh and fh["x2"] > fh["x1"]:
                    x = max(fh["x1"], min(fh["x2"], fields["x"]))
                    y = fh["y1"] + (x - fh["x1"]) * (fh["y2"] - fh["y1"]) / (fh["x2"] - fh["x1"])
                    p["finiteFloorComparison"] = {"x": x, "y": y, "rawYMinusFloor": fields["y"] - y,
                                                   "cyMinusFloor": fields.get("cy", y) - y}
                local.append(p)
                placements.append(p)
            maps.append({"mapId": mid, "sourcePath": "Map.wz:" + img_path,
                         "lifeRows": len(rows), "npcCount": len(local),
                         "npcSourceIndices": [p["sourceIndex"] for p in local]})

        string_root = images["String"]["Npc.img"].parse()
        for nid in sorted({p["fields"]["id"] for p in placements}):
            root = images["Npc"].get(nid + ".img")
            if root is None:
                issues.append({"path": "Npc.wz:" + nid + ".img", "code": "missing-template"})
                templates[nid] = {"error": "missing-template"}
                continue
            original = root.parse()
            chain, seen, current, info = [], set(), original, raw(original.child("info")) or {}
            current_id = nid
            while True:
                if current_id in seen or len(chain) >= 64:
                    issues.append({"path": nid, "code": "template-link-cycle-or-limit"})
                    break
                seen.add(current_id)
                artwork_ids.add(current_id)
                ci = raw(current.child("info")) or {}
                chain.append({"npcId": current_id, "info": ci})
                link = ci.get("link")
                if link is None:
                    break
                current_id = str(link).zfill(7)
                linked = images["Npc"].get(current_id + ".img")
                if linked is None:
                    issues.append({"path": nid, "code": "missing-template-link", "target": current_id})
                    break
                current = linked.parse()
            # Audit all reachable artwork, without adopting recursive or single-hop runtime semantics.
            actions = {}
            for cid in sorted(seen):
                ar = images["Npc"][cid + ".img"].parse()
                for action in ar.children():
                    if action.name == "info":
                        continue
                    frames = audit_tree(action, f"Npc.wz:{cid}.img/{action.name}")
                    actions[cid + "/" + action.name] = {"fields": raw(action) if not frames else None,
                        "frameReferences": frames}
            strings = string_root.child(str(int(nid)))
            auxiliary = audit_tree(original.child("info"), f"Npc.wz:{nid}.img/info") if original.child("info") else []
            templates[nid] = {"info": info, "linkChain": chain, "actions": actions,
                              "auxiliaryFrameReferences": auxiliary,
                              "stringSource": f"String.wz:Npc.img/{int(nid)}", "strings": raw(strings)}

        ui_root = images["UI"]["UIWindow.img"].parse()
        quest_icon = ui_root.child("QuestIcon")
        markers = {} if quest_icon is None else {
            state.name: {"sourcePath": "UI.wz:UIWindow.img/QuestIcon/" + state.name,
                         "frames": audit_tree(state, "UI.wz:UIWindow.img/QuestIcon/" + state.name)}
            for state in quest_icon.children()}
        tv_image = images["UI"].get("MapleTV.img")
        tv_root = tv_image.parse() if tv_image else None
        maple_tv = {"sourcePath": "UI.wz:MapleTV.img", "branches": {
            branch.name: audit_tree(branch, "UI.wz:MapleTV.img/" + branch.name)
            for branch in tv_root.children()}} if tv_root else None
        quest_check = images["Quest"]["Check.img"].parse()
        quest_info = images["Quest"]["QuestInfo.img"].parse()
        npc_ids = set(templates)
        endpoints = []
        for quest in quest_check.children():
            for stage in quest.children():
                field = stage.child("npc")
                if field is None or str(field.value).zfill(7) not in npc_ids:
                    continue
                nid = str(field.value).zfill(7)
                endpoints.append({"questId": quest.name, "stage": stage.name, "npcId": nid,
                    "sourcePath": f"Quest.wz:Check.img/{quest.name}/{stage.name}",
                    "conditions": raw(stage), "questInfo": raw(quest_info.child(quest.name))})

        frames = [f for t in templates.values() for a in t.get("actions", {}).values()
                  for f in a["frameReferences"]]
        marker_frames = [f for m in markers.values() for f in m["frames"]]
        auxiliary_frames = [f for t in templates.values() for f in t.get("auxiliaryFrameReferences", [])]
        tv_frames = [f for branch in maple_tv["branches"].values() for f in branch] if maple_tv else []
        all_frames = frames + marker_frames + auxiliary_frames + tv_frames
        summary = {"maps": len(maps), "mapsWithNpcs": sum(m["npcCount"] > 0 for m in maps),
            "placements": len(placements), "templates": len(templates), "reachableArtworkIds": len(artwork_ids),
            "linkedTemplates": sum(len(t.get("linkChain", [])) > 1 for t in templates.values()),
            "hiddenPlacements": sum(bool(p["fields"].get("hide", 0)) for p in placements),
            "placementHideAbsent": sum("hide" not in p["fields"] for p in placements),
            "templateInfoKeys": dict(sorted(Counter(k for t in templates.values() for k in t.get("info", {})).items())),
            "npcFrameReferences": len(frames), "markerStates": len(markers), "markerFrameReferences": len(marker_frames),
            "npcAuxiliaryFrameReferences": len(auxiliary_frames), "mapleTvFrameReferences": len(tv_frames),
            "uniqueSourceCanvases": len(canvases),
            "uniquePixelHashes": len({c.get("rgbaSha256") for c in canvases.values() if "rgbaSha256" in c}),
            "sourceRgbaBytes": sum(c.get("rgbaBytes", 0) for c in canvases.values()),
            "missingDelayReferences": sum("delay" not in f.get("fields", {}) for f in all_frames),
            "explicitZeroDelayReferences": sum(f.get("fields", {}).get("delay") in (0, "0") for f in all_frames),
            "delayTypes": dict(Counter(type(f.get("fields", {}).get("delay")).__name__ for f in all_frames)),
            "nameMissingOrEmpty": [n for n, t in templates.items() if not (t.get("strings") or {}).get("name")],
            "functionPresent": sum(bool((t.get("strings") or {}).get("func")) for t in templates.values()),
            "questEndpointReferences": len(endpoints), "issues": len(issues)}
        result = {"schemaVersion": 1, "scope": "source-audit-only; not adoption, runtime or publication",
            "sources": sources, "mapListSha256": sha(ids_path),
            "parserSources": {p: sha(args.wzpy_root / p) for p in ["wzpy/properties.py", "wzpy/canvas.py", "wzpy/wz_file.py"]},
            "summary": summary, "maps": maps, "placements": placements, "templates": templates,
            "markers": markers, "mapleTV": maple_tv, "questEndpointCandidates": endpoints, "issues": issues}
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        if args.preview:
            from PIL import Image, ImageDraw
            sheet = Image.new("RGBA", (800, 120 * max(1, len(markers))), (40, 50, 65, 255))
            draw = ImageDraw.Draw(sheet)
            for y, (state, mark) in enumerate(markers.items()):
                draw.text((8, y * 120 + 5), "QuestIcon/" + state, fill="white")
                x = 110
                for frame in mark["frames"]:
                    image = pixel_cache.get(frame.get("resolvedPath"))
                    if image is not None and x + image.width <= 795:
                        sheet.alpha_composite(image, (x, y * 120 + 25))
                        x += image.width + 12
            args.preview.parent.mkdir(parents=True, exist_ok=True)
            sheet.save(args.preview)
            sheet.close()
        for image in pixel_cache.values():
            if image is not None:
                image.close()
        print(json.dumps({"output": str(args.output), "sha256": sha(args.output), **summary}, ensure_ascii=False))
    finally:
        for wz in files.values():
            wz.close()


if __name__ == "__main__":
    main()
