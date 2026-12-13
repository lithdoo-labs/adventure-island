"""Read-only M8.6 WZ/FSDB skill audit; no publication or runtime changes.

Run at repo root: python research/scripts/audit_m86_mob_skill_content.py
  --output design/references/M8.6-CONTENT-AUDIT.json
The only write is the requested research JSON. Missing source semantics stay open.
"""
from __future__ import annotations

import argparse
from collections import Counter, deque
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
FSDB = ROOT / "content/[FSDB]adventure"
SOURCES = {
    "Mob.wz": "6d5503fb78ec5a94f9f714d8712ab36b47257ac0b9ad8640e016e10fe67826ec",
    "Skill.wz": "c23c1409ec801c89b5bbc13308014c202efbfb3002efb4da7f33359f0430323f",
}
PINS = {"openms": "07994de02756356e3e025e3aca9e79433898d2c8",
        "maplestory-v62-decomp": "e7e4ca75337fbb9581127614f7de8b6bfa83e4be"}
REFERENCE_FILES = {
    "openms": ["client/tools/life-data.js", "client/tools/skill-combat-data.js",
               "client/src/skills/skill-diseases.js", "client/src/skills/skill-costs.js",
               "client/src/combat/mob-skill-status.js", "client/src/combat/offline-field.js",
               "client/src/combat/offline-mobs.js", "client/src/combat/mob-hit.js", "docs/hitboxes.md",
               "server/src/field-combat.js", "server/src/skill-hooks.js", "server/src/skill-durable-state.js"],
    "maplestory-v62-decomp": ["PROGRESS.csv", "src/c/gmsv62/FUN_00650e90.c",
                             "src/c/gmsv62/FUN_006512c0.c", "src/c/gmsv62/gmsv62_globals.h",
                             "src/lifted/msmain/chunk_00194.c"],
}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def identity(paths, base=ROOT):
    digest = hashlib.sha256()
    files = sorted(set(p for p in paths if p.is_file()), key=lambda p: p.relative_to(base).as_posix())
    for p in files:
        digest.update(p.relative_to(base).as_posix().encode() + b"\0" + bytes.fromhex(sha(p)))
    return {"files": len(files), "sha256": digest.hexdigest()}


