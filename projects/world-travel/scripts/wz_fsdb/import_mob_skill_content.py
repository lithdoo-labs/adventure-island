"""M86-DR-01 source-only MobSkill overlay; no promotion or runtime integration.

This is a separate entry point. import_mob_content --ordinary-only is unchanged.
All output must be in a new directory below this repository's .work directory.
The overlay depends on the unchanged formal FSDB; it is not an installable pack.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import io
import json
from pathlib import Path
import re
import sys

from import_mob_content import EXPECTED_MOB_SHA256, digest, write_json, write_rows

REPO = Path(__file__).resolve().parents[2]
BASE = REPO / "content/[FSDB]adventure"
AUDIT = REPO / "design/references/M8.6-CONTENT-AUDIT.json"
REGISTRY = REPO / "design/references/M8.6-ADOPTION-REGISTRY.json"
AUDIT_SHA = "ddf99d00a5f859c4b4d6e922f9d0cafcf33ad5f0281d44e30cbfb2e751c2556a"
SKILL_SHA = "c23c1409ec801c89b5bbc13308014c202efbfb3002efb4da7f33359f0430323f"
MANIFEST = "mob-skill-import-manifest.json"
VISUAL_PATH = re.compile(r"[1-9][0-9]*/level/[1-9][0-9]*/(?:effect|affected|mob|mob0|tile)/(?:0|[1-9][0-9]*)(?:/(?:0|[1-9][0-9]*))*\Z")
STRING = {"type": "string", "minLength": 1}
SOURCE_OBJECT = {"type": "object", "additionalProperties": True}
FRAME_PROPERTIES = {
    **{k: STRING for k in ("path", "resource", "source", "resolvedSource", "delayStatus")},
    "width": {"type": "integer", "minimum": 1}, "height": {"type": "integer", "minimum": 1},
    "properties": SOURCE_OBJECT, "uol": {"type": ["string", "null"]},
    "sourceDelay": {"type": ["integer", "null"], "minimum": 1},
}
FRAME_PROPERTIES["delayStatus"] = {"enum": ["source", "source-absent"]}
FRAME_PROPERTIES["resource"] = {"type": "string", "pattern": r"^mobSkill/[1-9][0-9]*/[1-9][0-9]*/(effect|affected|mob|mob0|tile)/(0|[1-9][0-9]*)(/(0|[1-9][0-9]*))*$"}
FRAME_SCHEMA = {"type": "object", "additionalProperties": False,
                "required": list(FRAME_PROPERTIES), "properties": FRAME_PROPERTIES}
LEVEL_PROPERTIES = {
    "skillId": {"type": "integer", "minimum": 1}, "level": {"type": "integer", "minimum": 1},
    "properties": SOURCE_OBJECT, "source": STRING,
    "sourceSha256": {"type": "string", "pattern": "^[0-9a-f]{64}$"},
    "canvases": {"type": "array", "items": FRAME_SCHEMA},
}
LEVEL_SCHEMA = {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object",
                "additionalProperties": False, "required": list(LEVEL_PROPERTIES), "properties": LEVEL_PROPERTIES}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def tree_identity(root, exclude=()):
    result = hashlib.sha256()
    paths = sorted((p for p in root.rglob("*") if p.is_file() and p.relative_to(root).as_posix() not in exclude),
                   key=lambda p: p.relative_to(root).as_posix())
    for p in paths:
        if p.is_symlink() or not p.resolve().is_relative_to(root.resolve()):
            raise ValueError("source/staging tree contains a linked file")
        result.update(p.relative_to(root).as_posix().encode() + b"\0" + bytes.fromhex(digest(p)))
    return {"files": len(paths), "sha256": result.hexdigest()}


def contained_file(root, relative):
    path = root / relative
    if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
        raise ValueError(f"not a contained regular source file: {relative}")
    return path


def staging_path(output, source_fsdb, *, empty):
    output, source_fsdb = Path(output).absolute(), Path(source_fsdb).resolve()
    # Resolve all parents before deciding whether an apparently safe .work path is safe.
    resolved = output.resolve()
    if (not resolved.is_relative_to((REPO / ".work").resolve())
            or resolved == (REPO / ".work").resolve()
            or resolved == source_fsdb or source_fsdb in resolved.parents or resolved in source_fsdb.parents
            or output.is_symlink()):
        raise ValueError("output must be a separate staging directory below repository .work")
    if empty and output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise ValueError("output must be empty")
    return resolved


def relative_node(node, root):
    names, seen = [], set()
    while node is not root:
        if node is None or id(node) in seen:
            raise ValueError("UOL leaves the selected source image")
        seen.add(id(node)); names.append(node.name); node = node.parent
    return "/".join(reversed(names))


def resolve_node(node, root, uol_type, *, canvas_path=False):
    seen = set()
    while isinstance(node, uol_type):
        if id(node) in seen or node.parent is None:
            raise ValueError("cyclic or unparented UOL")
        seen.add(id(node))
        path = relative_node(node, root)
        if canvas_path and not VISUAL_PATH.fullmatch(path):
            raise ValueError("UOL crosses the MobSkill canvas whitelist")
        node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError("missing UOL target")
        path = relative_node(node, root)
        if canvas_path and not VISUAL_PATH.fullmatch(path):
            raise ValueError("UOL crosses the MobSkill canvas whitelist")
    relative_node(node, root)
    return node


def metadata(node, root, uol_type, ancestors=()):
    if node is None:
        return None
    if id(node) in ancestors:
        raise ValueError("cyclic source metadata")
    if isinstance(node, uol_type):
        actual = resolve_node(node, root, uol_type)
        return {"$uol": node.value, "$resolvedPath": root.name + "/" + relative_node(actual, root),
                "$resolved": metadata(actual, root, uol_type, ancestors + (id(node),))}
    children = list(node.children())
    if children:
        return {n.name: metadata(n, root, uol_type, ancestors + (id(node),)) for n in children}
    value = node.value
    if isinstance(value, tuple):
        value = list(value)
    if value is None or isinstance(value, (str, int, float, bool, list)):
        return value
    raise ValueError(f"unhandled source metadata {node.name}")


def source_frame(fact):
    return {"path": fact["sourcePath"].split("/level/", 1)[1].split("/", 1)[1],
            "width": fact["width"], "height": fact["height"], "properties": fact["properties"],
            "sourceDelay": fact["properties"].get("delay"),
            "delayStatus": "source" if "delay" in fact["properties"] else "source-absent",
            "resource": resource_key(fact["resolvedSource"]), "source": fact["sourcePath"],
            "resolvedSource": fact["resolvedSource"], "uol": fact["uol"]}


def resource_key(resolved_source):
    prefix = "Skill.wz/MobSkill.img/"
    if not resolved_source.startswith(prefix) or not VISUAL_PATH.fullmatch(resolved_source[len(prefix):]):
        raise ValueError("resource is outside the numeric MobSkill canvas whitelist")
    return "mobSkill/" + resolved_source[len(prefix):].replace("/level/", "/", 1)


def pinned_inputs(source_fsdb):
    if digest(AUDIT) != AUDIT_SHA:
        raise ValueError("M8.6 research audit identity changed")
    audit, registry = read_json(AUDIT), read_json(REGISTRY)
    review = read_json(REPO / "design/references/M8.6-DESIGN-REVIEW.json")
    if digest(REGISTRY) != review["adoptionRegistry"]["sha256"] or registry["sourceAudit"]["sha256"] != AUDIT_SHA:
        raise ValueError("M8.6 adoption registry identity changed")
    blocked = [d for d in registry["definitions"] if d["status"] == "BLOCK"]
    if len(blocked) != 9 or registry["summary"]["fullM86Publishable"]:
        raise ValueError("M8.6 source import must retain all nine publication blockers")
    for name, expected in audit["inputFiles"].items():
        relative = Path(name).relative_to("content/[FSDB]adventure").as_posix()
        if digest(contained_file(source_fsdb, relative)) != expected:
            raise ValueError(f"audited baseline input changed: {relative}")
    if tree_identity(source_fsdb) != audit["preservation"]["after"]["fsdb"]:
        raise ValueError("formal FSDB identity differs from the audited source")
    return audit, registry


def verify_stage(output, source_fsdb=BASE):
    """Read serialized overlay, compare source facts and decode every staged PNG."""
    output = staging_path(output, source_fsdb, empty=False)
    source_fsdb = Path(source_fsdb).resolve()
    audit, registry = pinned_inputs(source_fsdb)
    from PIL import Image
    manifest = read_json(contained_file(output, MANIFEST))
    if (manifest["publishable"] is not False or manifest["promotionPerformed"] is not False
            or manifest["runtimeIntegrated"] is not False or manifest["sourceAuditSha256"] != AUDIT_SHA
            or manifest["adoptionRegistrySha256"] != digest(REGISTRY)
            or manifest["contentIdentity"] != tree_identity(output, (MANIFEST,))):
        raise ValueError("staging identity or publication boundary mismatch")
    blockers = [f"{d['skillId']}/{d['level']}" for d in registry["definitions"] if d["status"] == "BLOCK"]
    if manifest["blockedDefinitions"] != blockers:
        raise ValueError("staging lost publication blockers")
    expected_manifest = {"formatVersion": 1, "mode": "mob-skill-source-overlay-only", "readerRegion": "EMS", "wzVersion": 79,
                         "mobSha256": EXPECTED_MOB_SHA256, "skillSha256": SKILL_SHA,
                         "existingBodyFilesWritten": False, "adoptedValuesWrittenToSource": False,
                         "dr01Status": "OPEN-EXTERNAL-SUMMON-EFFECT-MAPPING",
                         "baseFsdbIdentity": audit["preservation"]["after"]["fsdb"],
                         "unresolvedSourceDependencies": audit["issues"],
                         "definitionDecisions": registry["summary"]["definitions"]}
    if any(manifest.get(k) != v for k, v in expected_manifest.items()):
        raise ValueError("staging source provenance or unresolved dependency mismatch")
    expected_files = {MANIFEST, "[group]mob.SkillLevel/.info.meta", "[group]mob.SkillLevel/.desc.meta",
                      "[resource]MobSkill/.desc.meta", "[struct]mob.Mob/.info.meta", "[struct]mob.Mob/.desc.meta"}
    for relative in ("[struct]mob.Mob/.info.meta", "[struct]mob.Mob/.desc.meta"):
        if contained_file(output, relative).read_bytes() != contained_file(source_fsdb, relative).read_bytes():
            raise ValueError("existing Mob metadata must remain byte-identical")
    schema = read_json(contained_file(output, "[group]mob.SkillLevel/.info.meta"))
    if schema != LEVEL_SCHEMA:
        raise ValueError("source group schema differs")
    expected = {(d["skillId"], d["level"]): d for d in audit["definitions"]}
    observed, pngs, missing = set(), {}, 0
    for path in sorted((output / "[group]mob.SkillLevel").glob("skill.*.jsonl")):
        expected_files.add(path.relative_to(output).as_posix())
        rows = read_rows(path)
        if [r["level"] for r in rows] != sorted({r["level"] for r in rows}):
            raise ValueError("source levels must be unique and numerically sorted")
        for row in rows:
            k = row["skillId"], row["level"]
            if k not in expected or k in observed or path.name != f"skill.{k[0]}.jsonl":
                raise ValueError("unexpected or duplicate source level")
            observed.add(k); definition = expected[k]
            correct = {"skillId": k[0], "level": k[1], "properties": definition["raw"],
                       "source": definition["sourcePath"], "sourceSha256": SKILL_SHA,
                       "canvases": [source_frame(f) for f in definition["canvases"]]}
            if row != correct:
                raise ValueError(f"serialized source definition differs: {k}")
            for frame, fact in zip(row["canvases"], definition["canvases"]):
                relative = "[resource]MobSkill/" + frame["resource"] + ".png"
                path_png = contained_file(output, relative); expected_files.add(relative)
                with Image.open(path_png) as image:
                    if (image.mode != "RGBA" or image.size != (fact["width"], fact["height"])
                            or hashlib.sha256(image.tobytes()).hexdigest() != fact["rgbaSha256"]):
                        raise ValueError(f"exported PNG differs from source RGBA: {relative}")
                pngs[frame["resource"]] = digest(path_png)
                missing += frame["sourceDelay"] is None
    if observed != set(expected) or len(pngs) != 202 or missing != 9:
        raise ValueError("source definition/canvas/delay closure differs")
    repairs = []
    for template in audit["templates"]:
        if not template["sourceSkillReferences"]:
            continue
        relative = f"[struct]mob.Mob/mob.{template['templateId']}.json"; expected_files.add(relative)
        before = read_json(contained_file(source_fsdb, relative)); after = read_json(contained_file(output, relative))
        correct = copy.deepcopy(before); correct["info"]["skill"] = template["sourceSkillReferences"]
        if after != correct or before["info"]["skill"] is not None:
            raise ValueError("template repair must change only info.skill from null to original own info")
        repairs.append(template["templateId"])
    actual_files = {p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file()}
    if actual_files != expected_files:
        raise ValueError("unexpected or missing staging files")
    if manifest["repairs"] != repairs or manifest["resourcesSha256"] != dict(sorted(pngs.items())):
        raise ValueError("repair/resource manifest differs")
    if manifest["bodyFacts"] != [f for t in audit["templates"] for action in t["skillActions"] for f in action["frames"]]:
        raise ValueError("body verification coverage differs")
    if manifest["ordinarySideEffects"] != audit["ordinarySideEffects"] or manifest["summonEdges"] != audit["summonEdges"]:
        raise ValueError("ordinary disease or duplicate summon slots lost")
    return {"definitions": len(observed), "definitionGroups": len({k[0] for k in observed}),
            "repairedTemplates": len(repairs), "references": 24, "bodyFramesVerified": len(manifest["bodyFacts"]),
            "canvasReferences": sum(len(d["canvases"]) for d in audit["definitions"]),
            "resources": len(pngs), "missingDelay": missing, "publicationBlockers": len(blockers),
            "contentIdentity": manifest["contentIdentity"]}


def import_skill_content(mob_wz, skill_wz, wzpy_root, source_fsdb, output):
    source_fsdb = Path(source_fsdb).resolve()
    output = staging_path(output, source_fsdb, empty=True)
    if digest(mob_wz) != EXPECTED_MOB_SHA256 or digest(skill_wz) != SKILL_SHA:
        raise ValueError("WZ differs from the audited CMS079 source")
    audit, registry = pinned_inputs(source_fsdb)
    sys.path.insert(0, str(Path(wzpy_root).resolve()))
    from wzpy import WzFile, WzCanvasProperty, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    repairs, groups, resources, bodies = {}, {}, {}, []
    mw, sw = None, None
    try:
        mw = WzFile.open(str(mob_wz), region="EMS"); sw = WzFile.open(str(skill_wz), region="EMS")
        if mw.version != 79 or sw.version != 79:
            raise ValueError("expected CMS079 WZ version 79")
        images = dict(mw.root.walk_images()); skill = dict(sw.root.walk_images())["MobSkill.img"].parse()
        # Rebuild the current map -> placement -> template set rather than exporting an audit payload.
        maps = sorted((source_fsdb / "[struct]map.Map").glob("map.*.json"))
        tables = sorted((source_fsdb / "[group]mob.Placement").glob("map.*.jsonl"))
        placements = [r for p in tables for r in read_rows(p)]
        ids = {r["id"] for r in placements}
        if (len(maps), len(tables), len(placements), len(ids)) != (122, 87, 2133, 68) or ids != {t["templateId"] for t in audit["templates"]}:
            raise ValueError("current placement/template closure differs")
        definition_keys, reference_count, ordinary = set(), 0, []
        for template in audit["templates"]:
            tid = template["templateId"]; own = images[tid + ".img"].parse()
            info = metadata(own.child("info"), own, WzUolProperty)
            if info != template["sourceInfo"]:
                raise ValueError("original template info differs from research")
            refs = info.get("skill") or {}; art = own; chain = [tid]
            while art.child("info") and art.child("info").child("link"):
                target = str(art.child("info").child("link").value).zfill(7)
                if target in chain or target + ".img" not in images:
                    raise ValueError("invalid Mob artwork link")
                chain.append(target); art = images[target + ".img"].parse()
            before = read_json(source_fsdb / "[struct]mob.Mob" / f"mob.{tid}.json")
            if chain != before["linkChain"] or chain[-1] != before["artworkId"]:
                raise ValueError("artwork link differs from baseline")
            if refs:
                if before["info"].get("skill", "absent") is not None:
                    raise ValueError("expected audited null info.skill")
                updated = copy.deepcopy(before); updated["info"]["skill"] = refs; repairs[tid] = updated
            for index, ref in refs.items():
                if not index.isdigit() or art.child(f"skill{ref['action']}") is None:
                    raise ValueError("missing referenced skill body action")
                reference_count += 1; definition_keys.add((ref["skill"], ref["level"]))
            actual_actions = [n.name for n in art.children() if re.fullmatch(r"skill[0-9]+", n.name)]
            if set(actual_actions) != {action["action"] for action in template["skillActions"]}:
                raise ValueError("skill body action closure differs")
            published = {(r["action"], r["frame"]): r for r in read_rows(source_fsdb / "[group]mob.ActionFrame" / f"mob.{tid}.jsonl")}
            for action in template["skillActions"]:
                node = art.child(action["action"])
                if metadata(node, art, WzUolProperty) != action["raw"]:
                    raise ValueError("skill body raw source differs")
                for fact in action["frames"]:
                    frame = node.child(fact["frame"]); canvas = resolve_node(frame, art, WzUolProperty)
                    row = published[action["action"], fact["frame"]]
                    props = {n.name: metadata(n, art, WzUolProperty) for n in canvas.children()}
                    if (not isinstance(canvas, WzCanvasProperty) or props != row["properties"] or props != fact["properties"]
                            or (canvas.width, canvas.height) != (row["width"], row["height"])
                            or row["resource"] != fact["resource"]):
                        raise ValueError("existing skill body metadata differs")
                    png = contained_file(source_fsdb, "[resource]Mob/" + row["resource"] + ".png")
                    with decode_canvas(canvas, region="EMS") as original, original.convert("RGBA") as rgba, Image.open(png) as image:
                        with image.convert("RGBA") as existing:
                            if rgba.size != existing.size or rgba.tobytes() != existing.tobytes() or hashlib.sha256(rgba.tobytes()).hexdigest() != fact["rgbaSha256"]:
                                raise ValueError("existing skill body pixels differ")
                    bodies.append(fact)
            for action in art.children():
                if re.fullmatch(r"attack[0-9]+", action.name) and action.child("info"):
                    raw = metadata(action.child("info"), art, WzUolProperty)
                    for spelling in ("desease", "disease"):
                        if spelling in raw:
                            ordinary.append({"kind": "ordinary-side-effect", "templateId": tid, "action": action.name,
                                             "sourceField": spelling, "skillId": raw[spelling], "level": raw.get("level"), "rawInfo": raw})
                            definition_keys.add((raw[spelling], raw["level"]))
        expected = {(d["skillId"], d["level"]): d for d in audit["definitions"]}
        if definition_keys != set(expected) or reference_count != 24 or ordinary != audit["ordinarySideEffects"]:
            raise ValueError("active/ordinary skill reference closure differs")
        for (skill_id, level), definition in sorted(expected.items()):
            node = skill.get(f"{skill_id}/level/{level}")
            if node is None or metadata(node, skill, WzUolProperty) != definition["raw"]:
                raise ValueError("skill level raw source differs")
            discovered = []

            def walk(current, path, ancestors=()):
                actual = resolve_node(current, skill, WzUolProperty)
                if id(actual) in ancestors:
                    raise ValueError("cyclic visual tree")
                if isinstance(actual, WzCanvasProperty):
                    canonical = resolve_node(current, skill, WzUolProperty, canvas_path=True)
                    props = {n.name: metadata(n, skill, WzUolProperty) for n in canonical.children()}
                    if any(k in props for k in ("_inlink", "_outlink", "source")):
                        raise ValueError("unresolved Canvas source link")
                    with decode_canvas(canonical, region="EMS") as image, image.convert("RGBA") as rgba:
                        fact = {"sourcePath": path, "resolvedSource": "Skill.wz/MobSkill.img/" + relative_node(canonical, skill),
                                "uol": current.value if isinstance(current, WzUolProperty) else None,
                                "width": rgba.width, "height": rgba.height,
                                "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest(), "properties": props}
                        if rgba.size != (canonical.width, canonical.height) or min(rgba.size) < 1:
                            raise ValueError("invalid decoded canvas dimensions")
                        key = resource_key(fact["resolvedSource"])
                        buffer = io.BytesIO(); rgba.save(buffer, format="PNG", compress_level=1)
                        if key in resources and resources[key] != buffer.getvalue():
                            raise ValueError("conflicting canonical resource")
                        resources[key] = buffer.getvalue()
                    discovered.append(fact)
                else:
                    for child in actual.children():
                        walk(child, path + "/" + child.name, ancestors + (id(actual),))

            walk(node, definition["sourcePath"])
            if discovered != definition["canvases"]:
                raise ValueError("skill canvas source closure differs")
            groups.setdefault(skill_id, []).append({"skillId": skill_id, "level": level,
                "properties": metadata(node, skill, WzUolProperty), "source": definition["sourcePath"],
                "sourceSha256": SKILL_SHA, "canvases": [source_frame(f) for f in discovered]})
    finally:
        if mw is not None: mw.close()
        if sw is not None: sw.close()

    if (len(repairs), len(bodies), len(resources)) != (16, 172, 202):
        raise ValueError("source overlay closure differs from 16/172/202 baseline")
    # Recheck sources and baseline before the first write. No existing body is copied or rewritten.
    pinned_inputs(source_fsdb)
    json.dumps([repairs, groups], ensure_ascii=False, allow_nan=False)
    staging_path(output, source_fsdb, empty=True)
    for tid, record in repairs.items():
        write_json(output / "[struct]mob.Mob" / f"mob.{tid}.json", record)
    for relative in ("[struct]mob.Mob/.info.meta", "[struct]mob.Mob/.desc.meta"):
        (output / relative).write_bytes(contained_file(source_fsdb, relative).read_bytes())
    for skill_id, rows in groups.items():
        write_rows(output / "[group]mob.SkillLevel" / f"skill.{skill_id}.jsonl", rows)
    write_json(output / "[group]mob.SkillLevel/.info.meta", LEVEL_SCHEMA)
    for relative, text in {
        "[group]mob.SkillLevel/.desc.meta": "CMS079 MobSkill 原始等级与画布引用；不是运行计划或采用许可。",
        "[resource]MobSkill/.desc.meta": "CMS079 MobSkill 原尺寸 RGBA；仅显式 UOL 共享源身份。",
    }.items():
        target = output / relative; target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text + "\n", encoding="utf-8", newline="\n")
    for key, data in sorted(resources.items()):
        target = output / "[resource]MobSkill" / (key + ".png")
        target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(data)
    manifest = {"formatVersion": 1, "mode": "mob-skill-source-overlay-only", "readerRegion": "EMS", "wzVersion": 79,
        "mobSha256": EXPECTED_MOB_SHA256, "skillSha256": SKILL_SHA, "sourceAuditSha256": AUDIT_SHA,
        "adoptionRegistrySha256": digest(REGISTRY), "publishable": False, "promotionPerformed": False,
        "runtimeIntegrated": False, "existingBodyFilesWritten": False, "adoptedValuesWrittenToSource": False,
        "dr01Status": "OPEN-EXTERNAL-SUMMON-EFFECT-MAPPING", "baseFsdbIdentity": tree_identity(source_fsdb),
        "repairs": list(repairs), "bodyFacts": bodies, "ordinarySideEffects": ordinary,
        "summonEdges": audit["summonEdges"], "unresolvedSourceDependencies": audit["issues"],
        "blockedDefinitions": [f"{d['skillId']}/{d['level']}" for d in registry["definitions"] if d["status"] == "BLOCK"],
        "definitionDecisions": registry["summary"]["definitions"],
        "resourcesSha256": {key: hashlib.sha256(value).hexdigest() for key, value in sorted(resources.items())},
        "importerSourcesSha256": {p.name: digest(p) for p in (Path(__file__), Path(__file__).with_name("import_mob_content.py"))},
        "readerSourcesSha256": {p.relative_to(wzpy_root).as_posix(): digest(p) for p in sorted((Path(wzpy_root) / "wzpy").rglob("*.py"))},
        "contentIdentity": tree_identity(output)}
    write_json(output / MANIFEST, manifest)
    verified = verify_stage(output, source_fsdb)
    return verified


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mob-wz", type=Path)
    parser.add_argument("--skill-wz", type=Path)
    parser.add_argument("--wzpy-root", type=Path)
    parser.add_argument("--source-fsdb", type=Path, default=BASE)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--verify-only", action="store_true", help="Read an existing overlay; write nothing")
    args = parser.parse_args()
    if args.verify_only:
        if any(v is not None for v in (args.mob_wz, args.skill_wz, args.wzpy_root)):
            parser.error("--verify-only does not accept WZ/reader arguments")
        result = verify_stage(args.out, args.source_fsdb)
    else:
        if any(v is None for v in (args.mob_wz, args.skill_wz, args.wzpy_root)):
            parser.error("source import requires --mob-wz, --skill-wz and --wzpy-root")
        result = import_skill_content(args.mob_wz, args.skill_wz, args.wzpy_root, args.source_fsdb, args.out)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
