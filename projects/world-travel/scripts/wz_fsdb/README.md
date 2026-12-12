# WZ → FSDB converter

`convert_cms.py` is the CMS 079 converter used for the local validation. Importing it does not read a WZ archive or write an FSDB.

## Dependencies

Install the Python packages listed in `requirements.txt`. Pillow is enough for the synthetic tests. A real conversion also needs a local `wzpy` checkout; pass its parent directory with `--wzpy`. Do not copy that checkout into this repository. On the validation machine it lived under `.work/tools/wz-python`, which is gitignored.

## Synthetic tests

From the repository root:

```text
python -m unittest discover -s tests/wz_fsdb -v
```

These tests build their own nodes and files. They do not need a WZ archive. Tests named `test_repair_*` cover the original repair targets. Three tests also read the recorded collision, invalid-path, and UOL diagnostics from `tests/wz_fsdb/fixtures/`. Those JSON files are the same blobs as PR #1 `result/64-wz-fsdb-*.json`; `result/` itself is not part of this tree.

## Conversion

```text
python scripts/wz_fsdb/convert_cms.py --scope phase1 --wz-root <wz-root> --wzpy <directory that contains the wzpy package> --out <fsdb-output>
```

`--wz-root` is the directory that contains `Base.wz`, `Character.wz`, and the other packages. `--out`, `--report-dir`, and `--pixel-log` must be outside tracked source, or in a gitignored directory. The summary does not record those absolute paths.

`--scope all` walks every package. `--only Map.wz,String.wz` limits the run. This handoff does not ask for another full conversion.

### M8.1 skill slice

`import_skill_content.py` is the narrow, reproducible importer for skills `5121001`, `5121003`, `5121004`, their referenced Morph `1001`, and `Effect.wz/BasicEff.img/Transform` / `TransformOnLadder`. It reads four pinned CMS079 archives directly, verifies their SHA-256 values, and refuses an output inside the repository content tree or a non-empty output directory.

From the repository root, run it into a new staging directory:

```powershell
python scripts/wz_fsdb/import_skill_content.py `
  --skill-wz '.work/m8-wz/冒险岛online/Skill.wz' `
  --morph-wz '.work/m8-wz/冒险岛online/Morph.wz' `
  --string-wz '.work/m8-wz/冒险岛online/String.wz' `
  --effect-wz '.work/m8-wz/冒险岛online/Effect.wz' `
  --wzpy-root '.work/tools/wz-python' `
  --out '.work/m81-skill-fsdb-staging-<unique-run-id>'
```

Version 2 generates nine table/resource directories. The original seven remain byte-identical; the two additions are `[group]effect.Frame` (keys `basic.Transform`, `basic.TransformOnLadder`) and `[resource]Effect` (keys `BasicEff/Transform/0` through `6`, and the corresponding ladder sequence). Both sequences preserve seven frames with their original origin and 100ms delay. The PNGs are original-size RGBA with no trimming or pixel-based deduplication. Triggering, following, facing and sound rules belong to the runtime, not these source tables.

The manifest records 373 Skill resources, 14 Effect resources and 387 total resources. `skillContentSha256` retains the old seven-directory digest; `contentSha256` covers all nine directories. Only promote generated directories after validating the staged bytes. Keep `skill-import-manifest.json` as the conversion evidence. (Repository-owner update 2026-12-12: the authorized CMS079 WZ archives are now tracked via Git LFS under `source-assets/cms079/` and consumed by `scripts/source-build/build.mjs`; raw WZ archives still never enter runtime packages.) The importer does not promote content or rebuild the PWA.

Run the real-source acceptance (requires the same WZ parser and Pillow as the importer):

```powershell
$env:WZ_IMPORT_SOURCE_ROOT = 'D:/Coding/data-store/.mxd_resource/wz_files'
$env:WZ_IMPORT_PARSER_ROOT = '.work/tools/wz-python'
python -m unittest discover -s test -p test_skill_content_import.py -v
```

This runs two independent imports, compares every emitted byte, checks the old tables against the published baseline, compares all 14 smoke PNGs against decoded WZ pixels, and rejects a mismatched Effect archive before writing output. Without `WZ_IMPORT_SOURCE_ROOT`, it explicitly skips the real-source acceptance. The existing published skill baseline can still be checked with:

```powershell
node --test systems/adventure-map/test/skill-source-closure.test.mjs
```

The Node test covers all nine published directories, the combined manifest digest, 373 Skill PNGs, 14 Effect PNGs, and real LoomRealm FSDB reads. `test/skill-pwa-content.test.mjs` separately checks that the PWA includes both smoke groups and exactly their `resource.Effect` references alongside the selected skill resources.

## Back row order

The client loads `back/<i>` by the decimal child name and uses `i` as the depth index. `children()` follows the WZ property list, and that order is not the index. `convert_cms.py` writes `group.map.Back` in name order, and only when the names are exactly `0..n-1` with no leading zeros. Gaps, duplicates, padding, or a non-numeric name abort the map. Do not catch that error and emit property-list order instead.

Two checked locations in CMS079 `Map.wz`:

