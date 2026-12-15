"""Reviewed M10.3 life, self-buff and non-interactive factory machinery."""
from contextlib import ExitStack, closing
import json

from audit_helios import require, rows
from import_prairie import canvas, cms, export_body, mob


def export_factory(directory, dest, ids, names, maps, extra):
    knight = "3230305"
    require(ids == {"3000005", "3110101", "3210203", "3210204", knight, "4230111", "4230112"}, "factory mobs")
    data = dict(reactors={})
    manifest = json.loads((directory / "manifest.json").read_bytes())["archives"]
    with ExitStack() as stack:
        def images(name):
            filename = name + ".wz"
            entry, = [e for e in manifest if e["path"] == filename]
            require(mob.digest(directory / filename) == entry["sha256"], filename)
            return dict(stack.enter_context(closing(cms.open_package(directory, filename))).root.walk_images())

        mobs = images("Mob")
        for tid in sorted(ids):
            root = mobs[tid + ".img"].parse()
            info = mob.property_value(root.get("info"))
            expected = {"0": dict(skill=100, action=1, level=1, effectAfter=0)} if tid == knight else None
            require("link" not in info and info.get("skill") == expected, tid)
            actions = export_body(root, tid, dest, info, names)
            require([a for a in actions if a.startswith(("attack", "skill"))] ==
                    (["skill1"] if expected else []), "unreviewed action " + tid)

        skill = images("Skill")["MobSkill.img"].parse().get("100/level/1")
        data["buff"] = {c.name: mob.property_value(c) for c in skill.children() if c.name not in ("effect", "mob")}
        for kind in ("effect", "mob"):
            clip = skill.get(kind)
            data[kind] = [canvas(f, dest, "MobSkill", "100/1/" + kind + "/" + f.name)
                          for f in clip.children() if f.name.isdecimal()]
            data[kind + "Meta"] = {c.name: mob.property_value(c) for c in clip.children() if not c.name.isdecimal()}

        reactors = images("Reactor")
        art = "2202002"
        require(reactors["2200001.img"].parse().get("info/link").value == art, "linked factory reactor")
        key = "reactor." + art + ".0.0"
        row = canvas(reactors[art + ".img"].parse().get("0/0"), dest, "Map", key)
        frame = dict(key=key, origin=row["properties"]["origin"], width=row["width"], height=row["height"],
                     sha256=mob.digest(dest / "[resource]Map" / (key + ".png")))
        for mid in extra:
            items = rows(maps[f"Map/Map2/{mid}.img"].parse().get("reactor"))
            for index, item in enumerate(items):
                tid = item["id"]
                require(tid in ("2200001", art), tid)
                data["reactors"].setdefault(str(mid), []).append(dict(
                    formatVersion=1, templateId=tid, frames=[frame], states=[dict(frame=0, transitions=[])],
                    placements=[dict(mapId=str(mid), index=index, **item)]))
    mob.write_json(dest.parents[1] / "factory.json", data)
