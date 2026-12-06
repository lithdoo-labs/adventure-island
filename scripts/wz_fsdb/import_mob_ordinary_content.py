"""M85-DR-01 source-only export, called by import_mob_content --ordinary-only.

Only Mob.wz attackN/info/{hit,effect,ball} is traversed for new artwork.
Source body frames are independently verified but never rewritten. No adopted
delays, AI, skills, runtime plan or automatic promotion belong in this module.
"""
from __future__ import annotations

from collections import Counter
import hashlib
import io
import json
from pathlib import Path
import re
import sys

from import_mob_content import EXPECTED_MOB_SHA256, digest, property_value, write_json, write_rows

ATTACK = re.compile(r"attack[1-9][0-9]*\Z")
CANONICAL_AUX = re.compile(r"attack[1-9][0-9]*/info/(hit|effect|ball)/(0|[1-9][0-9]*)\Z")
BODY_SOURCE = re.compile(r"(?:attack[1-9][0-9]*|stand|move|fly|hit[1-9][0-9]*|die[1-9][0-9]*)/(0|[1-9][0-9]*)\Z")
CLIPS = ("hit", "effect", "ball")
INFO_FIELDS = {"type", "attackAfter", "effectAfter", "conMP", "PADamage", "magic", "elemAttr",
               "desease", "disease", "level", "jumpAttack", "bulletSpeed"}
CLIP_FIELDS = {"attach", "attachfacing", "pos", "z", "repeat"}
DESCRIPTIONS = {
    "[group]mob.Attack": "CMS079 attackN/info 源字段与普通附属图引用；不是运行计划，不包含 MobSkill。",
    "[group]mob.AttackVisualFrame": "CMS079 普通攻击 hit/effect/ball 源帧、UOL 身份与显式缺失；不写入派生 delay。",
}
SOURCE_PROPERTIES = {"type": "object", "additionalProperties": True}
STRING = {"type": "string", "minLength": 1}
REFERENCE = {"type": "object", "additionalProperties": False,
             "required": ["frame", "resource"], "properties": {"frame": STRING, "resource": STRING}}
CLIP = {"type": "object", "additionalProperties": False, "required": ["properties", "frames"],
        "properties": {"properties": SOURCE_PROPERTIES, "frames": {"type": "array", "minItems": 1, "items": REFERENCE}}}
ATTACK_SCHEMA = {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "additionalProperties": False,
                 "required": ["templateId", "artworkId", "action", "properties", "clips", "source", "sourceSha256"],
                 "properties": {"templateId": STRING, "artworkId": STRING, "action": STRING,
                                "properties": SOURCE_PROPERTIES, "clips": {"type": "object", "additionalProperties": False,
                                                                         "properties": {name: CLIP for name in CLIPS}},
                                "source": STRING, "sourceSha256": STRING}}
VISUAL_SCHEMA = {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "additionalProperties": False,
                 "required": ["templateId", "artworkId", "action", "clip", "frame", "width", "height", "properties",
                              "sourceDelay", "delayStatus", "resource", "source", "resolvedSource", "uol", "sourceSha256"],
                 "properties": {**{key: STRING for key in ["templateId", "artworkId", "action", "frame", "resource", "source", "resolvedSource", "sourceSha256"]},
                                "clip": {"enum": list(CLIPS)}, "width": {"type": "integer", "minimum": 1},
                                "height": {"type": "integer", "minimum": 1}, "properties": SOURCE_PROPERTIES,
                                "sourceDelay": {"type": ["integer", "null"], "minimum": 1},
                                "delayStatus": {"enum": ["source", "source-absent"]}, "uol": {"type": ["string", "null"]}}}
for _schema in (ATTACK_SCHEMA, VISUAL_SCHEMA):
    for _key in ("templateId", "artworkId"):
        _schema["properties"][_key] = {"type": "string", "pattern": "^[0-9]{7}$"}
    _schema["properties"]["action"] = {"type": "string", "pattern": "^attack[1-9][0-9]*$"}
    _schema["properties"]["sourceSha256"] = {"type": "string", "pattern": "^[0-9a-f]{64}$"}
