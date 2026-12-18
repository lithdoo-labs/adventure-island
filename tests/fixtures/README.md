# Original implementation oracles

These are frozen comparison inputs, not alternative runtime implementations.

- `original-movement.mjs`: esbuild bundle of the original movement-step dependency graph captured before extraction. Its manifest records the source hashes and bundle hash. The migration test compares 640 steps in each of the 122 original maps.
- `original-presentation.json.gz` contains the original pre-repair worker executables and eight Presentation scripts. The browser comparison verifies the archive digest, then updates only the embedded NPC catalog in memory so both versions can load the same maps and resources. It matches the entire historical catalog before removing the five Free Market portraits and their image permissions. The archive stays unchanged.
- `original-runtime-records.json.gz`: record-only fixtures from the original M8.6/M8.7 acceptance inputs. The manifest pins the complete input archives and extracted snapshot. No test expectations or gameplay values were regenerated. `verify-original-runtime.mjs` materializes the existing fixture shapes under `.work` for the original tests.

The isolated M8.6 handoff installation fixture is not included. That one explicitly named regression remains skipped; the current real browser handoff and original transaction tests are separate evidence. Local cms-actor client-conversion tests also retain their explicit external-fixture requirement.

Updating these snapshots is a change to the reference implementation and requires an explicit provenance review. Do not refresh them to make a failing implementation pass.
