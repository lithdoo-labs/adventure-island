/** Internal, browser-safe content operations. Files and synchronous hashes stay in Node. */
export { canonicalJson } from "./identity/canonical-json.mjs";
export { cameraRectFromFootholds, isClientVrInset, resolveBounds } from "./map/bounds.mjs";
export {
  GROUP_NAMES, NO_VISUAL_PORTAL, PORTAL_VISUAL_BY_PT, RESOURCE_MISSING,
  SOURCE_ABSENT, SOURCE_EMPTY, SOURCE_PRESENT, UNSUPPORTED, VISUAL_PORTAL,
  diagnose, portalVisualName,
} from "./map/status.mjs";
export {
  assertTraceable, listDiagnosticsByCode, summarizeGroupStatus, validateContentClosure,
} from "./validation/validate.mjs";
