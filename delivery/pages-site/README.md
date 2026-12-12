# Lithdoo Games Pages

Publishes the complete, verified release from `lithdoo-labs/adventure-island` at `https://lithdoo-labs.github.io`.

The source repository owns WZ, builds, tests and APK signing. This repository only downloads a successful main-commit release, checks its SHA, exact file allowlist and every file digest, then deploys both applications together. It requires no cross-repository write token or signing secrets.

The workflow checks for a qualified release every 15 minutes. `workflow_dispatch` can publish immediately or select an earlier successful main SHA. The source repository keeps a reviewed copy of this publisher under `delivery/pages-site`.
