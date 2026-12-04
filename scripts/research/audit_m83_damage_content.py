"""Read pinned CMS079 number glyphs/PDD tables and fingerprint combat references.

Writes JSON to stdout only; does not publish assets or execute client binaries.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")
PINS = {
    "Effect": "46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82",
    "Base": "8040f3ab36d2fb02b31ae04d794f36699c0f6c58e5cd7b87cd81d361da0aad7d",
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wz-root", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--reference-root", type=Path, required=True)
    args = parser.parse_args()
    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def resolve(node):
        seen = set()
        while isinstance(node, WzUolProperty):
            if id(node) in seen or node.parent is None:
                raise ValueError("Invalid UOL")
            seen.add(id(node))
            node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError("Missing source node")
        return node

    result = {"scope": "Source assets and reference fingerprints, not runtime parity",
              "auditScriptSha256": digest(Path(__file__)), "sources": {},
              "glyphs": [], "standardPdd": [], "referenceFiles": {}}
    result["readerPythonSources"] = {
        p.relative_to(args.wzpy_root).as_posix(): digest(p)
        for p in sorted((args.wzpy_root / "wzpy").rglob("*.py"))}
    for name, expected in PINS.items():
        path = args.wz_root / (name + ".wz")
        if digest(path) != expected:
            raise ValueError(name + " source hash mismatch")
        wz = WzFile.open(str(path), region="EMS")
        try:
            if wz.version != 79:
                raise ValueError("Unexpected WZ version")
            result["sources"][name] = {"sha256": expected, "version": 79, "region": "EMS"}
            target = "BasicEff.img" if name == "Effect" else "StandardPDD.img"
            root = next(v for k, v in wz.root.walk_images() if k == target).parse()
            if name == "Effect":
                for family in ("NoViolet", "NoBlue", "NoRed", "NoCri"):
                    for variant in (0, 1):
                        bank = root.child(f"{family}{variant}")
                        if bank is None:
                            raise ValueError("Missing glyph bank")
                        keys = {child.name for child in bank.children()}
                        if not {str(d) for d in range(10)} <= keys:
                            raise ValueError("Missing digit")
                        for child in bank.children():
                            frame = resolve(child)
                            props = {}
                            for key in ("origin", "delay"):
                                prop = frame.child(key)
                                props[key] = None if prop is None else prop.value
                            with decode_canvas(frame, region="EMS") as decoded:
                                with decoded.convert("RGBA") as rgba:
                                    result["glyphs"].append({"path": f"BasicEff.img/{family}{variant}/{child.name}",
                                        "size": list(rgba.size), **props,
                                        "alphaExtrema": list(rgba.getchannel("A").getextrema()),
                                        "rgbaSha256": hashlib.sha256(rgba.tobytes()).hexdigest()})
                required = {f"BasicEff.img/NoViolet{v}/{d}" for v in (0, 1) for d in range(10)}
                required.add("BasicEff.img/NoViolet0/Miss")
                if not required <= {r["path"] for r in result["glyphs"]}:
                    raise ValueError("Incoming glyph closure is incomplete")
            else:
                if {c.name for c in root.children()} != {str(i) for i in range(6)}:
                    raise ValueError("Unexpected StandardPDD family set")
                for family in range(6):
                    authored = {int(c.name): c.value for c in root.child(str(family)).children()}
                    if any(not isinstance(v, int) or not 0 <= k <= 200 for k, v in authored.items()):
                        raise ValueError("Invalid StandardPDD entry")
                    last, expanded = 0, []
                    for level in range(201):
                        if authored.get(level, 0) > 0:
                            last = authored[level]
                        expanded.append(last)
                    result["standardPdd"].append({"jobFamily": family, "authored": authored,
                                                 "positiveForwardFill": expanded})
        finally:
            wz.close()
    gms = args.reference_root / "maplestory-v62-decomp"
    functions = ["007ad352", "0066f4b5", "0066f95e", "0066fbb2", "0066fcdc", "006700b5",
                 "0078c08d", "0043f545", "00429685", "0042a3fc"]
    progress = (gms / "PROGRESS.csv").read_text(encoding="utf-8").splitlines()
    result["gmsFunctionStatus"] = [line for line in progress if any(
        line.startswith("GMSv62," + address + ",") for address in functions)]
    paths = [gms / "PROGRESS.csv"]
    paths += [gms / f"src/c/gmsv62/FUN_{address}.c" for address in functions]
    paths += [gms / f"src/lifted/msmain/chunk_{chunk}.c" for chunk in ("0010a", "0019b", "001eb")]
    openms = args.reference_root / "openms"
    paths += [openms / p for p in ("client/src/combat/combat-presentation.js", "content/src/appearance.js",
              "client/tools/extract.js", "docs/offline-combat.md",
              "docs/combat-formulas.md", "docs/character-gameplay-corrections.md", "docs/native-lag-handling.md")]
    for path in paths:
        result["referenceFiles"][path.relative_to(args.reference_root).as_posix()] = digest(path)
    result["summary"] = {"decodedGlyphCanvases": len(result["glyphs"]),
                         "incomingRequiredCanvases": 21,
                         "standardPddFamilies": 6, "expandedPddEntries": 1206,
                         "sourceAuthoredPddEntries": sum(len(r["authored"]) for r in result["standardPdd"])}
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
