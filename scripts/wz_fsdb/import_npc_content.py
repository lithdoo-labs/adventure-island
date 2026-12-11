"""M87 raw NPC source export, restricted to new .work staging directories.

Re-runs the pinned read-only source audit; exports raw records and source-canvas
PNGs, never adoption decisions, derived delays, display plans or runtime code.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

REPO = Path(__file__).resolve().parents[2]
AUDIT_SCRIPT = REPO / "research/scripts/audit_m87_npc.py"
AUDIT_SCRIPT_SHA = "47234fd56ec837853b6393298e8ad54f83b9f963823549318460ff7bcb648edc"
AUDIT = REPO / "design/references/M8.7-NPC-CONTENT-AUDIT.json"
AUDIT_SHA = "bfeadd719727c351b0ef0e9b3c78c29ca55415545317822c5ef6519c9001467b"


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def reviewed_bytes(data, expected, why):
    """Return the reviewed bytes of a UTF-8 text, or fail.

    The reviewed identities were recorded on one machine. Git stores LF, so the
    same text is accepted as LF or CRLF and returned in the reviewed form; any
    other byte difference is the reported error.
    """
    if hashlib.sha256(data).hexdigest() == expected:
        return data
    text = data.replace(b"\r\n", b"\n")
    for candidate in (text, text.replace(b"\n", b"\r\n")):
        if hashlib.sha256(candidate).hexdigest() == expected:
            return candidate
    raise ValueError(why)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8", newline="\n")


def write_rows(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(row, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")) + "\n" for row in rows),
                    encoding="utf-8", newline="\n")


def require_staging(out):
    out = Path(out).absolute()
    work = REPO / ".work"
    if (work.is_symlink() or work.is_junction() or out.name != "[FSDB]adventure"
            or not out.resolve().is_relative_to(work.resolve())):
        raise ValueError("output must be a new .work staging [FSDB]adventure")
    current = out
    while current != work:
        if current.is_symlink() or current.is_junction():
            raise ValueError("staging indirection is forbidden")
        current = current.parent
        if current == current.parent:
            raise ValueError("staging must stay within .work")
    if out.exists():
        raise ValueError("output must not exist; existing staging is preserved")
    return out


def source_resource(archive, resolved):
    parts = resolved.split("/")
    if (archive not in ("Npc", "UI") or len(parts) < 2 or not parts[0].endswith(".img")
            or any(not re.fullmatch(r"[A-Za-z0-9_\-０-９]+", part) for part in
                   [parts[0][:-4], *parts[1:]])):
        raise ValueError("invalid source canvas resource path")
    if archive == "Npc" and not re.fullmatch(r"[0-9]{7}", parts[0][:-4]):
        raise ValueError("invalid NPC artwork id")
    if archive == "UI" and parts[0] not in ("UIWindow.img", "MapleTV.img"):
        raise ValueError("UI canvas outside reviewed images")
    return {"namespace": "resource.Npc" if archive == "Npc" else "resource.NpcUi",
            "key": ("npc/" if archive == "Npc" else "npcUi/") +
                   "/".join([parts[0][:-4], *parts[1:]])}


def resolve_uol(node, uol_type):
    chain, seen = [], set()
    while isinstance(node, uol_type):
        if id(node) in seen or len(chain) >= 64 or node.parent is None:
            raise ValueError("cyclic or unparented UOL")
        seen.add(id(node))
        chain.append({"path": node_path(node), "value": node.value})
        node = node.parent.get(str(node.value))
    if node is None:
        raise ValueError("missing UOL target")
    return node, chain


def node_path(node):
    parts = []
    while node is not None:
        parts.append(node.name)
        node = node.parent
    return "/".join(reversed(parts))


def raw(node, uol_type):
    if node is None:
        return None
    if isinstance(node, uol_type):
        return {"uol": node.value}
    children = node.children()
    if children:
        return {c.name: raw(c, uol_type) for c in children}
    return list(node.value) if isinstance(node.value, tuple) else node.value


def schema(properties):
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object",
            "additionalProperties": False, "required": list(properties), "properties": properties}


STRING = {"type": "string"}
OBJECT = {"type": "object"}
ARRAY = {"type": "array"}
FRAME_SCHEMA = schema({"sourcePath": STRING, "sourceType": STRING, "uolChain": ARRAY,
                       "resolvedPath": STRING, "width": {"type": "integer", "minimum": 1},
                       "height": {"type": "integer", "minimum": 1}, "fields": OBJECT,
                       "pixels": schema({"width": {"type": "integer"}, "height": {"type": "integer"},
                                         "rgbaBytes": {"type": "integer"}, "rgbaSha256": STRING}),
                       "resource": schema({"namespace": {"enum": ["resource.Npc", "resource.NpcUi"]},
                                           "key": STRING, "contentVersion": STRING})})
TABLES = {
    "[struct]npc.Npc": ("CMS079 NPC 原始完整属性与 link 来源，不执行脚本或采用动作。",
                         schema({"npcId": STRING, "sourcePath": STRING, "properties": OBJECT,
                                 "linkChain": ARRAY})),
    "[group]npc.Placement": ("Map.wz 原始 type=n 放置，保留混合 life 序号和缺失值，不投影坐标。",
                             schema({"mapId": STRING, "sourceIndex": STRING,
                                     "sourceOrder": {"type": "integer", "minimum": 0},
                                     "sourcePath": STRING, "fields": OBJECT})),
    "[group]npc.VisualFrame": ("NPC 完整源帧引用、UOL、原始时长/origin 与规范源 PNG，不是采用许可。", FRAME_SCHEMA),
    "[struct]npc.Name": ("String.wz:Npc 原始记录；缺失保留 null，不制造名称或称号。",
                          schema({"npcId": STRING, "sourcePath": STRING,
                                  "sourceStatus": {"enum": ["present", "source-absent"]},
                                  "fields": {"type": ["object", "null"]}})),
    "[group]npc.UiFrame": ("QuestIcon 和 MapleTV 全部源帧；没有任务状态语义和运行采用推断。", FRAME_SCHEMA),
    "[resource]Npc": ("Npc.wz 规范源画布 PNG；UOL 同源共享，不按相同像素合并不同源身份。", None),
    "[resource]NpcUi": ("UI.wz QuestIcon / MapleTV 规范源画布 PNG；不加载外部节目。", None),
}


def import_content(source_root, wzpy_root, out):
    out = require_staging(out)
    source_root, wzpy_root = Path(source_root).resolve(), Path(wzpy_root).resolve()
    reviewed_bytes(AUDIT_SCRIPT.read_bytes(), AUDIT_SCRIPT_SHA, "reviewed audit or read-only auditor changed")
    reviewed_bytes(AUDIT.read_bytes(), AUDIT_SHA, "reviewed audit or read-only auditor changed")
    reviewed = json.loads(AUDIT.read_text(encoding="utf-8"))
    for name, source in reviewed["sources"].items():
        if digest(source_root / source["file"]) != source["sha256"]:
            raise ValueError(f"{name}: source identity changed")
    for name, expected in reviewed["parserSources"].items():
        if digest(wzpy_root / name) != expected:
            raise ValueError(f"{name}: audited parser changed")
    out.mkdir(parents=True)
    audit_path = out / "npc-source-audit.json"
    subprocess.run([sys.executable, "-X", "utf8", str(AUDIT_SCRIPT), "--source-root", str(source_root),
                    "--wzpy-root", str(wzpy_root), "--output", str(audit_path)], check=True,
                   capture_output=True, text=True, encoding="utf-8")
    if digest(audit_path) != AUDIT_SHA:
        # The read-only auditor writes with the platform line ending. Keep the
        # reviewed bytes in the staging so its identity is platform-independent.
        audit_path.write_bytes(reviewed_bytes(audit_path.read_bytes(), AUDIT_SHA,
                                              "fresh WZ audit differs from reviewed complete source"))

    sys.path.insert(0, str(wzpy_root))
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    files, roots, resources = {}, {}, {}
    counts = {"maps": 0, "placements": 0, "templates": 0, "names": 0,
              "missingNames": 0, "npcFrameReferences": 0, "uiFrameReferences": 0,
              "missingDelayReferences": 0, "stringDelayReferences": 0, "uolReferences": 0}
    try:
        for archive in ("Npc", "String", "UI"):
            wz = WzFile.open(str(source_root / f"{archive}.wz"), region="EMS")
            files[archive] = wz
            if wz.version != 79:
                raise ValueError("expected CMS079 source version")
        images = {name: dict(wz.root.walk_images()) for name, wz in files.items()}

        def root(archive, image):
            key = archive + ":" + image
            if key not in roots:
                roots[key] = images[archive][image].parse()
            return roots[key]

        def frame(source):
            archive, path = source["sourcePath"].split(".wz:", 1)
            img, relative = path.split("/", 1)
            original = root(archive, img).get(relative)
            if original is None or type(original).__name__ != source["sourceType"]:
                raise ValueError(f"missing original frame {path}")
            canvas, chain = resolve_uol(original, WzUolProperty)
            if (not isinstance(canvas, WzCanvasProperty) or node_path(canvas) != source["resolvedPath"]
                    or chain != source["uolChain"] or raw(canvas, WzUolProperty) != source["fields"]
                    or (canvas.width, canvas.height) != (source["width"], source["height"])):
                raise ValueError(f"raw frame/UOL mismatch {path}")
            identity = source_resource(archive, source["resolvedPath"])
            key = identity["namespace"] + ":" + identity["key"]
            if key not in resources:
                if not canvas.has_pixels():
                    raise ValueError(f"source has no pixels: {path}")
                image = decode_canvas(canvas, region="EMS").convert("RGBA")
                try:
                    if (image.size != (source["width"], source["height"])
                            or hashlib.sha256(image.tobytes()).hexdigest() != source["pixels"]["rgbaSha256"]):
                        raise ValueError(f"source RGBA mismatch: {path}")
                    table = "[resource]Npc" if archive == "Npc" else "[resource]NpcUi"
                    target = out / table / (identity["key"] + ".png")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    image.save(target, format="PNG", optimize=False, compress_level=9)
                    with Image.open(target) as png:
                        if png.mode != "RGBA" or png.size != image.size or png.tobytes() != image.tobytes():
                            raise ValueError(f"PNG pixel round-trip failed: {path}")
                    resources[key] = {**identity, "contentVersion": digest(target),
                                      "sourcePath": f"{archive}.wz:{source['resolvedPath']}",
                                      "bytes": target.stat().st_size, **source["pixels"]}
                finally:
                    image.close()
            counts["missingDelayReferences"] += "delay" not in source["fields"]
            counts["stringDelayReferences"] += isinstance(source["fields"].get("delay"), str)
            counts["uolReferences"] += bool(chain)
            return {**source, "resource": {**identity, "contentVersion": resources[key]["contentVersion"]}}

        for table, (description, info) in TABLES.items():
            directory = out / table
            directory.mkdir(exist_ok=True)
            (directory / ".desc.meta").write_text(description + "\n", encoding="utf-8", newline="\n")
            if info is not None:
                write_json(directory / ".info.meta", info)
        for mapping in reviewed["maps"]:
            mid = mapping["mapId"]
            rows = [{k: p[k] for k in ("mapId", "sourceIndex", "sourceOrder", "sourcePath", "fields")}
                    for p in reviewed["placements"] if p["mapId"] == mid]
            write_rows(out / "[group]npc.Placement" / f"map.{mid}.jsonl", rows)
            counts["maps"] += 1
            counts["placements"] += len(rows)
        for nid, source in reviewed["templates"].items():
            template = raw(root("Npc", nid + ".img"), WzUolProperty)
            if (template.get("info") or {}) != source["info"]:
                raise ValueError(f"template info mismatch {nid}")
            write_json(out / "[struct]npc.Npc" / f"npc.{nid}.json",
                       {"npcId": nid, "sourcePath": f"Npc.wz:{nid}.img",
                        "properties": template, "linkChain": source["linkChain"]})
            strings = raw(root("String", "Npc.img").child(str(int(nid))), WzUolProperty)
            if strings != source["strings"]:
                raise ValueError(f"String record mismatch {nid}")
            write_json(out / "[struct]npc.Name" / f"npc.{nid}.json",
                       {"npcId": nid, "sourcePath": source["stringSource"], "fields": strings,
                        "sourceStatus": "source-absent" if strings is None else "present"})
            frames = [f for a in source["actions"].values() for f in a["frameReferences"]]
            frames += source["auxiliaryFrameReferences"]
            write_rows(out / "[group]npc.VisualFrame" / f"npc.{nid}.jsonl", [frame(f) for f in frames])
            counts["templates"] += 1
            counts["names"] += 1
            counts["missingNames"] += not bool((strings or {}).get("name"))
            counts["npcFrameReferences"] += len(frames)
        ui_groups = {"quest-icon." + key: node["frames"] for key, node in reviewed["markers"].items()}
        ui_groups.update({"maple-tv." + key: rows for key, rows in reviewed["mapleTV"]["branches"].items()})
        for key, frames in ui_groups.items():
            write_rows(out / "[group]npc.UiFrame" / f"{key}.jsonl", [frame(f) for f in frames])
            counts["uiFrameReferences"] += len(frames)
        # Preserve raw UI branch structure as provenance, without imposing marker semantics.
        write_json(out / "npc-ui-source-trees.json",
                   {"UI.wz:UIWindow.img/QuestIcon": raw(root("UI", "UIWindow.img").child("QuestIcon"), WzUolProperty),
                    "UI.wz:MapleTV.img": raw(root("UI", "MapleTV.img"), WzUolProperty)})
    finally:
        for wz in files.values():
            wz.close()
    expected_counts = {"maps": 122, "placements": 176, "templates": 133, "names": 133,
                       "missingNames": 4, "npcFrameReferences": 2866, "uiFrameReferences": 205,
                       "missingDelayReferences": 192, "stringDelayReferences": 96, "uolReferences": 1484}
    if counts != expected_counts or len(resources) != 1587:
        raise ValueError(f"source closure mismatch: {counts}; {len(resources)} images")
    for source in reviewed["sources"].values():
        if digest(source_root / source["file"]) != source["sha256"]:
            raise ValueError("source changed during import")
    # Every byte except the manifest participates; no timestamps or machine paths.
    content = {p.relative_to(out).as_posix(): digest(p) for p in sorted(out.rglob("*")) if p.is_file()}
    manifest = {"schemaVersion": 1, "scope": "raw-source-staging-only", "publishable": False,
                "promotionPerformed": False, "runtimeIntegrated": False,
                "sourceAuditSha256": AUDIT_SHA, "auditorSha256": AUDIT_SCRIPT_SHA,
                "sources": reviewed["sources"], "parserSources": reviewed["parserSources"],
                "mapListSha256": reviewed["mapListSha256"], "counts": counts,
                "uniqueResources": len(resources), "resources": dict(sorted(resources.items())),
                "filesSha256": content}
    write_json(out / "npc-import-manifest.json", manifest)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    manifest = import_content(args.source_root, args.wzpy_root, args.out)
    print(json.dumps({"counts": manifest["counts"], "uniqueResources": manifest["uniqueResources"],
                      "publishable": False}, ensure_ascii=False))


if __name__ == "__main__":
    main()