VISUAL_SCHEMA["properties"]["frame"] = {"type": "string", "pattern": "^(0|[1-9][0-9]*)$"}
VISUAL_SCHEMA["properties"]["resource"] = {"type": "string", "pattern": r"^mob/[0-9]{7}/attack[1-9][0-9]*/(hit|effect|ball)/(0|[1-9][0-9]*)$"}


def read_rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def ordinary_digest(root):
    """Only the two new source groups and auxiliary files present in this staging."""
    value = hashlib.sha256()
    for path in sorted(p for p in root.rglob("*") if p.is_file() and p.name != "mob-ordinary-import-manifest.json"):
        value.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0" + bytes.fromhex(digest(path)))
    return value.hexdigest()


def relative_node_path(node, root):
    names, visited = [], set()
    while node is not root:
        if node is None or id(node) in visited:
            raise ValueError("ordinary UOL leaves the selected artwork")
        visited.add(id(node))
        names.append(node.name)
        node = node.parent
    return "/".join(reversed(names))


def resolve_ordinary_canvas(node, root, uol_type, canvas_type, allowed=CANONICAL_AUX):
    seen = set()
    while isinstance(node, uol_type):
        if id(node) in seen or node.parent is None:
            raise ValueError("cyclic or unparented ordinary UOL")
        seen.add(id(node))
        # Check each hop, not only the destination: skill branches are never an alias source.
        if not allowed.fullmatch(relative_node_path(node, root)):
            raise ValueError("ordinary UOL crosses the auxiliary whitelist")
        node = node.parent.get(str(node.value))
        if node is None or not allowed.fullmatch(relative_node_path(node, root)):
            raise ValueError("ordinary UOL crosses the auxiliary whitelist")
    if not isinstance(node, canvas_type) or not allowed.fullmatch(relative_node_path(node, root)):
        raise ValueError("ordinary auxiliary reference must resolve to an allowed canvas")
    return node