def protected_paths():
    prefixes = ("systems/", "components/", "test/", "scripts/pwa/", "scripts/wz_fsdb/",
                "research/source-of-truth/")
    names = git("ls-files").splitlines()
    return [ROOT / n for n in names if n.startswith(prefixes)
            or (n.startswith("design/references/") and n.endswith(".json"))]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    output = parser.parse_args().output.resolve()
    # Never overwrite input reports or write outside the research result directory.
    if output.parent != ROOT / "design/references" or output.name != "M8.6-CONTENT-AUDIT.json":
        raise ValueError("output must be design/references/M8.6-CONTENT-AUDIT.json")
    source_paths = {name: ROOT / ".work/m8-wz/冒险岛online" / name for name in SOURCES}
    for name, p in source_paths.items():
        if sha(p) != SOURCES[name]:
            raise ValueError(f"source hash mismatch: {name}")
    references = {}
    for repo, pin in PINS.items():
        location = ROOT / ".work/references" / repo
        if git("-C", str(location), "rev-parse", "HEAD") != pin or git("-C", str(location), "status", "--porcelain"):
            raise ValueError(f"fixed reference mismatch/dirty: {repo}")
        references[repo] = {"commit": pin, "clean": True}
    reference_hashes = {repo + "/" + name: sha(ROOT / ".work/references" / repo / name)
                        for repo, files in REFERENCE_FILES.items() for name in files}
    sys.path[:0] = [str(ROOT / ".work/tools/wz-python"), str(ROOT / "scripts/wz_fsdb")]
    from wzpy import WzFile, WzCanvasProperty, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    def snapshot():
        return {"fsdb": identity(FSDB.rglob("*"), FSDB),
                "runtimeLedgerAndHistoricalReports": identity(protected),
                "loomRealmGitlink": git("rev-parse", "HEAD:frameworks/loom-realm"),
                "loomRealmHead": git("-C", "../../frameworks/loom-realm", "rev-parse", "HEAD"),
                "loomRealmStatus": git("-C", "../../frameworks/loom-realm", "status", "--porcelain")}

    protected = [p for p in protected_paths() if p != output]
    before = snapshot()
    result = {"date": "2026-12-07", "phase": "M8.6 step 2 research only",
              "head": git("rev-parse", "HEAD"), "branch": git("branch", "--show-current"),
              "sources": {n: {"path": p.relative_to(ROOT).as_posix(), "sha256": SOURCES[n], "region": "EMS"}
                          for n, p in source_paths.items()},
              "references": references, "templates": [], "definitions": [], "ordinarySideEffects": [],
              "summonEdges": [], "issues": [], "bodyMismatches": [], "canvases": [], "inputFiles": {}}
    inputs = result["inputFiles"]

    def remember(p):
        inputs[p.relative_to(ROOT).as_posix()] = sha(p)
        return p

    def path_of(node):
        parts = []
        while node is not None:
            parts.append(node.name)
            node = node.parent
        return "/".join(reversed(parts))

    def resolve(node, stack=()):
        while isinstance(node, WzUolProperty):
            if id(node) in stack or node.parent is None:
                raise ValueError("cyclic/detached UOL")
            stack += (id(node),)
            node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError("missing UOL target")
        return node

    def metadata(node, ancestors=()):
        if node is None:
            return None
        if id(node) in ancestors:
            raise ValueError("cyclic metadata tree")
        if isinstance(node, WzUolProperty):
            resolved = resolve(node)
            return {"$uol": node.value, "$resolvedPath": path_of(resolved),
                    "$resolved": metadata(resolved, ancestors + (id(node),))}
        children = list(node.children())
        if children:
            return {n.name: metadata(n, ancestors + (id(node),)) for n in children}
        value = node.value
        if isinstance(value, tuple):
            return list(value)
        if value is None or isinstance(value, (str, int, float, bool, list)):
            return value
        raise ValueError(f"unhandled metadata {node.type_name}: {path_of(node)}")

    pixels = {}

    def canvas_fact(node, archive, alias):
        actual = resolve(node)
        if not isinstance(actual, WzCanvasProperty):
            raise ValueError("frame is not a Canvas")
        props = {n.name: metadata(n) for n in actual.children()}
        unresolved = [k for k in ("_inlink", "_outlink", "source") if k in props]
        if unresolved:
            raise ValueError(f"canvas link requires explicit resolution: {alias}: {unresolved}")
        key = (archive, path_of(actual))
        if key not in pixels:
            with decode_canvas(actual, region="EMS") as image, image.convert("RGBA") as rgba:
                if rgba.size != (actual.width, actual.height):
                    raise ValueError("decoded dimensions differ")
                pixels[key] = {"width": rgba.width, "height": rgba.height,
                               "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest()}
        fact = {"sourcePath": alias, "resolvedSource": archive + "/" + path_of(actual),
                "uol": node.value if isinstance(node, WzUolProperty) else None,
                **pixels[key], "properties": props}
        result["canvases"].append(fact)
        return fact

    def walk_canvases(node, archive, path, ancestors=()):
        actual = resolve(node)
        if id(actual) in ancestors:
            raise ValueError(f"recursive visual UOL: {path}")
        if isinstance(actual, WzCanvasProperty):
            return [canvas_fact(node, archive, path)]
        out = []
        for c in actual.children():
            out.extend(walk_canvases(c, archive, path + "/" + c.name, ancestors + (id(actual),)))
        return out

    maps = sorted((FSDB / "[struct]map.Map").glob("*.json"))
    for p in maps:
        remember(p)
    placement_tables = sorted((FSDB / "[group]mob.Placement").glob("*.jsonl"))
    placements = {}
    for p in placement_tables:
        for v in rows(remember(p)):
            placements.setdefault(v["id"], []).append({"mapId": p.stem.removeprefix("map."),
                                                       "sourceIndex": v["sourceIndex"], "hide": v.get("hide", 0)})
    base_files = {read_json(p)["mobId"]: p for p in sorted((FSDB / "[struct]mob.Mob").glob("*.json"))}
    queue = deque(sorted(base_files))
    visited, definition_keys = set(), set()
    mw = WzFile.open(str(source_paths["Mob.wz"]), region="EMS")
    sw = WzFile.open(str(source_paths["Skill.wz"]), region="EMS")
    try:
        if mw.version != 79 or sw.version != 79:
            raise ValueError("expected WZ version 79")
        for n in SOURCES:
            result["sources"][n]["version"] = 79
        images = dict(mw.root.walk_images())
        skill_root = dict(sw.root.walk_images())["MobSkill.img"].parse()
        result["archiveMobSkillIdCount"] = len(list(skill_root.children()))

        def add_definition(skill, level, owner):
            key = (int(skill), int(level))
            if key in definition_keys:
                existing = next((d for d in result["definitions"] if (d["skillId"], d["level"]) == key), None)
                if existing is not None:
                    existing["users"].append(owner)
                else:
                    result["issues"].append({"kind": "missing-skill-level", "skillId": skill, "level": level, "owner": owner})
                return
            definition_keys.add(key)
            branch = skill_root.child(str(skill))
            levels = branch.child("level") if branch else None
            node = levels.child(str(level)) if levels else None
            if node is None:
                result["issues"].append({"kind": "missing-skill-level", "skillId": skill, "level": level, "owner": owner})
                return
            path = f"Skill.wz/MobSkill.img/{skill}/level/{level}"
            definition = {"skillId": key[0], "level": key[1], "sourcePath": path,
                          "raw": metadata(node), "users": [owner],
                          "canvases": walk_canvases(node, "Skill.wz", path)}
            result["definitions"].append(definition)
            # Keep source duplicate entries: they may denote two summon slots.
            if key[0] == 200:
                for c in node.children():
                    if c.name.isdigit():
                        if not isinstance(c.value, int):
                            raise ValueError("non-integer summon template reference")
                        tid = str(c.value).zfill(7)
                        result["summonEdges"].append({"skillId": key[0], "level": key[1], "sourceIndex": c.name,
                                                      "templateId": tid, "alreadyInBase": tid in base_files})
                        queue.append(tid)
                if node.child("summonEffect"):
                    result["issues"].append({"kind": "external-summon-effect-mapping-open", "sourcePath": path + "/summonEffect",
                                              "value": node.child("summonEffect").value})

        while queue:
            tid = queue.popleft()
            if tid in visited:
                continue
            if len(visited) >= 512:
                raise ValueError("research graph safety bound reached; closure not complete")
            visited.add(tid)
            if tid + ".img" not in images:
                result["issues"].append({"kind": "missing-summon-template", "templateId": tid})
                continue
            raw = images[tid + ".img"].parse()
            info = metadata(raw.child("info")) or {}
            chain, art = [tid], raw
            while art.child("info") and art.child("info").child("link"):
                target = str(art.child("info").child("link").value).zfill(7)
                if target in chain or target + ".img" not in images:
                    raise ValueError("invalid Mob artwork link")
                chain.append(target)
                art = images[target + ".img"].parse()
            existing = read_json(remember(base_files[tid])) if tid in base_files else None
            if existing and (existing["linkChain"] != chain or existing["artworkId"] != chain[-1]):
                raise ValueError("current Mob artwork link differs from source")
            action_file = FSDB / "[group]mob.ActionFrame" / f"mob.{tid}.jsonl"
            published = {(v["action"], v["frame"]): v for v in rows(remember(action_file))} if action_file.exists() else {}
            refs = info.get("skill") or {}
            template = {"templateId": tid, "inBase": tid in base_files, "placements": placements.get(tid, []),
                        "sourceInfo": info, "linkChain": chain, "artworkId": chain[-1],
                        "fsdbSkillFieldPresent": "skill" in existing["info"] if existing else False,
                        "fsdbSkill": existing["info"].get("skill") if existing else None,
                        "sourceSkillReferences": refs, "skillActions": [], "referenceActions": [],
                        "ordinaryActions": [n.name for n in art.children() if re.fullmatch(r"attack\d+", n.name)]}
            for action in art.children():
                if re.fullmatch(r"skill\d+", action.name):
                    path = f"Mob.wz/{chain[-1]}.img/{action.name}"
                    frames = []
                    for node in sorted((n for n in action.children() if n.name.isdigit()), key=lambda n: int(n.name)):
                        fact = canvas_fact(node, "Mob.wz", path + "/" + node.name)
                        row = published.get((action.name, node.name))
                        comparison = {"fsdbPresent": row is not None}
                        if row:
                            p = remember(FSDB / "[resource]Mob" / (row["resource"] + ".png"))
                            with Image.open(p) as image, image.convert("RGBA") as rgba:
                                pixel_match = rgba.size == (fact["width"], fact["height"]) and hashlib.sha256(rgba.tobytes()).hexdigest() == fact["rgbaSha256"]
                            meta_match = row["properties"] == fact["properties"] and (row["width"], row["height"]) == (fact["width"], fact["height"])
                            comparison.update(resource=row["resource"], rgbaMatch=pixel_match, metadataMatch=meta_match)
                            if not pixel_match or not meta_match:
                                result["bodyMismatches"].append({"templateId": tid, "sourcePath": fact["sourcePath"], "kind": "different-body"})
                        else:
                            result["bodyMismatches"].append({"templateId": tid, "sourcePath": fact["sourcePath"], "kind": "missing-body"})
                        frames.append({"frame": node.name, **fact, **comparison})
                    template["skillActions"].append({"action": action.name, "sourcePath": path,
                                                       "raw": metadata(action), "frames": frames,
                                                       "canvases": walk_canvases(action.child("info"), "Mob.wz", path + "/info") if action.child("info") else []})
                if re.fullmatch(r"attack\d+", action.name) and action.child("info"):
                    ai = metadata(action.child("info"))
                    for spelling in ("desease", "disease"):
                        if spelling in ai:
                            owner = {"kind": "ordinary-side-effect", "templateId": tid, "action": action.name,
                                     "sourceField": spelling, "skillId": ai[spelling], "level": ai.get("level"), "rawInfo": ai}
                            result["ordinarySideEffects"].append(owner)
                            if owner["level"] is not None:
                                add_definition(owner["skillId"], owner["level"], {k: v for k, v in owner.items() if k != "rawInfo"})
            for index, ref in sorted(refs.items(), key=lambda kv: int(kv[0])):
                action = f"skill{ref['action']}"
                exists = art.child(action) is not None
                template["referenceActions"].append({"sourceIndex": index, "raw": ref, "candidateAction": action,
                                                     "actionExists": exists, "mappingIsRuntimeProven": False})
                if not exists:
                    result["issues"].append({"kind": "missing-reference-action", "templateId": tid, "action": action})
                add_definition(ref["skill"], ref["level"], {"kind": "mob-skill-reference", "templateId": tid, "sourceIndex": index})
            result["templates"].append(template)
            if len(visited) % 16 == 0:
                print(json.dumps({"auditedTemplates": len(visited), "definitions": len(result["definitions"]),
                                  "decodedCanvases": len(pixels)}), flush=True)
    finally:
        mw.close()
        sw.close()

    result["templates"].sort(key=lambda t: t["templateId"])
    result["definitions"].sort(key=lambda d: (d["skillId"], d["level"]))
    bodies = [f for t in result["templates"] for a in t["skillActions"] for f in a["frames"]]
    effects = [f for d in result["definitions"] for f in d["canvases"]]
    refs = [v for t in result["templates"] for v in t["sourceSkillReferences"].values()]
    result["population"] = {"maps": len(maps), "placementTables": len(placement_tables),
                            "placements": sum(map(len, placements.values())), "baseTemplates": len(base_files),
                            "closureTemplates": len(result["templates"])}
    result["summary"] = {"templatesWithSkillReferences": sum(bool(t["sourceSkillReferences"]) for t in result["templates"]),
                         "skillTemplatesWithOrdinaryAttack": sum(bool(t["sourceSkillReferences"]) and bool(t["ordinaryActions"]) for t in result["templates"]),
                         "skillBearingPlacements": sum(len(t["placements"]) for t in result["templates"] if t["sourceSkillReferences"]),
                         "mapsWithSkillBearingPlacements": len({p["mapId"] for t in result["templates"] if t["sourceSkillReferences"] for p in t["placements"]}),
                         "skillReferences": len(refs), "referencedSkillIds": len({v["skill"] for v in refs}),
                         "referencedSkillLevels": len({(v["skill"], v["level"]) for v in refs}),
                         "definitionsIncludingOrdinarySideEffects": len(result["definitions"]),
                         "skillActions": sum(len(t["skillActions"]) for t in result["templates"]),
                         "bodyFrames": len(bodies), "bodyMissingDelay": sum("delay" not in f["properties"] for f in bodies),
                         "bodyMissingRect": sum("lt" not in f["properties"] or "rb" not in f["properties"] for f in bodies),
                         "bodyMetadataAndRgbaMatch": not result["bodyMismatches"],
                         "bodyUniqueResolvedCanvases": len({f["resolvedSource"] for f in bodies}),
                         "definitionCanvasReferences": len(effects),
                         "definitionMissingDelay": sum("delay" not in f["properties"] for f in effects),
                         "definitionCanvasGroups": dict(Counter(f["sourcePath"].split("/level/")[1].split("/")[1] for f in effects)),
                         "uniqueResolvedCanvases": len(pixels), "uniqueDecodedRgbaBytes": sum(p["width"] * p["height"] * 4 for p in pixels.values()),
                         "summonReferenceSlots": len(result["summonEdges"]),
                         "uniqueSummonTemplates": len({e["templateId"] for e in result["summonEdges"]}),
                         "newSummonTemplates": len({e["templateId"] for e in result["summonEdges"] if not e["alreadyInBase"]}),
                         "definitionsWithMpCon": sum("mpCon" in d["raw"] for d in result["definitions"]),
                         "definitionsWithHpConditionField": sum("hp" in d["raw"] for d in result["definitions"]),
                         "referenceEffectAfter": dict(Counter(str(v.get("effectAfter", "SOURCE-ABSENT")) for v in refs)),
                         "issuesByKind": dict(Counter(i["kind"] for i in result["issues"]))}
    result["referenceFiles"] = reference_hashes
    result["ledgerFiles"] = {p.name: sha(p) for p in (ROOT / "research/source-of-truth").iterdir() if p.is_file()}
    result["historicalNavigation"] = {n: sha(ROOT / n) for n in ["research/result/atlas/MOBSKILL-PIPELINE.md",
                                                               "research/result/task050-mob-combat.md"]}
    with (ROOT / ".work/references/maplestory-v62-decomp/PROGRESS.csv").open(encoding="utf-8") as stream:
        result["gms062FunctionStates"] = [v for v in csv.reader(stream) if len(v) > 3 and v[3] in {"FUN_00650e90", "FUN_006512c0"}]
    result["readerSources"] = {p.relative_to(ROOT).as_posix(): sha(p) for p in sorted((ROOT / ".work/tools/wz-python/wzpy").glob("*.py"))}
    result["preservation"] = {"before": before, "after": snapshot()}
    if result["preservation"]["before"] != result["preservation"]["after"]:
        raise ValueError("protected input changed during audit")
    if any(sha(p) != SOURCES[n] for n, p in source_paths.items()):
        raise ValueError("WZ changed during audit")
    result["auditScriptSha256"] = sha(Path(__file__))
    result["reproduction"] = "python research/scripts/audit_m86_mob_skill_content.py --output design/references/M8.6-CONTENT-AUDIT.json"
    result["publicationBoundary"] = {"sourceFsdbModified": False, "skillContentPublished": False,
                                      "runtimeModified": False, "runtimeParityTested": False,
                                      "newSkillFamilyOrParametersAdopted": False}
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"population": result["population"], "summary": result["summary"],
                      "preservation": result["preservation"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