- `Map/Map2/222000000.img` at offset 754188699. The lake is `back/11`. The property list places it after `back/15`.
- `Map/Map2/222020100.img` at offset 766467275. The cloud is `back/2` (`toyCastle` 6). The property list places it 25th, in front of the brick walls that start at `back/6`.

Tile and object rows stay in property-list order. Their depth keys use `z`, layer, and `zM`, not the list index. `import_adventure_field.py` copies Back rows unchanged; sorting them by `no` or `type` recreates the bug. The content contract is [FSDB-CONTENT-MODEL.md](../../design/content/FSDB-CONTENT-MODEL.md).

## Current CMS079 result (2026-11-06)

**The one-time CMS079 full conversion has already completed locally. Do not rerun it for Issue #50.** This converter was selectively migrated from historical PR #1 at source blob `c3951951aecbfe720e19c43e495043c2e2ddd293`; the converter itself was not rewritten. The 16 data WZ packages produced the local, off-repository FSDB:

`E:\cms079-pr1-work\fsdb-all\[FSDB]cms`

The repository's [2026-11-06 validation report](../../docs/validation/cms079-wz-fsdb-real-closure.md) records the completed foreground run, 34,760 source IMG, 1,399,931 PNGs, 3,601 sounds, a real LoomRealm ContentClient record/group/resource read, and the Chromium Avatar loop (stand1, walk1, jump, brandish1, left/right) with no presentation failures. The independent GitHub [PWA CI run #42150011248](https://github.com/lithdoo-labs/adventure-island/actions/runs/42150011248) also passed. **The real full-WZ and Avatar checks were local, not hosted-GitHub tests.**

Issue #50's scope was formally reduced to **one-time full conversion plus reuse**. A separate `--scope avatar` export and crash-recovery `--batch-state`/WAL/`--finalize` are **not requirements** and have deliberately not been implemented in this PR #1-based converter. Use the complete FSDB and the current pinned LoomRealm Content Index/ContentClient to look up only the assets needed by each screen or AvatarPlan; do not recursively rescan all PNGs for each lookup.

**Verdict boundaries:** emitted-file counts match the converter summary (output accounting), but this is *not* proof of source-level losslessness. A `Character.wz` IMG named `01102670 .img` has an invalid trailing-space record key; the current converter rejects its struct entry even though four related PNGs were written under an encoded resource path. A few Canvas decodes failed in the pinned parser; their true source-vs-parser cause remains unproven. Historical dangling/cyclic UOLs remain. Full-client Integrity-valid is **PARTIAL / not PASS**, although the tested real Avatar/Content/Chromium path succeeded. See the validation report's anomaly audit.

**Repository-owner update (2026-12-12):** The authorized CMS079 raw WZ archives are now stored via Git LFS in `source-assets/cms079/` (pinned by `source-assets/cms079/manifest.json`) so CI and clean checkouts can regenerate the current product scope via `scripts/source-build/build.mjs` (see `design/architecture/WZ-SOURCE-CI-BUILD.md`). Complete off-repository FSDB exports (`[FSDB]cms`) and raw WZ bytes in runtime bundles remain excluded. Keep any full off-repository backup immutable on a *different physical storage device*.

## One-time backup and complete SHA-256 verification

A standard-library-only helper backs up the existing **`fsdb-all/` and `reports/`** directories. It does **not** run the converter, export a second Avatar DB or upload files to GitHub. It only copies an existing FSDB and its validation reports. Run it on the Windows computer where the actual `E:` drive is mounted, with `X:` replaced by an independently stored backup disk:

~~~powershell
python scripts/wz_fsdb/backup_artifacts.py backup --source "E:\cms079-pr1-work" --destination "X:\cms079-pr1-work-backup"
python scripts/wz_fsdb/backup_artifacts.py verify --destination "X:\cms079-pr1-work-backup" --source "E:\cms079-pr1-work"
~~~

The backup command writes `backup-manifest.jsonl` (relative path, size and SHA-256 for **every** saved file) plus `backup-manifest.sha256`, then verifies every copied file against that manifest and the source. `verify` independently re-reads and hashes both trees. It refuses symlinks, unexpected files, damaged copies, same-volume destinations by default, and an existing completed archive. If interrupted while copying, rerun with `backup ... --resume`; it checks existing copies before using them and **never silently overwrites mismatched bytes**. Keep the resulting backup and manifest off Git and on an independent disk.

For long-term use, retain both the working FSDB and the verified backup; also keep the WZ input identity/summary, `reports/all/accounting.json`, and `reports/content-avatar-2026-11-06-session.json` (these are included under `reports/`). This repo has no access to the Windows drive, so **the backup is not verified until those commands actually return `VERIFIED` on the local machine**. Do not mark the backup requirement as fulfilled based on this README or the helper's tests alone.

## Original converter repair notes (historical)

The original PR #1 handoff text referred to conversion as "pending" when the converter had only synthetic coverage. That statement is superseded by the completed local run above. The repair preserves colliding record keys using `struct.WzRecordAlias` and records resource-path aliases in the conversion summary. Sound assets live in `resource.音` independently of PNG `resource.图`.