def import_ordinary_content(mob_wz, wzpy_root, source_fsdb, output):
    source_fsdb, output = source_fsdb.resolve(), output.resolve()
    if source_fsdb == output or source_fsdb in output.parents or output in source_fsdb.parents:
        raise ValueError("ordinary output must be a separate empty staging directory")
    if output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise ValueError("ordinary output must be empty")
    if digest(mob_wz) != EXPECTED_MOB_SHA256:
        raise ValueError("Mob.wz differs from the audited CMS079 source")
    sys.path.insert(0, str(wzpy_root.resolve()))
    from wzpy import WzFile, WzCanvasProperty, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    inputs = {}

    def remember(relative):
        path = source_fsdb / relative
        resolved = path.resolve()
        if not path.is_file() or path.is_symlink() or source_fsdb not in resolved.parents:
            raise ValueError(f"ordinary baseline must be a contained regular file: {relative}")
        inputs[relative] = digest(path)
        return path

    maps = sorted((source_fsdb / "[struct]map.Map").glob("map.*.json"))
    placements = sorted((source_fsdb / "[group]mob.Placement").glob("map.*.jsonl"))
    map_ids = {path.stem.removeprefix("map.") for path in maps}
    if len(map_ids) != 122 or len(placements) != 87:
        raise ValueError("ordinary baseline requires the current 122-map/87-placement-table closure")
    for path in maps:
        record = json.loads(remember(path.relative_to(source_fsdb).as_posix()).read_text(encoding="utf-8"))
        if record.get("mapId") != path.stem.removeprefix("map."):
            raise ValueError("map identity mismatch")
    ids, placement_count = set(), 0
    for path in placements:
        if path.stem.removeprefix("map.") not in map_ids:
            raise ValueError("unpublished ordinary placement map")
        for row in read_rows(remember(path.relative_to(source_fsdb).as_posix())):
            if row.get("type") != "m" or not re.fullmatch(r"[0-9]{7}", row.get("id", "")):
                raise ValueError("invalid ordinary baseline placement")
            ids.add(row["id"])
            placement_count += 1
    if len(ids) != 68 or placement_count != 2133:
        raise ValueError("ordinary baseline requires 68 templates and 2133 source placements")

    definitions, visuals, resources, body_count, missing_body_delay, no_attacks = {}, {}, {}, 0, 0, []
    body_facts = []
    wz = WzFile.open(str(mob_wz), region="EMS")
    try:
        if wz.version != 79:
            raise ValueError("expected CMS079 Mob.wz version 79")
        images = {name[:-4]: image for name, image in wz.root.walk_images() if "/" not in name and name.endswith(".img")}
        for template_id in sorted(ids):
            record = json.loads(remember(f"[struct]mob.Mob/mob.{template_id}.json").read_text(encoding="utf-8"))
            if record.get("mobId") != template_id or template_id not in images:
                raise ValueError("ordinary template identity mismatch")
            chain, artwork = [template_id], images[template_id].parse()
            while artwork.child("info") and artwork.child("info").child("link"):
                target = str(artwork.child("info").child("link").value).zfill(7)
                if target in chain or target not in images:
                    raise ValueError("invalid ordinary artwork link")
                chain.append(target)
                artwork = images[target].parse()
            if chain != record.get("linkChain") or chain[-1] != record.get("artworkId"):
                raise ValueError("ordinary artwork link differs from existing template")
            if record.get("actions") != [node.name for node in artwork.children() if node.name != "info"]:
                raise ValueError("ordinary baseline action list differs from source")
            artwork_id = chain[-1]
            body_rows = read_rows(remember(f"[group]mob.ActionFrame/mob.{template_id}.jsonl"))
            body_index = {(row["action"], row["frame"]): row for row in body_rows}
            if len(body_index) != len(body_rows):
                raise ValueError("duplicate existing body frame")
            attacks = sorted((node for node in artwork.children() if ATTACK.fullmatch(node.name)), key=lambda node: int(node.name[6:]))
            native_body_keys = {(action.name, node.name) for action in attacks for node in action.children() if node.name.isdigit()}
            if native_body_keys != {key for key in body_index if ATTACK.fullmatch(key[0])}:
                raise ValueError("ordinary baseline body frame population differs from source")
            if not attacks:
                no_attacks.append(template_id)
                continue
            definitions[template_id], visuals[template_id] = [], []
            for action in attacks:
                source = f"Mob.wz/{artwork_id}.img/{action.name}"
                info = action.child("info")
                if info is None:
                    raise ValueError(f"missing ordinary info: {source}")
                info_names = {node.name for node in info.children()}
                if info_names - (INFO_FIELDS | set(CLIPS) | {"range"}):
                    raise ValueError(f"unknown ordinary info branch: {source}")
                properties = {node.name: property_value(node) for node in info.children() if node.name not in CLIPS}
                if (type(properties.get("type")) is not int or properties["type"] not in (0, 1, 2)
                        or type(properties.get("attackAfter")) is not int or properties["attackAfter"] < 0):
                    raise ValueError(f"invalid ordinary type/timing: {source}")
                area = properties.get("range")
                pair = lambda value: isinstance(value, list) and len(value) == 2 and all(type(n) is int for n in value)
                if properties["type"] == 0:
                    valid_range = (isinstance(area, dict) and set(area) == {"lt", "rb"} and pair(area["lt"]) and pair(area["rb"])
                                   and area["lt"][0] < area["rb"][0] and area["lt"][1] < area["rb"][1])
                else:
                    valid_range = (isinstance(area, dict) and set(area) == {"sp", "r"} and pair(area["sp"])
                                   and type(area["r"]) is int and area["r"] > 0)
                if not valid_range or (properties["type"] == 2 and "ball" not in info_names):
                    raise ValueError(f"invalid ordinary range/ball source: {source}")
                clip_refs = {}
                for frame_node in sorted((n for n in action.children() if n.name.isdigit()), key=lambda node: int(node.name)):
                    # Ordinary body frames are already in FSDB. Compare original metadata and pixels only.
                    canvas = resolve_ordinary_canvas(frame_node, artwork, WzUolProperty, WzCanvasProperty, BODY_SOURCE)
                    raw = {node.name: property_value(node) for node in canvas.children()}
                    row = body_index.get((action.name, frame_node.name))
                    if (row is None or raw != row["properties"]
                            or [canvas.width, canvas.height] != [row["width"], row["height"]]
                            or row["resource"] != f"mob/{artwork_id}/{action.name}/{frame_node.name}"):
                        raise ValueError(f"ordinary body source mismatch: {source}/{frame_node.name}")
                    png = remember(f"[resource]Mob/{row['resource']}.png")
                    with decode_canvas(canvas, region="EMS") as original, original.convert("RGBA") as rgba, Image.open(png) as image:
                        with image.convert("RGBA") as published:
                            if rgba.size != published.size or rgba.tobytes() != published.tobytes():
                                raise ValueError(f"ordinary body pixel mismatch: {source}/{frame_node.name}")
                            body_facts.append({"templateId": template_id, "action": action.name, "frame": frame_node.name,
                                               "source": f"{source}/{frame_node.name}",
                                               "resolvedSource": f"Mob.wz/{artwork_id}.img/{relative_node_path(canvas, artwork)}",
                                               "uol": str(frame_node.value) if isinstance(frame_node, WzUolProperty) else None,
                                               "resource": row["resource"], "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest()})
                    body_count += 1
                    missing_body_delay += raw.get("delay") is None
                for clip_name in CLIPS:
                    clip = info.child(clip_name)
                    if clip is None:
                        continue
                    metadata = {node.name: property_value(node) for node in clip.children() if not node.name.isdigit()}
                    if metadata.keys() - CLIP_FIELDS:
                        raise ValueError(f"unknown ordinary clip field: {source}/{clip_name}")
                    refs = []
                    nodes = sorted((node for node in clip.children() if node.name.isdigit()), key=lambda node: int(node.name))
                    if not nodes:
                        raise ValueError("empty ordinary clip")
                    for node in nodes:
                        canonical = resolve_ordinary_canvas(node, artwork, WzUolProperty, WzCanvasProperty)
                        relative = relative_node_path(canonical, artwork)
                        raw = {child.name: property_value(child) for child in canonical.children()}
                        delay = raw.get("delay")
                        if (not isinstance(raw.get("origin"), list) or len(raw["origin"]) != 2
                                or (delay is not None and (type(delay) is not int or delay <= 0))):
                            raise ValueError("invalid ordinary frame origin/delay")
                        resource = f"mob/{artwork_id}/{relative.replace('/info/', '/')}"
                        if resource not in resources:
                            with decode_canvas(canonical, region="EMS") as image, image.convert("RGBA") as rgba:
                                if rgba.size != (canonical.width, canonical.height) or min(rgba.size) < 1:
                                    raise ValueError("invalid ordinary canvas dimensions")
                                buffer = io.BytesIO()
                                rgba.save(buffer, format="PNG", compress_level=1)
                                resources[resource] = {"bytes": buffer.getvalue(), "width": rgba.width, "height": rgba.height,
                                                       "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest(),
                                                       "source": f"Mob.wz/{artwork_id}.img/{relative}"}
                        source_path = f"{source}/info/{clip_name}/{node.name}"
                        visuals[template_id].append({"templateId": template_id, "artworkId": artwork_id, "action": action.name,
                                                    "clip": clip_name, "frame": node.name, "width": canonical.width, "height": canonical.height,
                                                    "properties": raw, "sourceDelay": delay,
                                                    "delayStatus": "source-absent" if delay is None else "source", "resource": resource,
                                                    "source": source_path, "resolvedSource": resources[resource]["source"],
                                                    "uol": str(node.value) if isinstance(node, WzUolProperty) else None,
                                                    "sourceSha256": EXPECTED_MOB_SHA256})
                        refs.append({"frame": node.name, "resource": resource})
                    clip_refs[clip_name] = {"properties": metadata, "frames": refs}
                definitions[template_id].append({"templateId": template_id, "artworkId": artwork_id, "action": action.name,
                                                 "properties": properties, "clips": clip_refs, "source": source,
                                                 "sourceSha256": EXPECTED_MOB_SHA256})
    finally:
        wz.close()

    all_definitions = [row for group in definitions.values() for row in group]
    all_visuals = [row for group in visuals.values() for row in group]
    if (len(definitions), len(all_definitions), body_count, len(all_visuals)) != (34, 35, 461, 160):
        raise ValueError("ordinary source closure differs from the audited 34/35/461/160 baseline")
    missing_aux_delay = sum(row["sourceDelay"] is None for row in all_visuals)
    if (missing_body_delay, missing_aux_delay) != (8, 32):
        raise ValueError("ordinary missing-delay source population changed")
    if Counter(row["properties"]["type"] for row in all_definitions) != {0: 12, 1: 17, 2: 6}:
        raise ValueError("ordinary attack family population changed")
    # Fail before creating output if non-JSON/nonfinite source values were encountered.
    json.dumps([all_definitions, all_visuals], ensure_ascii=False, allow_nan=False)
    for template_id in sorted(definitions):
        write_rows(output / "[group]mob.Attack" / f"mob.{template_id}.jsonl", definitions[template_id])
        write_rows(output / "[group]mob.AttackVisualFrame" / f"mob.{template_id}.jsonl", visuals[template_id])
    for table, description in DESCRIPTIONS.items():
        (output / table / ".desc.meta").write_text(description + "\n", encoding="utf-8", newline="\n")
        write_json(output / table / ".info.meta", ATTACK_SCHEMA if table == "[group]mob.Attack" else VISUAL_SCHEMA)
    for key, entry in sorted(resources.items()):
        target = output / "[resource]Mob" / (key + ".png")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(entry["bytes"])
    manifest = {"formatVersion": 1, "mode": "ordinary-only", "source": "CMS079/Mob.wz ordinary attackN/info only",
                "mobSha256": EXPECTED_MOB_SHA256, "wzVersion": 79, "readerRegion": "EMS", "mobSkillRead": False,
                "skillWzOpened": False, "adoptedDelayValuesWritten": False, "existingBodyFilesWritten": False,
                "maps": len(maps), "placementTables": len(placements), "placements": placement_count, "templatesScanned": len(ids),
                "ordinaryTemplates": len(definitions), "actions": len(all_definitions), "bodyFramesVerified": body_count,
                "auxiliaryFrameReferences": len(all_visuals), "resources": len(resources),
                "familyCounts": dict(sorted(Counter(str(row["properties"]["type"]) for row in all_definitions).items())),
                "sourceMissingBodyDelay": missing_body_delay, "sourceMissingAuxiliaryDelay": missing_aux_delay,
                "noOrdinaryAttackTemplates": no_attacks, "inputFilesSha256": dict(sorted(inputs.items())),
                "bodyFacts": body_facts,
                "resourceFacts": {key: {k: v for k, v in value.items() if k != "bytes"} for key, value in sorted(resources.items())},
                "readerSourcesSha256": {path.relative_to(wzpy_root.resolve()).as_posix(): digest(path)
                                        for path in sorted((wzpy_root.resolve() / "wzpy").rglob("*.py"))},
                "importerSourcesSha256": {path.name: digest(path) for path in [Path(__file__), Path(__file__).with_name("import_mob_content.py")]},
                "contentSha256": ordinary_digest(output)}
    write_json(output / "mob-ordinary-import-manifest.json", manifest)
    return manifest
