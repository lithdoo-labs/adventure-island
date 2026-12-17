# Lithdoo Games Pages

Publishes the complete, verified release from `lithdoo-labs/lrss-msc` at `https://lithdoo-labs.github.io`.

The source repository owns WZ, builds, tests and APK signing. The site checks every file against its allowlist and digests and deploys both products together. No source write token or signing secrets are required. The publisher is mirrored in `delivery/pages-site` in the source repository.

The scheduled workflow checks every 15 minutes. Manual dispatch accepts a newer sealed main release by full SHA or an exact retry of the active archive. Each product's offline sequence must match the successful push run of `pwa-ci.yml` and its signed APK version code minus 1,000,000,000. The deployment marker stores the sequence, source SHA and archive hash. Keep the marker when publishing. Its only valid predecessor without a sequence is the last unsealed site at `90b48699d8f7e588dacb2fcd047864534c5b7557`.

To restore previous content, revert the affected game changes on source main while keeping the sealing pipeline and signing identity. Publish the resulting new release with a higher sequence. Historical unsealed archives, lower numbers and different bytes at the same number are rejected, including manual dispatches. A workflow rerun retains its original number.
