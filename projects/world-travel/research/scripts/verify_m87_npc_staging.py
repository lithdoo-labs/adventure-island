"""Read back two M87 raw exports and record byte/pixel/protected-input checks.

Uses Pillow for independent PNG readback, not the importer's in-memory images.
Does not promote content, run a build, or change historical design evidence.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys

REPO = Path(__file__).resolve().parents[2]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def files(root):
    result = {}
    for p in sorted(root.rglob("*")):
        require(not p.is_symlink() and not p.is_junction(), f"indirection: {p}")
        if p.is_file():
            result[p.relative_to(root).as_posix()] = digest(p)
    return result


def tree_identity(content):
    return {"files": len(content), "sha256": hashlib.sha256(
        json.dumps(content, sort_keys=True, separators=(",", ":")).encode()).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--first", type=Path, required=True)
    parser.add_argument("--second", type=Path, required=True)
    parser.add_argument("--first-source-root", type=Path, required=True)
    parser.add_argument("--second-source-root", type=Path, required=True)
    parser.add_argument("--preflight", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    from PIL import Image, __version__ as pillow_version

    first, second = args.first.resolve(), args.second.resolve()
    work = (REPO / ".work").resolve()
    require(first != second and all(p.is_relative_to(work) and p.name == "[FSDB]adventure"
                                    for p in (first, second)), "expected two distinct isolated stages")
    first_files, second_files = files(first), files(second)
    require(first_files == second_files, "exports differ by path or bytes")
    manifest = json.loads((first / "npc-import-manifest.json").read_text(encoding="utf-8"))
    require(manifest["publishable"] is False and manifest["promotionPerformed"] is False
            and manifest["runtimeIntegrated"] is False, "not source-only staging")
    require({p: sha for p, sha in first_files.items() if p != "npc-import-manifest.json"}
            == manifest["filesSha256"], "manifest byte closure mismatch")
    audit_path = REPO / "design/references/M8.7-NPC-CONTENT-AUDIT.json"
    require(digest(audit_path) == manifest["sourceAuditSha256"], "reviewed audit changed")
    audit = json.loads(audit_path.read_text(encoding="utf-8"))
    require(digest(first / "npc-source-audit.json") == digest(audit_path), "fresh audit mismatch")
    frames = [f for t in audit["templates"].values() for a in t["actions"].values() for f in a["frameReferences"]]
    frames += [f for t in audit["templates"].values() for f in t["auxiliaryFrameReferences"]]
    frames += [f for m in audit["markers"].values() for f in m["frames"]]
    frames += [f for branch in audit["mapleTV"]["branches"].values() for f in branch]
    source_canvases = {(f["sourcePath"].split(".wz:")[0], f["resolvedPath"]): f for f in frames}
    require(len(source_canvases) == 1587, "source closure changed")
    rgba_bytes = png_bytes = 0
    observed = set()
    for identity, metadata in manifest["resources"].items():
        archive, source_path = metadata["sourcePath"].split(".wz:", 1)
        source = source_canvases[(archive, source_path)]
        namespace = "resource.Npc" if archive == "Npc" else "resource.NpcUi"
        key = ("npc/" if archive == "Npc" else "npcUi/") + source_path.replace(".img/", "/", 1)
        require(identity == namespace + ":" + key and metadata["namespace"] == namespace
                and metadata["key"] == key, "resource source identity mismatch")
        require(identity not in observed, "duplicate resource")
        observed.add(identity)
        table = "[resource]Npc" if archive == "Npc" else "[resource]NpcUi"
        path = first / table / (key + ".png")
        require(digest(path) == metadata["contentVersion"], "PNG contentVersion mismatch")
        require(path.stat().st_size == metadata["bytes"], "PNG byte size mismatch")
        with Image.open(path) as image:
            require(image.format == "PNG" and image.mode == "RGBA", "unexpected image encoding")
            require(image.size == (source["width"], source["height"]), "PNG dimensions mismatch")
            rgba = image.tobytes()
            require(hashlib.sha256(rgba).hexdigest() == source["pixels"]["rgbaSha256"]
                    == metadata["rgbaSha256"], "PNG source pixels mismatch")
            require(len(rgba) == source["pixels"]["rgbaBytes"] == metadata["rgbaBytes"], "RGBA size mismatch")
            rgba_bytes += len(rgba)
        png_bytes += path.stat().st_size
    require(len(observed) == len(source_canvases), "incomplete source resources")
    preflight = json.loads(args.preflight.read_text(encoding="utf-8"))
    official = tree_identity(files(REPO / "content/[FSDB]adventure"))
    require(official == preflight["officialContent"], "formal FSDB changed")
    protected = {p: digest(REPO / p) for p in preflight["protected"]}
    require(protected == preflight["protected"], "protected historical source/design/M86 package changed")
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True).strip()
    submodule = subprocess.check_output(["git", "-C", "../../frameworks/loom-realm", "rev-parse", "HEAD"], cwd=REPO, text=True).strip()
    require(head == preflight["head"] and submodule == preflight["submoduleHead"], "checkout identity changed")
    require(not subprocess.check_output(["git", "-C", "../../frameworks/loom-realm", "status", "--porcelain"], cwd=REPO, text=True),
            "LoomRealm working tree changed")
    source_roots = []
    require(args.first_source_root.resolve() != args.second_source_root.resolve(), "expected independent source directories")
    for source_root in (args.first_source_root, args.second_source_root):
        for source in audit["sources"].values():
            require(digest(source_root / source["file"]) == source["sha256"], "WZ changed after import")
        source_roots.append(str(source_root))
    checks = {"twoIndependentExportsByteIdentical": True, "manifestClosure": True,
              "allSourcePngRgbaReadback": True, "freshAuditMatchesReviewedSource": True,
              "officialFsdbUnchanged": True, "historicalEvidenceAndM86PackagesUnchanged": True,
              "originalWzInputsUnchanged": True, "loomRealmCleanAndUnchanged": True}
    tools = ["scripts/wz_fsdb/import_npc_content.py", "research/scripts/verify_m87_npc_staging.py",
             "test/test_npc_content_import.py", "test/npc-staging-fsdb.test.mjs"]
    tests = []
    commands = [[sys.executable, "-X", "utf8", "-m", "unittest", "discover", "-s", "test",
                 "-p", "test_npc_content_import.py", "-v"],
                ["node", "--test", "--test-reporter=tap", "test/npc-staging-fsdb.test.mjs"]]
    for command in commands:
        completed = subprocess.run(command, cwd=REPO, capture_output=True, text=True, encoding="utf-8",
                                   env={**os.environ, "M87_NPC_STAGE": str(second)})
        log = completed.stdout + completed.stderr
        require(completed.returncode == 0, f"targeted test failed: {log}")
        require(("Ran 4 tests" in log and "\nOK\n" in log) if command[0] == sys.executable
                else ("# pass 1" in log and "# skipped 0" in log), "unexpected/skipped test result")
        tests.append({"command": command, "exitCode": completed.returncode, "output": log})
    checks["targetedPythonBoundariesAndRealFsdbReadback"] = True
    result = {"schemaVersion": 1, "date": "2026-12-10", "milestone": "M87-DR-01",
              "status": "CLOSED",
              "publishable": False, "runtimeIntegrated": False, "promotionPerformed": False,
              "scope": "raw source staging only; source import is not runtime adoption",
              "stages": [p.relative_to(REPO).as_posix() for p in (first, second)],
              "sourceRoots": source_roots, "sourceAuditSha256": digest(audit_path),
              "sources": audit["sources"], "parserSources": audit["parserSources"],
              "environment": {"python": platform.python_version(), "pillow": pillow_version,
                              "pngEncoding": {"format": "PNG", "mode": "RGBA", "optimize": False, "compress_level": 9}},
              "toolHashes": {p: digest(REPO / p) for p in tools}, "counts": manifest["counts"],
              "treeIdentity": tree_identity(first_files), "totalPhysicalBytes": sum((first / p).stat().st_size for p in first_files),
              "png": {"files": len(observed), "bytes": png_bytes, "rgbaBytes": rgba_bytes},
              "officialContentBeforeAndAfter": official, "protectedBeforeAndAfter": protected,
              "head": head, "submoduleHead": submodule, "checks": checks, "tests": tests,
              "remainingDrs": {f"M87-DR-{i:02}": "OPEN" for i in range(2, 9)}}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"treeIdentity": result["treeIdentity"], "png": result["png"], "checks": checks}))


if __name__ == "__main__":
    main()
