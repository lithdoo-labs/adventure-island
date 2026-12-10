"""Rebuild the nine M8.6 source records and the two staging-only ban repairs."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "scripts/wz_fsdb"), str(ROOT / ".work/tools/wz-python")]
from import_mob_skill_content import (BASE, MANIFEST, REGISTRY, digest, metadata,
                                      read_json, read_rows, verify_stage)
from wzpy import WzFile, WzUolProperty
from wzpy.canvas import decode_canvas

STAGE = ROOT / ".work/m8.6-dr01/acceptance-v2/first/[FSDB]adventure"
REPORT = ROOT / "design/references/M8.6-BLOCKED-SOURCE-REPAIRS.json"
WZ = ROOT / ".work/m8-wz/冒险岛online"
EFFECT = ROOT / ".work/m8.6-dr01/summon-crosscheck/Effect.wz"
MAP_SHA = "9e0d2a0fcecac2c99ee3cb15b03c41b5617d7d0637b55fb132f0eeed27155f69"
EFFECT_SHA = "46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ban_repair(stage, mob_images, map_images, ref):
    tid = ref["templateId"]
    image = mob_images[f"{tid}.img"].parse()
    ban = metadata(image.get("info/ban"), image, WzUolProperty)
    source_skill = image.get("info/skill/" + ref["sourceIndex"])
    require(source_skill.child("skill").value == 129 and source_skill.child("level").value == ref["level"],
            "ban config belongs to a different caster")
    path = f"[struct]mob.Mob/mob.{tid}.json"
    staged = read_json(stage / path)
    require(staged["info"]["ban"] is None, "ban repair expects an explicit staging null")
    dest = ban["banMap"]["0"]
    field, name = dest["field"], dest["portal"]
    portal_path = f"Map/Map{str(field)[0]}/{field}.img"
    portals = map_images[portal_path].parse().get("portal")
    formal = read_rows(BASE / f"[group]map.Portal/map.{field}.jsonl")
    points = []
    for node in portals.children():
        if node.child("pn").value == name:
            point = {k: node.child(k).value for k in ("pn", "pt", "x", "y")}
            points.append({"sourceIndex": int(node.name), **point})
    keys = ("pn", "pt", "x", "y")
    require(points and sorted(tuple(p[k] for k in keys) for p in points) ==
            sorted(tuple(p[k] for k in keys) for p in formal if p["pn"] == name),
            "destination candidates differ from formal map content")
    return {"baseStageFile": path, "baseSha256": digest(stage / path),
            "source": f"Mob.wz/{tid}.img/info/ban",
            "patch": [{"op": "test", "path": "/info/ban", "value": None},
                      {"op": "replace", "path": "/info/ban", "value": ban}],
            "portalSource": f"Map.wz/{portal_path}/portal",
            "matchingPortals": sorted(points, key=lambda p: p["sourceIndex"])}


def summon_candidate():
    with WzFile.open(str(EFFECT), region="EMS") as wz:
        image = dict(wz.root.walk_images())["Summon.img"].parse()
        branch = image.get("1")
        frames = []
        for frame in branch.children():
            with decode_canvas(frame, region="EMS") as pixels:
                rgba = pixels.convert("RGBA")
                png = io.BytesIO()
                rgba.save(png, format="PNG", compress_level=9)
                frames.append({"index": int(frame.name), "size": list(rgba.size),
                               "origin": list(frame.child("origin").value), "z": frame.child("z").value,
                               "sourceDelay": frame.child("delay").value if frame.child("delay") else None,
                               "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest(),
                               "png": base64.b64encode(png.getvalue()).decode("ascii")})
    return {"path": "Effect.wz/Summon.img/1", "mappingVerified": False, "frames": frames}


def rebuild(stage):
    verify_stage(stage)
    manifest = read_json(stage / MANIFEST)
    expected = {WZ / "Mob.wz": manifest["mobSha256"], WZ / "Map.wz": MAP_SHA, EFFECT: EFFECT_SHA}
    for path, sha in expected.items():
        require(digest(path) == sha, f"source identity mismatch: {path.name}")
    registry = read_json(REGISTRY)
    rows = []
    with WzFile.open(str(WZ / "Mob.wz"), region="EMS") as mobs, WzFile.open(str(WZ / "Map.wz"), region="EMS") as maps:
        mob_images, map_images = dict(mobs.root.walk_images()), dict(maps.root.walk_images())
        for definition in registry["definitions"]:
            if definition["status"] != "BLOCK":
                continue
            skill, level = definition["skillId"], definition["level"]
            source = next(d for d in read_rows(stage / f"[group]mob.SkillLevel/skill.{skill}.jsonl") if d["level"] == level)
            refs = [r for r in registry["activeReferences"] if (r["skillId"], r["level"]) == (skill, level)]
            row = {"skillId": skill, "level": level, "source": source["source"],
                   "sourceFields": definition["sourceFields"], "activeReferences": refs,
                   "visuals": [{k: c[k] for k in ("path", "resolvedSource", "sourceDelay", "properties",
                                                   "width", "height", "resource")} for c in source["canvases"]]}
            for ref in refs:
                prefix = f"Mob.wz/{ref['artworkId']}.img/{ref['action']}/"
                ref["bodyFrames"] = [f for f in manifest["bodyFacts"] if f["sourcePath"].startswith(prefix)]
                # A linked template can contribute the same artwork to the manifest twice.
                ref["bodyFrames"] = list({f["frame"]: f for f in ref["bodyFrames"]}.values())
                require(sum(f["properties"]["delay"] for f in ref["bodyFrames"]) == ref["bodyDurationMs"],
                        "skill body timing mismatch")
            if skill == 129:
                require(len(refs) == 1, "expected one source caster per banishment level")
                row["sourceRepair"] = ban_repair(stage, mob_images, map_images, refs[0])
            if skill == 200:
                row["externalCandidate"] = summon_candidate()
            rows.append(row)
    require(len(rows) == 9 and sum(len(r["activeReferences"]) for r in rows) == 10,
            "blocked definition or reference missing")
    return {"formatVersion": 1, "purpose": "isolated-source-repair", "runtimeIntegrated": False,
            "sourceHashes": {p.name: sha for p, sha in expected.items()} | {"Skill.wz": manifest["skillSha256"]},
            "stageManifestSha256": digest(stage / MANIFEST), "adoptionRegistrySha256": digest(REGISTRY),
            "levels": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", type=Path, default=STAGE)
    parser.add_argument("--emit", action="store_true", help="print reconstructed JSON instead of verifying the saved copy")
    args = parser.parse_args()
    report = rebuild(args.stage)
    if args.emit:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        require(report == read_json(REPORT), "recorded blocked-skill source facts or ban repairs differ")
        print("Verified 9 levels, 10 references, 2 ban repairs and the four candidate summon frames.")


if __name__ == "__main__":
    main()
