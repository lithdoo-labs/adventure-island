/**
 * LRSS-MSC Simulation entrypoint.
 *
 * This is a compatibility facade over the existing LRSS v1 implementation.
 * Keep the implementation in `lrss/` until the dedicated Simulation migration
 * (M3). Do not add presentation, content, DOM, or Node-only build modules here.
 *
 * The current export surface intentionally matches the root package's legacy
 * LRSS v1 surface; see lrss/PUBLIC-CONTRACT.md for application vs trusted
 * adapter boundaries.
 */
export * from '../../lrss/index.mjs';
