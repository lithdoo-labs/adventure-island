"""Read-only M8.3 input inventory; not a combat admission or original-client proof.

Run from any directory. JSON goes to stdout; no FSDB or runtime files are changed.
"""
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")

REPO = Path(__file__).resolve().parents[2]
FSDB = REPO / "content/[FSDB]adventure"
inputs = {}


def read(path):
    data = path.read_bytes()
    inputs[path.relative_to(REPO).as_posix()] = hashlib.sha256(data).hexdigest()
    return data.decode("utf-8-sig")


def rows(path):
    return [json.loads(line) for line in read(path).splitlines() if line.strip()]


def rect_status(frame):
    p = frame.get("properties", {})
    lt, rb = p.get("lt"), p.get("rb")
    if lt is None or rb is None:
        return "missing"
    if not all(isinstance(v, list) and len(v) == 2 for v in (lt, rb)):
        return "invalid"
    if not all(type(x) in (int, float) for x in lt + rb):
        return "invalid"
    if lt[0] > rb[0] or lt[1] > rb[1]:
        return "inverted"
    if lt[0] == rb[0] or lt[1] == rb[1]:
        return "empty"
    return "nonempty"


map_ids = [line.strip() for line in read(REPO / "scripts/wz_fsdb/village-walk-map-ids.txt").splitlines()
           if line.strip() and not line.startswith("#")]
placements = Counter()
absent_placement_maps = []
for map_id in map_ids:
    # Same optional-table semantics as read-adventure-map-simulation-plan.mjs.
    json.loads(read(FSDB / "[struct]map.Map" / f"map.{map_id}.json"))
    placement_path = FSDB / "[group]mob.Placement" / f"map.{map_id}.jsonl"
    if not placement_path.exists():
        absent_placement_maps.append(map_id)
        continue
    for row in rows(placement_path):
        if row["type"] == "m":
            placements[row["id"]] += 1

templates = []
for mob_id, count in sorted(placements.items()):
    record = json.loads(read(FSDB / "[struct]mob.Mob" / f"mob.{mob_id}.json"))
    frames = rows(FSDB / "[group]mob.ActionFrame" / f"mob.{mob_id}.jsonl")
    actions = record["actions"]
    patrol = ["fly"] if "fly" in actions else ["stand", "move"] if "move" in actions else ["stand"]
    selected = [f for f in frames if f["action"] in patrol]
    gameplay = [f for f in frames if f["action"] in ("stand", "move", "fly", "jump", "hit1")]
    info = record["info"]
    templates.append({
        "id": mob_id, "placements": count, "patrolActions": patrol,
        "info": {key: info.get(key) for key in ("bodyAttack", "notAttack", "PADamage", "level", "acc", "noFlip")},
        "patrolFrames": len(selected), "patrolRects": dict(Counter(map(rect_status, selected))),
        "gameplayRects": dict(Counter(map(rect_status, gameplay))),
        "missingPatrolFrames": [f'{f["action"]}/{f["frame"]}' for f in selected if rect_status(f) != "nonempty"],
    })

morph_rows = rows(FSDB / "[group]skill.MorphFrame/morph.1001.jsonl")
morph_record = json.loads(read(FSDB / "[struct]skill.Morph/morph.1001.json"))
morph = []
for action in morph_record["actions"]:
    selected = [f for f in morph_rows if f["action"] == action]
    morph.append({"action": action, "frames": len(selected),
                  "rects": dict(Counter(map(rect_status, selected))),
                  "missingFrames": [f["frame"] for f in selected if rect_status(f) == "missing"],
                  "uniqueRects": sorted({json.dumps([f.get("properties", {}).get("lt"), f.get("properties", {}).get("rb")]) for f in selected}),
                  "onePixelFrames": [f["frame"] for f in selected if f["width"] == f["height"] == 1]})

avatar = []
for path in sorted((FSDB / "[group]avatar.PartFrame").glob("avatar.part.*.jsonl")):
    if not any(s in path.name for s in (".body.", ".face.")):
        continue
    data = rows(path)
    counts = Counter(f["action"] for f in data)
    avatar.append({"file": path.name, "frames": len(data), "actions": dict(sorted(counts.items())),
                   "rowsWithTopLevelLtRb": sum("lt" in f or "rb" in f for f in data)})

def flag_label(value):
    return "source-absent" if value is None else str(value)


flags = Counter(flag_label(t["info"]["bodyAttack"]) for t in templates)
flag_placements = Counter()
for t in templates:
    flag_placements[flag_label(t["info"]["bodyAttack"])] += t["placements"]
report = {
    "schemaVersion": 1, "scope": "tracked FSDB at M8.3 worktree; no raw WZ re-extraction, image decode or gameplay tests",
    "maps": len(map_ids), "placements": sum(placements.values()), "templates": len(templates),
    "absentPlacementMaps": absent_placement_maps,
    "bodyAttackTemplateCounts": dict(flags), "bodyAttackPlacementCounts": dict(flag_placements),
    "patrolFrameCount": sum(t["patrolFrames"] for t in templates),
    "templateDetails": templates, "morph1001": morph, "avatarBodyAndFace": avatar,
    "inputs": dict(sorted(inputs.items())),
}
print(json.dumps(report, ensure_ascii=False, indent=2))
