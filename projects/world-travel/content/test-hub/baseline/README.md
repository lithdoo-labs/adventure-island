# Accepted M87 Content snapshot

`accepted-m87.json.gz` is a lossless representation of the original reviewed installation archive with SHA-256 `0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3`.

4,350 PNG entries refer to identical existing FSDB files by relative path and SHA-256. Remaining bytes are retained inside the compressed JSON. The loader verifies the snapshot, every external image and entry counts. The repair evidence compares the complete reconstructed object with the original archive: all 6,084 Content entries, code and metadata match exactly.

Normal builds read this snapshot and rebuild **both** executables and all declared Presentation script entries from current source. Archived executable bytes are never installed by the current build. No `.work` input or network fetch is required.

The one-time importer is `scripts/test-hub/import-reviewed-baseline.py`. It accepts only the pinned original archive; never point it at a newly invented demo or a newly built current package.
