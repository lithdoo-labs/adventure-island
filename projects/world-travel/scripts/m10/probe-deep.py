"""Read the three highest-risk templates and Type 3 footholds directly from CMS079."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "wz_fsdb"))
import convert_cms as cms
from audit_helios import rows, require, WZ
from canvas_scale import decode_scaled_canvas


def measure(nodes):
    pixels = {}
    total = count = 0

    def visit(node):
        nonlocal total, count
        resolved, status = cms.resolve_uol(node)
        require(status == "ok", node.name)
        if isinstance(resolved, cms.WzCanvasProperty):
            with decode_scaled_canvas(resolved, cms.decode_canvas, region=cms.REGION).convert("RGBA") as image:
                data = image.tobytes()
                pixels[image.size, hashlib.sha256(data).digest()] = len(data)
                total += len(data)
                count += 1
        elif isinstance(resolved, cms.WzSubProperty):
            for child in resolved.children():
                visit(child)

    for node in nodes:
        visit(node)
    return dict(references=count, pathBytes=total, distinct=len(pixels), pixelBytes=sum(pixels.values()))


def probe(directory):
    manifest = json.loads((directory / "manifest.json").read_bytes())["archives"]

    def archive(file):
        with (directory / file).open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        require(digest == next(e["sha256"] for e in manifest if e["path"] == file), file)
        return cms.open_package(directory, file)

    result = {}
    maps = archive("Map.wz")
    mobs = archive("Mob.wz")
    skills = archive("Skill.wz")
    try:
        fields = dict(maps.root.walk_images())
        templates = dict(mobs.root.walk_images())
        skill = dict(skills.root.walk_images())["MobSkill.img"].parse()
        for mid, tid, effects in [("220070301", "8143000", []), ("220070400", "8170000", [125, 124, 120, 121]),
                                  ("220060400", "8160000", [123])]:
            mob = templates[tid + ".img"].parse()
            actions = [v for v in mob.children() if v.name != "info"]
            visuals = [skill.get(f"{eid}/level/1") for eid in effects]
            field = fields[f"Map/Map2/{mid}.img"].parse()
            spawns = [r for r in rows(field.get("life")) if r["type"] == "m"]
            require({r["id"] for r in spawns} == {tid}, mid)
            entry = result[mid] = dict(template=tid, actions=measure(actions),
                                       withSkillVisuals=measure(actions + visuals))
            info = mob.get("attack1/info")
            if info.get("type").value != 3:
                continue
            segments = []
            for layer in field.get("foothold").children():
                for platform in layer.children():
                    for line in platform.children():
                        segments.append(dict(id=int(line.name), layer=int(layer.name), platform=int(platform.name),
                                             **{k: line.get(k).value for k in ("x1", "x2", "y1", "y2")}))
            entry.update(segments=segments, spawns=spawns,
                         grid={p.name: p.value for p in info.get("range").children()},
                         hitMs=info.get("attackAfter").value,
                         warningMs=sum(cms.resolve_uol(n)[0].get("delay").value
                                       for n in info.get("areaWarning").children() if n.name.isdecimal()))
    finally:
        maps.close()
        mobs.close()
        skills.close()
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", type=Path, required=True)
    parser.add_argument("--wz-root", type=Path, default=WZ)
    args = parser.parse_args()
    cms.load_dependencies(args.parser_root)
    print(json.dumps(probe(args.wz_root)))
