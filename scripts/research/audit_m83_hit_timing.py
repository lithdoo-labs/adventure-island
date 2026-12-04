"""Read-only reference branch tracing, source metadata and proposed 20ms timing audit.

No original executable is loaded or run. The small walker interprets only textual
integer comparisons/jumps in the documented skill-cleanup decision block.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from collections import Counter

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(__file__).resolve().parents[2]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def timing(quantum, kind, count):
    remaining = 0
    phase = 0
    fraction = 0
    accepted = []
    trace = []
    for tick in range(count):
        before = remaining
        hit = remaining == 0
        if hit:
            accepted.append(tick * quantum)
            remaining = 1500
        remaining = max(0, remaining - quantum)
        if kind == "damage" and remaining > 0:
            fraction += quantum
            phase = (phase + fraction // 30) % 4
            fraction %= 30
        tint = "#808080" if kind == "damage" and remaining > 0 and phase < 2 else "#ffffff"
        if tick < 7 or tick in (48, 49, 50, 73, 74, 75, 76):
            trace.append(dict(tick=tick, contactAtMs=tick * quantum, before=before,
                              accepted=hit, publishedAtMs=(tick + 1) * quantum,
                              remaining=remaining, phase=phase, phaseRemainderMs=fraction, tint=tint))
    return dict(quantumMs=quantum, kind=kind, acceptedAtMs=accepted, samples=trace)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference-root", type=Path, required=True)
    parser.add_argument("--wz-root", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    args = parser.parse_args()
    native = args.reference_root / "maplestory-v62-decomp"
    openms = args.reference_root / "openms"
    pins = {"maplestory-v62-decomp": "e7e4ca75337fbb9581127614f7de8b6bfa83e4be",
            "openms": "07994de02756356e3e025e3aca9e79433898d2c8"}
    for name, pin in pins.items():
        assert subprocess.check_output(["git", "-C", str(args.reference_root / name), "rev-parse", "HEAD"], text=True).strip() == pin
        assert not subprocess.check_output(["git", "-C", str(args.reference_root / name), "status", "--porcelain"], text=True).strip()
    source = (native / "src/lifted/msmain/chunk_001eb.c").read_text(encoding="utf-8")
    instructions = {}
    for address, assembly in re.findall(r"/\* ([0-9a-f]{8}) (.*?) \*/", source):
        pc = int(address, 16)
        if 0x7ae10a <= pc < 0x7ae1fb:
            instructions[pc] = assembly
    ordered = sorted(instructions)
    following = dict(zip(ordered, ordered[1:] + [0x7ae1fb]))

    def classify(skill):
        regs = {"eax": skill}
        comparison = 0
        pc = 0x7ae10a
        route = []
        def value(token):
            return regs[token] if token in regs else int(token, 0)
        for _ in range(100):
            route.append(f"{pc:08x}")
            if pc in (0x7ae236, 0x7ae1fb):
                return dict(skillId=skill, reachesCleanup=pc == 0x7ae1fb, route=route)
            instruction = instructions[pc]
            op, operands = instruction.split(" ", 1)
            jump = False
            if op == "mov":
                register, operand = operands.split(", ")
                regs[register] = value(operand)
            elif op == "cmp":
                left, right = operands.split(", ")
                comparison = value(left) - value(right)
            elif op in ("je", "jne", "jg", "jmp"):
                jump = {"je": comparison == 0, "jne": comparison != 0,
                        "jg": comparison > 0, "jmp": True}[op]
            else:
                raise ValueError(instruction)
            pc = int(operands, 0) if jump else following[pc]
        raise AssertionError("Unbounded branch walk")

    constants = {int(x, 16) for x in re.findall(r"(?:cmp|mov) (?:eax|ecx|edx), (0x[0-9a-f]+)", "\n".join(instructions.values()))}
    branches = [classify(skill) for skill in sorted(constants | {0, 5121003, 5121004, 5121005})]
    assert all(not row["reachesCleanup"] for row in branches if row["skillId"] in (0, 5121003, 5121004, 5121005))
    assert {row["skillId"] for row in branches if row["reachesCleanup"]} == {3121004, 5221004}

    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzFile, WzUolProperty
    mob_path = args.wz_root / "Mob.wz"
    assert digest(mob_path) == "6d5503fb78ec5a94f9f714d8712ab36b47257ac0b9ad8640e016e10fe67826ec"
    wz = WzFile.open(str(mob_path), region="EMS")
    assert wz.version == 79
    keys, nested, count = Counter(), [], 0
    fsdb = ROOT / "content/[FSDB]adventure"
    try:
        images = {str(int(p.rsplit("/", 1)[-1][:-4])): image for p, image in wz.root.walk_images()
                  if p.rsplit("/", 1)[-1][:-4].isdigit()}
        for path in sorted((fsdb / "[struct]mob.Mob").glob("*.json")):
            rec = json.loads(path.read_text(encoding="utf-8-sig"))
            art = images[str(int(rec["artworkId"]))].parse()
            actions = rec["actions"]
            selected = ["fly"] if "fly" in actions else ["stand", "move"] if "move" in actions else ["stand"]
            for line in (fsdb / "[group]mob.ActionFrame" / f"mob.{rec['mobId']}.jsonl").read_text(encoding="utf-8-sig").splitlines():
                row = json.loads(line)
                if row["action"] not in selected:
                    continue
                frame = art.child(row["action"]).child(row["frame"])
                while isinstance(frame, WzUolProperty):
                    frame = frame.parent.get(str(frame.value))
                count += 1
                for child in frame.children():
                    keys[child.name] += 1
                    if child.children():
                        rectangles = []
                        if child.name == "rect":
                            for rectangle in child.children():
                                lt, rb = rectangle.child("lt"), rectangle.child("rb")
                                assert lt is not None and rb is not None
                                rectangles.append(dict(index=rectangle.name, lt=list(lt.value), rb=list(rb.value)))
                        nested.append(dict(mobId=rec["mobId"], action=row["action"], frame=row["frame"],
                                           name=child.name, children=[n.name for n in child.children()],
                                           rectangles=rectangles, publishedValue=row["properties"].get(child.name)))
    finally:
        wz.close()
    reference_files = [
        (native, "src/lifted/msmain/chunk_001eb.c"), (native, "src/lifted/msmain/chunk_001e3.c"),
        (native, "src/c/gmsv62/FUN_0067db5b.c"), (native, "src/c/gmsv62/FUN_005d5a8e.c"),
        (native, "src/c/gmsv62/FUN_005c5c52.c"), (native, "src/c/gmsv62/FUN_005c6c22.c"),
        (native, "src/c/gmsv62/FUN_005c5b12.c"), (native, "src/c/gmsv62/FUN_007b0b2a.c"),
        (openms, "client/src/combat/offline-field.js"), (openms, "client/src/physics/simulation.js"),
        (openms, "client/src/physics/hitboxes.js"),
        (openms, "client/src/audio/audiovisual-system.js"), (openms, "docs/ingame-audiovisual.md"),
    ]
    local_files = ["scripts/research/audit_m83_hit_timing.py", "systems/adventure-map/subsystem.mjs",
                   "systems/adventure-map/simulation-scheduler.mjs", "systems/adventure-map/movement-step.mjs",
                   "systems/adventure-map/movement-sim.mjs", "scripts/pwa/read-adventure-fsdb.mjs",
                   "systems/adventure-map/movement-rope.mjs", "systems/adventure-map/movement-water.mjs",
                   "components/ms-viewport/src/scene-preparation.mjs", "components/ms-viewport/src/element.mjs"]
    statuses = [row for row in csv.DictReader((native / "PROGRESS.csv").open(encoding="utf-8"))
                if row["addr"] in ("007ad352", "0067db5b", "005d5a8e", "005c5c52", "005c6c22", "005c5b12", "007b0b2a")]
    avatar_probe = subprocess.check_output(["node", "--input-type=module", "-e",
        "import {buildCanonicalAdventureAvatarContent} from './scripts/pwa/read-adventure-fsdb.mjs'; "
        "const {plan}=await buildCanonicalAdventureAvatarContent(); "
        "console.log(JSON.stringify({actions:Object.keys(plan.actions),expression:plan.expression.name}));"],
        cwd=ROOT, text=True, encoding="utf-8")
    timelines = [timing(30, "damage", 101), timing(20, "damage", 151), timing(20, "miss", 151)]
    assert all(t["acceptedAtMs"] == [0, 1500, 3000] for t in timelines)
    result = dict(scope="Static textual branch walk and source metadata; timing is proposed project adaptation, NOT runtime parity",
                  pins=pins, skillCleanup=branches, nativeStatuses=statuses,
                  canonicalAvatar=json.loads(avatar_probe),
                  timing=timelines,
                  patrolFrameProperties=dict(frames=count, keys=dict(sorted(keys.items())), nested=nested,
                                             sourceSha256=digest(mob_path)),
                  files=[dict(root=p.name, path=name, sha256=digest(p/name)) for p, name in reference_files] +
                        [dict(root="workspace", path=name, sha256=digest(ROOT/name)) for name in local_files])
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
