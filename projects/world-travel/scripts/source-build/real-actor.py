"""Generate the original five-record Avatar test fixture; never published."""
import argparse, hashlib, json, sys
from pathlib import Path
parser = argparse.ArgumentParser()
for key in ("wz-root", "parser-root", "tools", "out"):
    parser.add_argument("--" + key, type=Path, required=True)
args = parser.parse_args()
repo = Path(__file__).resolve().parents[2]
output = args.out.resolve()
assert output.is_relative_to((repo / ".work").resolve()) and not output.exists()
manifest = json.loads((args.wz_root / "manifest.json").read_text(encoding="utf-8"))
pinned = {row["path"]: row for row in manifest["archives"]}
for name in ("Base.wz", "Character.wz"):
    path = args.wz_root / name
    with path.open("rb") as stream: digest = hashlib.file_digest(stream, "sha256").hexdigest()
    assert path.stat().st_size == pinned[name]["bytes"] and digest == pinned[name]["sha256"], name
sys.dont_write_bytecode = True
sys.path.insert(0, str(args.tools / "scripts/wz_fsdb"))
import convert_cms as cms
cms.load_dependencies(args.parser_root)
store = cms.Store(output, roundtrip=False)
base = cms.open_package(args.wz_root, "Base.wz")
try: cms.convert_base(store, base)
finally: base.close()
expected = {"00002000", "00012000", "00020000", "00030000", "01302000"}
found = set()
character = cms.open_package(args.wz_root, "Character.wz")
try:
    for path, image in character.root.walk_images():
        stem = cms.stem_of(path)
        if stem in expected:
            cms.convert_tree(store, image, "Look", stem, ["Look", stem], source="Character.wz/" + path)
            found.add(stem)
finally: character.close()
cms.emit_metadata(store)
assert found == expected and not store.errors and not store.collisions
print(json.dumps({"records": sorted(found), "purpose": "original Avatar regression only; not publishable"}))
