"""Regenerate the Adventure Island game content from the CMS079 WZ originals.

This is the formal, parameterized source generation for the from-source build.
It reads no committed content: every byte is produced from the WZ archives, the
pinned parser, the staged importers below the source view and Pillow. The
caller admits the result against the reviewed content (scripts/source-build/)
before anything is built from it.

    python scripts/source-build/generate.py content  --wz-root DIR --parser-root DIR --tools DIR --out DIR
    python scripts/source-build/generate.py stages   --wz-root DIR --parser-root DIR --tools DIR --out DIR --formal-fsdb DIR

`content` regenerates the product content tree plus the Free Market source and
background records. `stages` regenerates the two isolated source overlays the
milestone compilers consume: the M8.6 MobSkill overlay (from the formal FSDB)
and the M8.7 raw NPC staging.

`--tools` is the source view root that holds `scripts/wz_fsdb`,
`scripts/test-hub`, `research/scripts` and `design/references`. `--out` must be
a new directory below `<tools>/.work`: the staged importers refuse to write
anywhere else. No path passed here is recorded in any output.

`content --resume` reuses the completed steps of an interrupted run in the same
`--out`; the content tree is restored to the last completed step first. CI
never resumes: it always starts from a new directory.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ADVENTURE = "content/[FSDB]adventure"
IDS_FILE = "scripts/wz_fsdb/village-walk-map-ids.txt"
HUB_MAP = "910000000"
# Every table the product reads. Each is produced by exactly one step below.
TABLES = {
    "avatar": ["[struct]avatar.DrawOrder", "[struct]avatar.LayerSlot", "[struct]avatar.Part",
               "[group]avatar.PartFrame", "[group]avatar.Resource", "[resource]Avatar"],
    "field": ["[struct]map.Back", "[struct]map.Helper", "[struct]map.Map", "[struct]map.Obj",
              "[struct]map.Tileset", "[struct]physics.Default", "[group]map.Back", "[group]map.BackFrame",
              "[group]map.Foothold", "[group]map.HelperFrame", "[group]map.Obj", "[group]map.ObjFrame",
              "[group]map.Portal", "[group]map.Rope", "[group]map.Seat", "[group]map.Tile",
              "[group]map.TileFrame", "[resource]Map"],
    "mob": ["[struct]mob.Mob", "[group]mob.ActionFrame", "[group]mob.Placement", "[resource]Mob"],
    "skill": ["[struct]skill.Morph", "[struct]skill.Skill", "[group]skill.Level", "[group]skill.MorphFrame",
              "[group]skill.VisualFrame", "[group]skill.VisualNode", "[group]effect.Frame",
              "[resource]Effect", "[resource]Skill"],
    "damage": ["[group]effect.DamageGlyph"],
    "ordinary": ["[group]mob.Attack", "[group]mob.AttackVisualFrame"],
    "hub": ["[resource]Npc"],
}
CONTENT_ARCHIVES = ["Map.wz", "Base.wz", "Character.wz", "Mob.wz", "String.wz", "Skill.wz", "Morph.wz",
                    "Effect.wz", "Npc.wz"]
STAGE_ARCHIVES = ["Map.wz", "Mob.wz", "Skill.wz", "Npc.wz", "String.wz", "UI.wz", "Quest.wz"]
TEXT = {".json", ".jsonl", ".meta", ".txt"}
STAGE_RECORDS = ("-import-manifest.json", "npc-source-audit.json", "npc-ui-source-trees.json")
REPAIRED_CONTACT = {f"[group]mob.ActionFrame/mob.{mob}.jsonl" for mob in ("4230123", "4230124", "7130102")}


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def load(name: str):
    """Import a staged tool; `sys.path[0]` is the tools directory for the whole run."""
    return importlib.import_module(name)


def run(python, args, cwd, label):
    result = subprocess.run([python, "-X", "utf8", *map(str, args)], cwd=str(cwd), capture_output=True,
                            text=True, encoding="utf-8")
    if result.returncode != 0:
        raise SystemExit(f"{label} failed:\n{result.stdout[-4000:]}\n{result.stderr[-4000:]}")
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    return lines[-1] if lines else ""


def verify_archives(wz_root: Path, manifest: Path, names):
    record = json.loads(manifest.read_text(encoding="utf-8"))
    pinned = {row["path"]: row for row in record["archives"]}
    for name in names:
        row, path = pinned[name], wz_root / name
        if path.stat().st_size != row["bytes"] or digest(path) != row["sha256"]:
            raise SystemExit(f"{name} differs from the source manifest")


def tree(root: Path):
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()) if root.is_dir() else []


def restore(root: Path, names):
    """Drop everything that is not part of `names`, bottom up."""
    keep = set(names)
    for path in sorted((p for p in root.rglob("*") if p.is_file()), reverse=True):
        if path.relative_to(root).as_posix() not in keep:
            path.unlink()
    for path in sorted((p for p in root.rglob("*") if p.is_dir()), reverse=True):
        if not any(path.iterdir()):
            path.rmdir()


def overlay(stage: Path, dest: Path, replaces=()):
    """Promote a staged overlay; a pre-existing file may differ only when it is an expected repair."""
    added = replaced = 0
    for path in sorted(p for p in stage.rglob("*") if p.is_file()):
        relative = path.relative_to(stage).as_posix()
        if relative.split("/")[0].endswith(STAGE_RECORDS):
            continue
        target = dest / relative
        if target.exists():
            if target.read_bytes() == path.read_bytes():
                continue
            if relative not in replaces:
                raise SystemExit(f"staged {relative} differs from the content built so far")
            replaced += 1
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        added += 1
    return {"added": added, "replaced": replaced}


def normalize_text(root: Path):
    """Store every regenerated text file with LF; reviewed line endings are restored later, by identity."""
    count = 0
    for path in root.rglob("*"):
        if path.is_file() and path.suffix in TEXT:
            data = path.read_bytes()
            if b"\r\n" in data:
                path.write_bytes(data.replace(b"\r\n", b"\n"))
                count += 1
    return count


class Steps:
    """Ordered, resumable steps over one content tree."""

    def __init__(self, out: Path, resume: bool):
        self.out, self.resume = out, resume
        self.resumed = []

    def done(self, name: str) -> bool:
        if self.resume and (self.out / f".done-{name}").is_file():
            self.resumed.append(name)
            return True
        return False

    def mark(self, name: str, names):
        (self.out / f".done-{name}").write_text("\n".join(names) + "\n", encoding="utf-8", newline="\n")

    def previous(self, name: str):
        return (self.out / f".done-{name}").read_text(encoding="utf-8").splitlines()


def convert_cms_slice(cms, wz_root: Path, cms_root: Path, map_ids, avatar):
    """The Map, Base and Character records the product needs, and nothing else."""
    store = cms.Store(cms_root / "[FSDB]cms", roundtrip=False)
    wz = cms.open_package(wz_root, "Map.wz")
    cms.convert_map_package(store, wz, "phase1", set(map_ids))
    wz.close()
    wz = cms.open_package(wz_root, "Base.wz")
    cms.convert_base(store, wz)
    wz.close()
    creation = set(avatar.EQUIPMENT) | set(avatar.CREATION_HEADS) | set(avatar.CREATION_FACES) | set(avatar.CREATION_HAIRS)
    records = set()
    wz = cms.open_package(wz_root, "Character.wz")
    try:
        for path, image in wz.root.walk_images():
            stem = cms.stem_of(path)
            # Every body record, the character-creation set and the equipment set.
            if stem in creation or (path.startswith("0000") and "/" not in path):
                cms.convert_tree(store, image, "Look", stem, ["Look", stem], source=f"Character.wz/{path}")
                records.add(stem)
    finally:
        wz.close()
    cms.emit_metadata(store)
    if store.errors or store.collisions:
        raise SystemExit(f"the CMS slice recorded errors: {store.errors[:4]} {store.collisions[:4]}")
    return {"maps": len(map_ids), "characterRecords": len(records), "stats": dict(store.stats)}


def content(args):
    tools, out, wz_root, parser = args.tools, args.out, args.wz_root, args.parser_root
    verify_archives(wz_root, args.manifest, CONTENT_ARCHIVES)
    out.mkdir(parents=True, exist_ok=True)
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(tools / "scripts/wz_fsdb"))
    sys.stdout.reconfigure(encoding="utf-8")
    cms, avatar, field = load("convert_cms"), load("build_adventure_fsdb"), load("import_adventure_field")
    cms.load_dependencies(parser)
    sys.path.insert(0, str(tools / "scripts/test-hub"))
    hub, back = load("import-source"), load("derive-back")

    ids_file = tools / IDS_FILE
    village = [line for line in ids_file.read_text(encoding="utf-8").splitlines() if line.strip()]
    if len(village) != 122 or len(set(village)) != 122 or HUB_MAP in village:
        raise SystemExit("the reviewed map list must hold 122 distinct village-walk maps")
    map_ids = set(village) | {HUB_MAP}
    dest, source, stage = out / ADVENTURE, out / "cms/[FSDB]cms", out / "stage"
    python, importers = sys.executable, tools / "scripts/wz_fsdb"
    test_hub = out / "test-hub"
    report, steps = {"formatVersion": 1, "dataset": "CMS079", "steps": {}}, Steps(out, args.resume)
    corridor = [m for m in field.MAPS if m in village]
    phases = [("corridor", corridor), ("village-walk", [m for m in village if m not in corridor]), ("free-market", [HUB_MAP])]
    imported = stage / "importer.py"

    def step_cms():
        print(f"converting {len(map_ids)} maps and their closures from Map.wz", flush=True)
        report["steps"]["cms"] = convert_cms_slice(cms, wz_root, out / "cms", map_ids, avatar)

    def step_avatar():
        sys.argv = ["build_adventure_fsdb", "--dest", str(dest), "--scope", "all"]
        avatar.SOURCE = source
        avatar.main()
        report["steps"]["avatar"] = {"records": len(avatar.selected_records("all"))}

    def import_maps(name, maps, keep):
        maps_file = out / f"maps-{name}.txt"
        maps_file.write_text("".join(f"{m}\n" for m in maps), encoding="utf-8", newline="\n")
        sys.argv = ["import_adventure_field", "--source", str(source), "--maps-file", str(maps_file)]
        if keep:
            sys.argv.append("--keep-existing")
        field.main()
        return {"name": name, "maps": len(maps)}

    def step_field():
        # A frame group keeps the order in which maps first used each frame, so
        # the reviewed order is reproduced only by the historical import sequence.
        field.SOURCE, field.DEST = source, dest
        report["steps"]["field"] = [import_maps(name, maps, index > 0) for index, (name, maps) in enumerate(phases[:2])]

    def step_hub_map():
        # The Free Market map was published after the ordinary-attack overlay, which
        # requires the 122-map closure; it only appends rows to three Obj frame groups.
        report["steps"]["hubMap"] = import_maps(*phases[2], True)

    def importer(name, extra, output, label):
        shutil.rmtree(output, ignore_errors=True)
        report["steps"][name] = json.loads(run(python, [importers / extra[0], *extra[1:], "--out", output], tools, label))
        return output

    def step_mob():
        stage_mob = importer("mob", ["import_mob_content.py", "--maps", ids_file, "--life", source / "[group]Life",
            "--map-wz", wz_root / "Map.wz", "--mob-wz", wz_root / "Mob.wz", "--string-wz", wz_root / "String.wz",
            "--wzpy-root", parser], stage / "mob", "mob import")
        report["steps"]["mob"]["promotion"] = overlay(stage_mob, dest)

    def step_contact():
        stage_contact = importer("contact", ["import_m83_contact_content.py", "--wz-root", wz_root,
            "--wzpy-root", parser, "--fsdb", dest], stage / "contact", "M8.3 contact import")
        report["steps"]["contact"]["promotion"] = overlay(stage_contact, dest, REPAIRED_CONTACT)

    def step_skill():
        stage_skill = importer("skill", ["import_skill_content.py", "--skill-wz", wz_root / "Skill.wz",
            "--morph-wz", wz_root / "Morph.wz", "--string-wz", wz_root / "String.wz", "--effect-wz", wz_root / "Effect.wz",
            "--wzpy-root", parser], stage / "skill", "M8.1 skill import")
        report["steps"]["skill"]["promotion"] = overlay(stage_skill, dest)

    def step_outgoing():
        stage_outgoing = importer("outgoing", ["import_m84_outgoing_glyphs.py", "--effect-wz", wz_root / "Effect.wz",
            "--wzpy-root", parser, "--audit", tools / "design/references/M8.3-DAMAGE-CONTENT-AUDIT.json"],
            stage / "outgoing", "M8.4 outgoing import")
        report["steps"]["outgoing"]["promotion"] = overlay(stage_outgoing, dest)

    def step_ordinary():
        stage_ordinary = importer("ordinary", ["import_mob_content.py", "--ordinary-only", "--mob-wz", wz_root / "Mob.wz",
            "--source-fsdb", dest, "--wzpy-root", parser], stage / "ordinary", "ordinary attack import")
        report["steps"]["ordinary"]["promotion"] = overlay(stage_ordinary, dest)

    def step_hub():
        report["steps"]["hub"] = hub.read_source(wz_root, parser, dest / "[resource]Npc", test_hub / "free-market-source.json")
        report["steps"]["hub"]["back"] = back.derive_back(dest, test_hub / "back-layout.json")

    # Historical publication order: the M8.3 contact importer records the identity of
    # the Morph frames, so the M8.1 skill slice is published before it, and the
    # ordinary-attack overlay requires the 122-map closure that precedes the hub.
    ordered = [("cms", step_cms), ("avatar", step_avatar), ("field", step_field), ("mob", step_mob),
               ("skill", step_skill), ("contact", step_contact), ("outgoing", step_outgoing),
               ("ordinary", step_ordinary), ("hub-map", step_hub_map), ("hub", step_hub)]
    previous = None
    for name, step in ordered:
        if steps.done(name):
            previous = name
            continue
        if dest.exists():
            # Remove the partial output of the step that was interrupted.
            restore(dest, [] if previous is None else steps.previous(previous))
        step()
        steps.mark(name, tree(dest))
        previous = name
    report["resumed"] = steps.resumed

    expected = {table for tables in TABLES.values() for table in tables}
    actual = {p.name for p in dest.iterdir()}
    if actual != expected:
        raise SystemExit(f"regenerated tables differ from the product scope: {sorted(actual ^ expected)}")
    stray = [p.relative_to(dest).as_posix() for p in dest.rglob("*")
             if (p.is_dir() and not any(p.iterdir())) or (p.is_file() and p.relative_to(dest).parts[0] not in expected)]
    if stray:
        raise SystemExit(f"unexpected empty or stray entries: {stray[:8]}")
    report["normalizedTextFiles"] = normalize_text(out)
    files = tree(dest)
    report["contentFiles"] = len(files)
    report["contentIdentity"] = hashlib.sha256("".join(
        f"{digest(dest / name)}  {name}\n" for name in files).encode("utf-8")).hexdigest()
    report["testHubFiles"] = tree(test_hub)
    (out / "generation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                                         encoding="utf-8", newline="\n")
    print(json.dumps({"content": report["contentFiles"], "normalizedTextFiles": report["normalizedTextFiles"],
                      "resumed": steps.resumed}))


def stages(args):
    tools, out, wz_root, parser = args.tools, args.out, args.wz_root, args.parser_root
    verify_archives(wz_root, args.manifest, STAGE_ARCHIVES)
    if args.formal_fsdb is None:
        raise SystemExit("stages requires --formal-fsdb (the reviewed 6,310-file formal FSDB)")
    out.mkdir(parents=True)
    python, importers = sys.executable, tools / "scripts/wz_fsdb"
    skill, npc = out / "skill/[FSDB]adventure", out / "npc/[FSDB]adventure"
    report = {"formatVersion": 1}
    report["skill"] = json.loads(run(python, [importers / "import_mob_skill_content.py", "--mob-wz", wz_root / "Mob.wz",
        "--skill-wz", wz_root / "Skill.wz", "--wzpy-root", parser, "--source-fsdb", args.formal_fsdb,
        "--out", skill], tools, "M8.6 MobSkill import"))
    report["npc"] = json.loads(run(python, [importers / "import_npc_content.py", "--source-root", wz_root,
        "--wzpy-root", parser, "--out", npc], tools, "M8.7 NPC import"))
    report["skillFiles"], report["npcFiles"] = len(tree(skill)), len(tree(npc))
    (out / "generation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                                         encoding="utf-8", newline="\n")
    print(json.dumps({"skillFiles": report["skillFiles"], "npcFiles": report["npcFiles"]}))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("phase", choices=("content", "stages"))
    parser.add_argument("--wz-root", type=Path, required=True)
    parser.add_argument("--parser-root", type=Path, required=True, help="directory that contains the wzpy package")
    parser.add_argument("--tools", type=Path, required=True, help="source view root with the staged importers")
    parser.add_argument("--out", type=Path, required=True, help="new directory below <tools>/.work")
    parser.add_argument("--manifest", type=Path, default=HERE.parents[1] / "source-assets/cms079/manifest.json")
    parser.add_argument("--formal-fsdb", type=Path)
    parser.add_argument("--resume", action="store_true", help="content only: reuse the completed steps of an interrupted run")
    args = parser.parse_args()
    for name in ("wz_root", "parser_root", "tools", "out", "manifest", "formal_fsdb"):
        value = getattr(args, name)
        if value is not None:
            setattr(args, name, value.resolve())
    work = (args.tools / ".work").resolve()
    if work not in args.out.parents:
        parser.error("--out must be a directory below <tools>/.work")
    if args.out.exists() and not (args.resume and args.phase == "content" and (args.out / "cms").is_dir()):
        parser.error("--out must be a new directory (or an interrupted content run with --resume)")
    if args.phase == "content":
        content(args)
    else:
        stages(args)


if __name__ == "__main__":
    main()
