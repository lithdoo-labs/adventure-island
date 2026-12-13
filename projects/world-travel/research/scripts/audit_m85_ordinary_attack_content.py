"""Read-only CMS079 ordinary-attack audit; writes research JSON, never FSDB.

Run from the repository root with --output design/references/M8.5-CONTENT-AUDIT.json.
MobSkill references are inventoried as exclusions; Skill.wz is never opened.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
FSDB = ROOT / "content/[FSDB]adventure"
MOB_SHA256 = "6d5503fb78ec5a94f9f714d8712ab36b47257ac0b9ad8640e016e10fe67826ec"
PINS = {
    "openms": "07994de02756356e3e025e3aca9e79433898d2c8",
    "maplestory-v62-decomp": "e7e4ca75337fbb9581127614f7de8b6bfa83e4be",
}
REFERENCE_FILES = {
    "openms": ["docs/offline-combat.md", "client/src/combat/offline-mobs.js",
                "client/src/combat/offline-mob-flight.js", "client/src/combat/offline-field.js",
                "client/tools/life-data.js", "client/src/combat/offline-mob-renderer.js"],
    "maplestory-v62-decomp": ["PROGRESS.csv", "src/c/gmsv62/FUN_005c9d88.c",
                             "src/c/gmsv62/FUN_005cc564.c", "src/c/gmsv62/FUN_005cdf7c.c",
                             "src/c/gmsv62/FUN_005db4cd.c", "src/c/gmsv62/FUN_005d92df.c",
                             "src/c/gmsv62/FUN_005e4d3f.c", "src/c/gmsv62/FUN_005ccbeb.c"]}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def tree_identity():
    digest = hashlib.sha256()
    paths = sorted(p for p in FSDB.rglob("*") if p.is_file())
    for path in paths:
        digest.update(path.relative_to(FSDB).as_posix().encode() + b"\0" + bytes.fromhex(sha(path)))
    return {"files": len(paths), "sha256": digest.hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    if FSDB == output or FSDB in output.parents:
        raise ValueError("research output must not be inside FSDB")
    source = ROOT / ".work/m8-wz/冒险岛online/Mob.wz"
    if sha(source) != MOB_SHA256:
        raise ValueError("CMS079 Mob.wz source hash mismatch")
    references = {}
    for repo, pin in PINS.items():
        location = ROOT / ".work/references" / repo
        commit = subprocess.check_output(["git", "-C", str(location), "rev-parse", "HEAD"], text=True).strip()
        dirty = subprocess.check_output(["git", "-C", str(location), "status", "--porcelain"], text=True)
        if commit != pin or dirty:
            raise ValueError(f"reference mismatch or dirty checkout: {repo}")
        references[repo] = {"commit": commit, "clean": True}

    sys.path[:0] = [str(ROOT / ".work/tools/wz-python"), str(ROOT / "scripts/wz_fsdb")]
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas
    from import_mob_content import property_value
    from PIL import Image

    before = tree_identity()
    input_hashes = {}

    def remember(path):
        input_hashes[path.relative_to(ROOT).as_posix()] = sha(path)
        return path

    def properties(node):
        return {child.name: property_value(child) for child in node.children()}

    def resolve(node):
        visited = set()
        while isinstance(node, WzUolProperty):
            if id(node) in visited or node.parent is None:
                raise ValueError("invalid UOL")
            visited.add(id(node))
            node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError("missing UOL destination")
        return node

    def canvas_fact(node):
        resolved = resolve(node)
        if not isinstance(resolved, WzCanvasProperty):
            raise ValueError("expected canvas")
        with decode_canvas(resolved, region="EMS") as image, image.convert("RGBA") as rgba:
            return {"width": rgba.width, "height": rgba.height,
                    "properties": properties(resolved),
                    "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest()}

    placements = defaultdict(list)
    maps = {}
    for path in sorted((FSDB / "[struct]map.Map").glob("*.json")):
        record = read_json(remember(path))
        maps[record["mapId"]] = {"swim": record["info"].get("swim", 0)}
    placement_tables = list((FSDB / "[group]mob.Placement").glob("*.jsonl"))
    for path in sorted(placement_tables):
        map_id = path.stem.removeprefix("map.")
        for row in rows(remember(path)):
            placements[row["id"]].append({"mapId": map_id, "sourceIndex": row["sourceIndex"],
                                          "hide": row.get("hide", 0), "swim": maps[map_id]["swim"]})

    result = {"date": "2026-12-06", "scope": "CMS079 source facts and current FSDB comparison; no runtime parity or publication",
              "excluded": {"MobSkill": True, "SkillWzOpened": False, "statusEffectsEnabled": False},
              "source": {"path": source.relative_to(ROOT).as_posix(), "sha256": MOB_SHA256, "region": "EMS"},
              "references": references, "templates": [], "mismatches": [], "inputFiles": input_hashes}
    wz = WzFile.open(str(source), region="EMS")
    try:
        if wz.version != 79:
            raise ValueError("expected CMS079 WZ version")
        result["source"]["version"] = wz.version
        images = dict(wz.root.walk_images())
        for path in sorted((FSDB / "[struct]mob.Mob").glob("*.json")):
            record = read_json(remember(path))
            template_id = record["mobId"]
            raw_root = images[template_id + ".img"].parse()
            chain = [template_id]
            artwork = raw_root
            while artwork.child("info") and artwork.child("info").child("link"):
                target = str(artwork.child("info").child("link").value).zfill(7)
                if target in chain:
                    raise ValueError("cyclic artwork link")
                chain.append(target)
                artwork = images[target + ".img"].parse()
            if chain != record["linkChain"] or chain[-1] != record["artworkId"]:
                raise ValueError("artwork link mismatch")
            raw_info = properties(raw_root.child("info"))
            info_diff = {key: {"source": raw_info.get(key), "fsdb": record["info"].get(key)}
                         for key in sorted(raw_info.keys() | record["info"].keys())
                         if raw_info.get(key) != record["info"].get(key)}
            frame_rows = rows(remember(FSDB / "[group]mob.ActionFrame" / f"mob.{template_id}.jsonl"))
            frame_index = {(row["action"], row["frame"]): row for row in frame_rows}
            template = {"id": template_id, "name": record["name"], "artworkId": chain[-1], "linkChain": chain,
                        "sourceInfo": raw_info, "infoDifferences": info_diff,
                        "placements": placements[template_id], "attacks": []}
            for action in artwork.children():
                if not re.fullmatch(r"attack\d+", action.name):
                    continue
                info = action.child("info")
                attack = {"action": action.name, "sourcePath": f"Mob.wz/{chain[-1]}.img/{action.name}",
                          "info": properties(info) if info else None, "bodyFrames": [], "auxiliaryCanvases": []}
                for node in sorted((n for n in action.children() if n.name.isdigit()), key=lambda n: int(n.name)):
                    fact = canvas_fact(node)
                    row = frame_index.get((action.name, node.name))
                    fact.update({"frame": node.name, "fsdbPresent": row is not None})
                    if row:
                        png = remember(FSDB / "[resource]Mob" / (row["resource"] + ".png"))
                        with Image.open(png) as image, image.convert("RGBA") as rgba:
                            pixel_match = (list(rgba.size) == [fact["width"], fact["height"]]
                                           and hashlib.sha256(rgba.tobytes()).hexdigest() == fact["rgbaSha256"])
                        metadata_match = (row["properties"] == fact["properties"]
                                          and [row["width"], row["height"]] == [fact["width"], fact["height"]])
                        fact.update({"resource": row["resource"], "metadataMatch": metadata_match, "rgbaMatch": pixel_match})
                        if not pixel_match or not metadata_match:
                            result["mismatches"].append({"template": template_id, "action": action.name, "frame": node.name})
                    else:
                        result["mismatches"].append({"template": template_id, "action": action.name, "frame": node.name, "kind": "missing-body-frame"})
                    attack["bodyFrames"].append(fact)

                def walk_aux(node, relative_path):
                    resolved = resolve(node)
                    if isinstance(resolved, WzCanvasProperty):
                        fact = canvas_fact(node)
                        fact.update({"path": relative_path, "uol": str(node.value) if isinstance(node, WzUolProperty) else None})
                        attack["auxiliaryCanvases"].append(fact)
                        return
                    for child in resolved.children():
                        walk_aux(child, relative_path + "/" + child.name)

                if info:
                    walk_aux(info, "info")
                attack["bodyDurationMs"] = (sum(f["properties"]["delay"] for f in attack["bodyFrames"])
                                            if all(isinstance(f["properties"].get("delay"), int) and f["properties"]["delay"] > 0
                                                   for f in attack["bodyFrames"]) else None)
                template["attacks"].append(attack)
            template["attackBodyRows"] = sum(1 for row in frame_rows if re.fullmatch(r"attack\d+", row["action"]))
            if template["attackBodyRows"] != sum(len(a["bodyFrames"]) for a in template["attacks"]):
                raise ValueError("attack row population mismatch")
            result["templates"].append(template)
    finally:
        wz.close()

    attacks = [a for t in result["templates"] for a in t["attacks"]]
    body = [f for a in attacks for f in a["bodyFrames"]]
    aux = [f for a in attacks for f in a["auxiliaryCanvases"]]
    result["population"] = {"maps": len(maps), "placementTables": len(placement_tables),
                            "placements": sum(map(len, placements.values())), "templates": len(result["templates"])}
    result["summary"] = {"templatesWithOrdinaryAttackActions": sum(bool(t["attacks"]) for t in result["templates"]),
                         "actions": len(attacks), "types": dict(Counter(str(a["info"].get("type")) for a in attacks)),
                         "bodyFrames": len(body), "bodyUniqueResources": len({f.get("resource") for f in body}),
                         "bodyMissingDelay": sum("delay" not in f["properties"] for f in body),
                         "bodyMissingRect": sum("lt" not in f["properties"] or "rb" not in f["properties"] for f in body),
                         "bodyMetadataAndRgbaMatch": not result["mismatches"],
                         "auxiliaryCanvasReferences": len(aux),
                         "auxiliaryUniqueRgba": len({(f["width"], f["height"], f["rgbaSha256"]) for f in aux}),
                         "auxiliaryMissingDelay": sum("delay" not in f["properties"] for f in aux),
                         "templatesWithInfoDifferences": sum(bool(t["infoDifferences"]) for t in result["templates"]),
                         "templatesWithExcludedSkillReferences": sum(bool(t["sourceInfo"].get("skill")) for t in result["templates"])}
    result["summary"].update({
        "placementsWithAttackArtwork": sum(len(t["placements"]) for t in result["templates"] if t["attacks"]),
        "attackTemplatesAlsoReferencingExcludedSkills": sum(bool(t["attacks"]) and bool(t["sourceInfo"].get("skill")) for t in result["templates"]),
        "auxiliaryGroups": dict(Counter(f["path"].split("/")[1] for f in aux)),
        "infoDifferenceFields": dict(Counter(key for t in result["templates"] for key in t["infoDifferences"])),
        "bodyUniqueDecodedRgbaBytes": sum(f["width"] * f["height"] * 4 for f in {f["resource"]: f for f in body}.values()),
    })
    result["referenceFiles"] = {repo + "/" + name: sha(ROOT / ".work/references" / repo / name)
                                for repo, names in REFERENCE_FILES.items() for name in names}
    with (ROOT / ".work/references/maplestory-v62-decomp/PROGRESS.csv").open(encoding="utf-8") as stream:
        wanted = {Path(name).stem for name in REFERENCE_FILES["maplestory-v62-decomp"] if name.endswith(".c")}
        result["gms062FunctionStates"] = [row for row in csv.reader(stream) if len(row) > 3 and row[3] in wanted]
    result["ledgerFiles"] = {name: sha(ROOT / "research/source-of-truth" / name)
                             for name in ["README.md", "claims.csv", "evidence.csv", "gaps.csv", "documents.csv", "issue-crosswalk.csv"]}
    result["implementationFiles"] = {name: sha(ROOT / name) for name in [
        "scripts/wz_fsdb/import_mob_content.py", "scripts/pwa/read-adventure-map-simulation-plan.mjs",
        "systems/adventure-map/content-build/map-simulation-plan-build.mjs", "systems/adventure-map/map/map-runtime-state.mjs",
        "systems/adventure-map/combat/mob/mob-simulation.mjs", "systems/adventure-map/subsystem.mjs",
        "../../src/presentation/components/ms-mob/src/validate.mjs", "systems/adventure-map/combat/contact/contact-runtime.mjs"]}
    result["preservation"] = {"before": before, "after": tree_identity()}
    if result["preservation"]["before"] != result["preservation"]["after"]:
        raise ValueError("FSDB changed during read-only audit")
    result["readerSources"] = {p.relative_to(ROOT).as_posix(): sha(p) for p in sorted((ROOT / ".work/tools/wz-python/wzpy").rglob("*.py"))}
    result["auditScriptSha256"] = sha(Path(__file__))
    result["reproduction"] = "python research/scripts/audit_m85_ordinary_attack_content.py --output design/references/M8.5-CONTENT-AUDIT.json"
    result["publicationBoundary"] = {"bodyFramesPresentInFsdb": True, "attackInfoAndAuxiliaryFramesPublished": False,
                                      "currentRuntimeAllowsAttackActions": False, "runtimeParityTested": False}
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"population": result["population"], "summary": result["summary"], "preservation": result["preservation"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
