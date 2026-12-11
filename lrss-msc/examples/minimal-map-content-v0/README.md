# Minimal two-map content candidate

Status: **candidate materialization; not publishable or runtime-validated**.

This directory turns the Map content model in MINIMAL-FSDB.md §14 and ADR-007 into concrete, source-pinned examples for the initial two-map scenario.

## Included

- `profile.ground.json`: two-map logical ground profile; Presentation and Rope are not required.
- `profile.portal-roundtrip.json`: an additional Rope-capable profile, explicitly blocked pending movement/arrival adoption and resource closure.
- `maps/*.json`: MapDefinition candidates for mapId 222000000 and 222000001.
- `fixtures/map.222000000.mob-slots.json`: explicit fixture MobSlot; the source maps have no native mob.Placement.
- `adoptions/map.222000000.mob.2230108.json`: candidate stationary/ordinary-attack adoption for Mob 2230108.
- `source-lock.json`: source paths, Git blob SHAs and record counts used to author this candidate.

## Candidate fixture placement

The proposed Slot anchor is (45, 333), on map 222000000 Foothold (layer 5, platform 0, id 312), whose source segment runs from (0,333) to (90,333). The anchor is centered on that 90px horizontal segment. This is a static source-geometry check only; it does **not** certify body clearance, spawn acceptance, collision behavior, or runtime movement. Those remain explicit gates.

## Important limitations

1. Git blob SHAs pin the repository objects. They are **not** the SHA-256 content digests required by the final Content Lock; `contentSha256` is intentionally null until the export pipeline computes byte digests.
2. Source JSON/JSONL groups are referenced, not copied into a self-contained install package. No final derived SpatialDefinition, resource manifest, PNG decoding, or install package is produced here.
3. Portal source rows are preserved by source identity/order. The candidate maps the known in00 ↔ st00/out00 route, but arrival-mode/clearance adoption is unresolved. It is not an executable transition contract yet.
4. Map 222000001's natural return via out00 requires Rope capability. The separate roundtrip profile records that dependency and remains blocked pending Rope movement/action/resource validation.
5. No original Mob Placement exists in either map. The test Slot is author-supplied fixture data and must never be reported as source FSDB fact.
6. No runtime API, JSON Schema, Snapshot ABI, or Adventure product Plan is frozen by these examples.

## Verification status

- Source object identity and selected row references: pinned.
- Static fixture support segment: identified and geometrically centered.
- Portal target relation: matched against source rows.
- Full cross-table export: not run.
- PNG decode/resource preparation: not run.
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
