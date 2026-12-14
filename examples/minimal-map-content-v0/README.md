# Minimal two-map content candidate

Status: **candidate inputs; consumed by the experimental headless ground pilot, not publishable**.

This directory turns the Map content model in MINIMAL-FSDB.md §14 and ADR-007 into concrete, source-pinned examples for the initial two-map scenario.

## Included

- `profile.ground.json`: two-map logical ground profile; Presentation and Rope are not required.
- `profile.portal-roundtrip.json`: an additional Rope-capable profile, explicitly blocked pending movement/arrival adoption and resource closure.
- `maps/*.json`: MapDefinition candidates for mapId 222000000 and 222000001.
- `fixtures/map.222000000.mob-slots.json`: explicit fixture MobSlot; the source maps have no native mob.Placement.
- `adoptions/map.222000000.mob.2230108.json`: candidate stationary/ordinary-attack adoption for Mob 2230108.
- `source-lock.json`: source paths, Git blob SHAs and record counts used to author this candidate.

## Candidate fixture placement

The proposed Slot anchor is (45, 333), on map 222000000 Foothold (layer 5, platform 0, id 312), whose source segment runs from (0,333) to (90,333). The anchor is centered on that 90px horizontal segment. The original placement evidence was static. The ground pilot now checks full-width support, vertical-wall clearance, spawn and lifecycle with this fixture; see [runtime scope](../../lrss-msc/RUNTIME-PILOT.md). This does not certify a complete solid-map collision model or natural traversal.

## Important limitations

1. Git blob SHAs pin the repository objects. They are **not** the SHA-256 content digests required by the final Content Lock; `contentSha256` now hashes the exact pinned Git blob bytes. The previous 12 incorrect digests and one Portal row count correction are preserved in `source-digest-corrections.json`. Checkout bytes may use explicitly reviewed CRLF.
2. Source JSON/JSONL groups are referenced, not copied into a self-contained install package. `tools/content/export-map-content.py` exports a source-validated Map/Mob slice with source files, definitions and a decoded 22-PNG resource manifest. The ground builder now combines this slice with Avatar, player skill and Morph inputs; production installation remains pending.
3. Portal source rows are preserved by source identity/order. The candidate maps the known in00 ↔ st00/out00 route, with exact-entry arrival and failure rollback now tested by the experimental ground adapter. The source candidate itself does not freeze a public transition ABI.
4. Map 222000001's natural return via out00 requires Rope capability. The separate roundtrip profile records that dependency and remains blocked pending Rope movement/action/resource validation.
5. No original Mob Placement exists in either map. The test Slot is author-supplied fixture data and must never be reported as source FSDB fact.
6. No runtime API, JSON Schema, Snapshot ABI, or Adventure product Plan is frozen by these examples.

## Verification status

- Source object identity and selected row references: pinned.
- Static fixture support segment: identified and geometrically centered.
- Portal target relation: matched against source rows.
- Map/Mob slice export: source rows, Foothold links, Portal targets, fixture static anchor and resource references checked.
- Mob PNG decoding: all 22 resources passed dimensions and format checks; Avatar resources remain pending.
- Runtime create/spawn/retire/respawn: not run.
- Portal roundtrip: not run.


## Spatial and Mob source-bound candidates

- `spatial/spatial-definitions.candidate.json`: all 376 Foothold rows from map 222000000 and all 18 rows from map 222000001, retaining source order and local IDs.
- `mob/mob-template.2230108.candidate.json`: 21 source ActionFrame rows, one ordinary attack row, one attack visual frame and 22 unique logical resource keys.

Static checks on the selected source text:
- Both Foothold groups have unique local IDs, no dangling prev/next references and no zero-length segments.
- Two endpoints in map 222000000 (Foothold IDs 328 and 360) and four endpoints in map 222000001 (IDs 1, 2, 15, 16) lie outside the Map.info.vr rectangle. They are deliberately retained. **VR is a reference/camera bounds input here, not a hard collision clamp.** The source does not justify clipping these spatial records.
- The candidate Slot support is Foothold 312, (0,333)–(90,333), and the proposed anchor (45,333) is its midpoint.

The static checks do not validate generated movement routes, actor body clearance, collision response, spawn execution, Portal arrival, PNG bytes or runtime behavior.

## Reproduce from the repository root

Requires Python 3.12+ and Pillow.

```powershell
python -X utf8 tools/content/export-map-content.py --output .work/lrss-map-export
python -X utf8 -m unittest discover -s tests/content -v
```

The output directory must be empty. Source drift, incorrect digests, candidate drift and resource closure failures are rejected. The export validates static content; body clearance, spawning, Portal arrival and natural Rope traversal still require runtime validation.

后续进展（2026-12-12）：本切片已被 [运行样例](../../lrss-msc/RUNTIME-PILOT.md) 和游戏客户端采用。导出新增 `definitions/spatial/rope-definitions.json`，从已锁定的两份 Rope 源表派生；普通 Avatar 的真实移动与攀爬往返已通过 [浏览器验收](../../lrss-msc/ROPE-PILOT.md)。上文和候选 JSON 中的早期 pending 标记不自动冻结发布 ABI。
