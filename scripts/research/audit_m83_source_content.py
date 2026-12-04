"""Verify M8.3 contact metadata against pinned read-only CMS079 WZ inputs.

Only JSON is written to stdout. No source archive or published content is changed.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")
REPO = Path(__file__).resolve().parents[2]
FSDB = REPO / "content/[FSDB]adventure"
PINS = {
    "Morph": "e9461b90aae1a46e1f41b527a1232974408b8bbb802a5df36868df10f24efe90",
    "Mob": "6d5503fb78ec5a94f9f714d8712ab36b47257ac0b9ad8640e016e10fe67826ec",
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wz-root", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    args = parser.parse_args()
    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    def resolve(node):
        seen = set()
        while isinstance(node, WzUolProperty):
            if id(node) in seen or node.parent is None:
                raise ValueError("Invalid source UOL")
            seen.add(id(node))
            node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError("Missing source node")
        return node

    def prop(node, name):
        item = node.child(name)
        if item is None:
            return None
        value = item.value
        return list(value) if isinstance(value, tuple) else value

    result = {"scope": "CMS079 source content only; no runtime semantics", "source": {},
              "morphFrames": [], "mobTemplates": [], "faceHitResources": []}
    result["readerPythonSources"] = {p.relative_to(args.wzpy_root).as_posix(): digest(p)
                                     for p in sorted((args.wzpy_root / "wzpy").rglob("*.py"))}
    result["auditScriptSha256"] = digest(Path(__file__))
    for name, expected in PINS.items():
        path = args.wz_root / f"{name}.wz"
        actual = digest(path)
        if actual != expected:
            raise ValueError(f"{name}.wz source hash mismatch")
        wz = WzFile.open(str(path), region="EMS")
        try:
            if wz.version != 79:
                raise ValueError("Unexpected WZ version")
            result["source"][name] = {"sha256": actual, "version": wz.version, "region": "EMS"}
            images = {str(int(p.rsplit("/", 1)[-1][:-4])): image
                      for p, image in wz.root.walk_images() if p.rsplit("/", 1)[-1][:-4].isdigit()}
            if name == "Morph":
                root = images["1001"].parse()
                for row in rows(FSDB / "[group]skill.MorphFrame/morph.1001.jsonl"):
                    frame = resolve(root.child(row["action"]).child(row["frame"]))
                    props = {key: prop(frame, key) for key in ("lt", "rb", "origin", "delay", "head")}
                    if any(props[key] != row["properties"].get(key) for key in props):
                        raise ValueError(f"Morph metadata mismatch: {row['action']}/{row['frame']}")
                    with decode_canvas(frame, region="EMS") as decoded:
                        with decoded.convert("RGBA") as rgba:
                            pixels = rgba.tobytes()
                            with Image.open(FSDB / "[resource]Skill" / f"{row['resource']}.png") as png:
                                with png.convert("RGBA") as published:
                                    if published.size != rgba.size or published.tobytes() != pixels:
                                        raise ValueError("Morph pixels mismatch")
                            result["morphFrames"].append({"path": f"1001.img/{row['action']}/{row['frame']}",
                                "size": list(rgba.size), "properties": props,
                                "alphaExtrema": list(rgba.getchannel("A").getextrema()),
                                "rgbaSha256": hashlib.sha256(pixels).hexdigest()})
            else:
                for path in sorted((FSDB / "[struct]mob.Mob").glob("*.json")):
                    record = json.loads(path.read_text(encoding="utf-8-sig"))
                    info = images[str(int(record["mobId"]))].parse().child("info")
                    fields = {k: prop(info, k) for k in ("bodyAttack", "notAttack", "PADamage", "level", "acc", "noFlip")}
                    if any(fields[k] != record["info"].get(k) for k in fields):
                        raise ValueError(f"Mob info mismatch {record['mobId']}")
                    art = images[str(int(record["artworkId"]))].parse()
                    actions = record["actions"]
                    selected = ["fly"] if "fly" in actions else ["stand", "move"] if "move" in actions else ["stand"]
                    checked, missing = 0, []
                    for row in rows(FSDB / "[group]mob.ActionFrame" / f"mob.{record['mobId']}.jsonl"):
                        if row["action"] not in selected:
                            continue
                        frame = resolve(art.child(row["action"]).child(row["frame"]))
                        for key in ("lt", "rb"):
                            if prop(frame, key) != row["properties"].get(key):
                                raise ValueError(f"Mob rectangle mismatch {record['mobId']}")
                        checked += 1
                        if prop(frame, "lt") is None or prop(frame, "rb") is None:
                            missing.append(f"{row['action']}/{row['frame']}")
                    result["mobTemplates"].append({"id": record["mobId"], "fields": fields,
                        "patrolFramesChecked": checked, "sourceAbsentRectangles": missing})

        finally:
            wz.close()

    # Face artwork is checked against published atlases, not an unavailable Character.wz.
    for path in sorted((FSDB / "[group]avatar.PartFrame").glob("avatar.part.face.*.jsonl")):
        for row in rows(path):
            if row["action"] == "hit":
                resource_path = FSDB / "[group]avatar.Resource" / path.name
                resources = {r["name"]: r for r in rows(resource_path)}
                verified = []
                for layer in row.get("layers", []):
                    item = resources[layer["resource"]]
                    atlas = FSDB / "[resource]Avatar" / f"{item['image']}.png"
                    with Image.open(atlas) as image:
                        image.load()
                        if min(item["x"], item["y"]) < 0 or min(item["w"], item["h"]) <= 0 or item["x"] + item["w"] > image.width or item["y"] + item["h"] > image.height:
                            raise ValueError("Face hit atlas crop out of bounds")
                        verified.append({"resource": layer["resource"], "crop": [item[k] for k in ("x", "y", "w", "h")],
                            "atlas": atlas.relative_to(REPO).as_posix(), "atlasSha256": digest(atlas),
                            "atlasSize": list(image.size)})
                result["faceHitResources"].append({"table": path.name, "layers": row.get("layers", []),
                    "tableSha256": digest(path), "resourceTableSha256": digest(resource_path), "verified": verified})
    result["summary"] = {"morphFrames": len(result["morphFrames"]),
        "morphMissingRectangles": [r["path"] for r in result["morphFrames"] if r["properties"]["lt"] is None or r["properties"]["rb"] is None],
        "mobTemplates": len(result["mobTemplates"]),
        "patrolFramesChecked": sum(r["patrolFramesChecked"] for r in result["mobTemplates"]),
        "faceHitRows": len(result["faceHitResources"])}
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
