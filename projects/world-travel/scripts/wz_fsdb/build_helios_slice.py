"""Build the reviewed M9 east corridor in a fresh, isolated FSDB."""
import argparse
import hashlib
import io
import json
import shutil
import sys
from pathlib import Path

import convert_cms as cms
import import_adventure_field as field
from audit_helios import EAST, GAME, WZ, require, rows
from import_helios_reactor import export
from canvas_scale import decode_scaled_canvas


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8", newline="\n")


def export_life(root, wz_dir, dest, maps):
    archives = json.loads((wz_dir / "manifest.json").read_text(encoding="utf8"))["archives"]
    for entry in archives:
        if entry["path"] in ("Npc.wz", "String.wz"):
            with (wz_dir / entry["path"]).open("rb") as stream:
                require(hashlib.file_digest(stream, "sha256").hexdigest() == entry["sha256"], entry["path"])
    npcs = cms.open_package(wz_dir, "Npc.wz")
    strings = cms.open_package(wz_dir, "String.wz")
    try:
        images = dict(npcs.root.walk_images())
        names = dict(strings.root.walk_images())["Npc.img"].parse()
        actors = {}
        for mid in EAST:
            life = maps[f"Map/Map2/{mid}.img"].parse().get("life")
            mobs, people = [], []
            for i, (source, row) in enumerate(zip(life.children() if life else [], rows(life))):
                if row["type"] == "m":
                    mobs.append(dict(sourceIndex=i, **row))
                else:
                    require(row["type"] == "n", "unexpected life type")
                    people.append(dict(sourceOrder=i, sourceIndex=source.name, fields=row))
            if mobs:
                require(all(m["id"] == "3210208" for m in mobs), "unreviewed east monster")
                (dest / "[group]mob.Placement" / f"map.{mid}.jsonl").write_text(
                    "".join(json.dumps(m, separators=(",", ":")) + "\n" for m in mobs), encoding="utf8", newline="\n")
            templates = []
            for tid in sorted({p["fields"]["id"] for p in people}):
                npc = images[tid + ".img"].parse()
                link = npc.get("info/link")
                target = str(link.value) if link else tid
                frames = []
                for f in images[target + ".img"].parse().get("stand").children():
                    if not f.name.isdecimal():
                        continue
                    node, status = cms.resolve_uol(f)
                    require(status == "ok" and isinstance(node, cms.WzCanvasProperty), tid)
                    bitmap = decode_scaled_canvas(node, cms.decode_canvas, region=cms.REGION).convert("RGBA")
                    buf = io.BytesIO()
                    bitmap.save(buf, format="PNG")
                    key = f"npc/{tid}/stand/{int(f.name)}"
                    png = dest / "[resource]Npc" / (key + ".png")
                    png.parent.mkdir(parents=True, exist_ok=True)
                    png.write_bytes(buf.getvalue())
                    delay = node.get("delay")
                    frames.append(dict(resource=dict(namespace="resource.Npc", key=key,
                                                      contentVersion="sha256:" + hashlib.sha256(buf.getvalue()).hexdigest()),
                                       width=bitmap.width, height=bitmap.height, origin=node.get("origin").value,
                                       sourceDelay=delay.value if delay else None,
                                       sourcePath=f"Npc.wz:{tid}.img/stand/{f.name}",
                                       resolvedPath=f"{target}.img/stand/{node.name}"))
                def selected(obj, keys):
                    return {k: obj.get(k).value for k in keys if obj and obj.get(k)}
                nameset = selected(names.get(str(int(tid))), ("name", "func"))
                info = selected(npc.get("info"), ("hideName", "MapleTV", "MapleTVmsgX", "MapleTVmsgY",
                                                  "MapleTVadX", "MapleTVadY", "float"))
                templates.append(dict(templateId=tid, name=nameset, info=info, stand=frames))
            actors[str(mid)] = dict(placements=people, templates=templates)
        save(root / "npc.json", actors)
    finally:
        npcs.close()
        strings.close()


def build(out, fields, wz_root=WZ, game=GAME):
    dest = out / "content/[FSDB]adventure"
    shutil.copytree(game / "content/[FSDB]adventure", dest)
    export(wz_root, dest)
    wz = cms.open_package(wz_root, "Map.wz")
    try:
        ids = {str(mid) for mid in EAST}
        export_life(out, wz_root, dest, dict(wz.root.walk_images()))
        if fields is None:
            fields = out / "cms/[FSDB]cms"
            store = cms.Store(fields, roundtrip=False)
            cms.convert_map_package(store, wz, "phase1", ids)
            cms.emit_metadata(store)
            require(not store.errors and not store.collisions, "CMS map conversion failed")
        ids_file = out / "east.txt"
        ids_file.write_text("".join(f"{mid}\n" for mid in EAST), encoding="utf8", newline="\n")
        field.DEST = dest
        sys.argv = ["import_adventure_field", "--source", str(fields), "--maps-file", str(ids_file), "--keep-existing"]
        field.main()
    finally:
        wz.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--converted-maps", type=Path, help="Reuse a local Map.wz conversion during development")
    parser.add_argument("--wz-root", type=Path, default=WZ)
    parser.add_argument("--game-root", type=Path, default=GAME)
    args = parser.parse_args()
    cms.load_dependencies(args.parser_root)
    build(args.out, args.converted_maps, args.wz_root, args.game_root)
