"""Offline BB4.0 measurements. No runtime imports, installation changes or exported artwork."""
import argparse
import json
import sys
from contextlib import ExitStack
from io import BytesIO
from pathlib import Path

HERE = Path(__file__).resolve().parent
BB = HERE.parents[2]
sys.path.insert(0, str(BB / "scripts"))
from extract_skills import cms, fixed_source, digest
from canvas_scale import decode_scaled_canvas


def numeric(d):
    return [v for k, v in d.items() if k.isdecimal()]


def measure(encode):
    cms.load_dependencies(BB.parent / "world-travel/.work/source-build/parser")
    hashes, pixels = {}, {}
    with ExitStack() as stack:
        def archive(name):
            return fixed_source(stack, name, hashes)

        mobs = archive("Mob")
        strings = archive("String")
        names = strings["Mob.img"].parse()
        skills = archive("Skill")["MobSkill.img"].parse()
        sounds = archive("Sound")
        audio = sounds["Mob.img"].parse()
        codec = cms.Codec(None, ["Sound"])

        def sound(p):
            node, status = cms.resolve_uol(p)
            assert status == "ok"
            data = codec.sound_bytes(node)
            return dict(bytes=len(data), sha256=digest(data), format=codec.sound_ext(data),
                        **({"uol": p.value} if cms.is_uol(p) else {}))

        def tree(p):
            node, status = cms.resolve_uol(p)
            assert status == "ok", (p.name, status)
            d = {c.name: tree(c) for c in node.children()}
            if isinstance(node, cms.WzCanvasProperty):
                # Keep the source node alive when indexing aliases by identity.
                if node not in pixels:
                    with decode_scaled_canvas(node, cms.decode_canvas, region=cms.REGION) as img:
                        pixels[node] = dict(w=img.width, h=img.height,
                                            rgba=digest(img.convert("RGBA").tobytes()))
                        if encode:
                            buf = BytesIO()
                            img.save(buf, format="PNG")
                            pixels[node]["png"] = len(buf.getvalue())
                d["canvas"] = pixels[node]
            if not d:
                return node.value
            if cms.is_uol(p):
                d["uol"] = p.value
            return d

        result, levels, summons = {}, {}, {}
        used, pending = set(), set()

        def monster(sid):
            root = mobs[sid + ".img"].parse()
            obj = tree(root)
            for ref in numeric(obj["info"].get("skill", {})):
                used.add((ref["skill"], ref["level"]))
            for action in obj.values():
                spec = action.get("info", {})
                if "disease" in spec:
                    used.add((spec["disease"], spec["level"]))
            bank = audio.get(sid)
            print(sid, len(pixels), flush=True)
            return dict(name=names.get(sid).get("name").value, mob=obj,
                        sounds={c.name: sound(c) for c in bank.children()} if bank else {})

        for mid in range(8800000, 8800011):
            result[str(mid)] = monster(str(mid))
        while used or pending:
            if pending:
                sid = min(pending)
                pending.remove(sid)
                if sid not in summons and sid not in result:
                    summons[sid] = monster(sid)
                    pending.update(map(str, numeric(summons[sid]["mob"]["info"].get("revive", {}))))
                continue
            skill, level = min(used)
            used.remove((skill, level))
            if f"{skill}/{level}" in levels:
                continue
            row = tree(skills.get(str(skill)).get("level").get(str(level)))
            levels[f"{skill}/{level}"] = row
            if skill == 200:
                pending.update(map(str, numeric(row)))
        map_node = archive("Map")["Map/Map2/280030000.img"].parse()
        scene = {k: tree(map_node.get(k)) for k in ("info", "life", "reactor", "portal", "foothold", "ladderRope") if map_node.get(k)}
        scene["altar"] = tree(archive("Reactor")["2111001.img"].parse())
        scene["item"] = tree(strings["Etc.img"].parse().get("Etc").get("4001017"))
        bgm = sounds["Bgm06.img"].parse()
        scene["music"] = {k: sound(bgm.get(k)) for k in ("WelcomeToTheHell", "FinalFight") if bgm.get(k)}
        result["field"] = scene
        result["skills"] = dict(levels=levels, summons=summons)
        result["archives"] = hashes
        return result


def canonical(data):
    if isinstance(data, dict):
        return {k: canonical(v) for k, v in data.items() if not (k == "png" and "rgba" in data)}
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="replace research evidence only")
    args = parser.parse_args()
    for stem, data in measure(args.write).items():
        path = HERE / (stem + ".json")
        if args.write:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8", newline="\n")
        else:
            assert canonical(json.loads(path.read_text(encoding="utf8"))) == canonical(json.loads(json.dumps(data))), stem
    print("BB4.0 evidence OK")
