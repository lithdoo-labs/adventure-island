"""Export the fourth ordinary batch, including the closed clocktower gate."""
import argparse
import json
from contextlib import ExitStack, closing
from pathlib import Path

import import_adventure_field as field
from audit_helios import WZ, require, rows
from import_prairie import canvas, cms, export_body, mob

DEEP = json.loads((Path(__file__).resolve().parents[1] / "m10/maps.json").read_bytes())["4"]


def export_clip(node, dest, kind, prefix):
    return [canvas(f, dest, kind, prefix + "/" + f.name) for f in node.children() if f.name.isdecimal()]


def export_deep(dest, archives):
    maps = archives["Map"]
    names = archives["String"]["Mob.img"].parse()
    skills = archives["Skill"]["MobSkill.img"].parse()
    result = dict(attacks={}, skills={}, reactors={})
    ids = set()
    total = 0
    for mid in DEEP:
        source = maps[f"Map/Map2/{mid}.img"].parse()
        placements = [dict(sourceIndex=i, **r) for i, r in enumerate(rows(source.get("life"))) if r["type"] == "m"]
        if placements:
            ids.update(r["id"] for r in placements)
            total += len(placements)
            mob.write_rows(dest / "[group]mob.Placement" / f"map.{mid}.jsonl", placements)
        for index, item in enumerate(rows(source.get("reactor"))):
            rid = item["id"]
            require(mid == "220080000" and rid == str(2208001 + index), rid)
            node = archives["Reactor"][rid + ".img"].parse().get("0/0")
            key = "reactor." + rid + ".0.0"
            row = canvas(node, dest, "Map", key)
            props = row["properties"]
            frame = dict(key=key, origin=props["origin"], width=row["width"], height=row["height"],
                         sha256=mob.digest(dest / "[resource]Map" / (key + ".png")))
            result["reactors"].setdefault(mid, []).append(dict(
                formatVersion=1, templateId=rid, frames=[frame], states=[dict(frame=0, transitions=[])],
                placements=[dict(mapId=mid, index=index, **item)]))
            result.setdefault("gateProperties", {})[rid] = props
    require(total == 619 and len(ids) == 23 and len(result["reactors"]["220080000"]) == 3, "deep counts")
    for tid in sorted(ids):
        root = archives["Mob"][tid + ".img"].parse()
        info = mob.property_value(root.get("info"))
        actions = export_body(root, tid, dest, info, names)
        require("link" not in info, tid)
        attacks = []
        for action in actions:
            if not action.startswith("attack"):
                continue
            properties, clips = {}, {}
            for item in root.get(action + "/info").children():
                if item.name in ("hit", "effect", "areaWarning", "ball"):
                    clips[item.name] = export_clip(item, dest, "Mob", f"mob/{tid}/{action}/{item.name}")
                else:
                    properties[item.name] = mob.property_value(item)
            attacks.append(dict(action=action, properties=properties, clips=clips))
        if attacks:
            result["attacks"][tid] = attacks
        for binding in info.get("skill", {}).values():
            sid = str(binding["skill"])
            level = skills.get(sid + "/level/1")
            props, clips = {}, {}
            for item in level.children():
                if item.name not in ("affected", "effect"):
                    props[item.name] = mob.property_value(item)
                    continue
                meta = {p.name: mob.property_value(p) for p in item.children() if not p.name.isdecimal()}
                frames = export_clip(item, dest, "MobSkill", f"{sid}/1/{item.name}")
                clips[item.name] = dict(frames=frames, **meta)
            result["skills"][sid] = dict(props=props, clips=clips)
    mob.write_json(dest.parents[1] / "deep.json", result)


def export_region(wz, dest, maps):
    pins = {e["path"]: e["sha256"] for e in json.loads((wz / "manifest.json").read_bytes())["archives"]}
    require(mob.digest(wz / "Map.wz") == pins["Map.wz"], "Map.wz")
    with ExitStack() as stack:
        def archive(name):
            file = name + ".wz"
            require(mob.digest(wz / file) == pins[file], file)
            return stack.enter_context(closing(cms.open_package(wz, file)))

        archives = {name: dict(archive(name).root.walk_images()) for name in ("Mob", "String", "Skill", "Reactor")}
        export_deep(dest, dict(archives, Map=maps))


def build(out, wz):
    out.mkdir(parents=True, exist_ok=False)
    dest = out / "content/[FSDB]adventure"
    with closing(cms.open_package(wz, "Map.wz")) as maps:
        export_region(wz, dest, dict(maps.root.walk_images()))
        store = cms.Store(out / "cms", roundtrip=False)
        cms.convert_map_package(store, maps, "phase1", set(DEEP))
        cms.emit_metadata(store)
        require(not store.errors and not store.collisions, "invalid deep fields")
        field.SOURCE = out / "cms"
        field.DEST = dest
        field.import_maps(tuple(DEEP), keep_existing=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--parser-root", type=Path, required=True)
    parser.add_argument("--wz-root", type=Path, default=WZ)
    args = parser.parse_args()
    cms.load_dependencies(args.parser_root.resolve())
    build(args.out.resolve(), args.wz_root)
