export { PORTAL_TRIGGER_HALF_X, PORTAL_TRIGGER_HALF_Y } from "../../../../../../src/simulation/map/portal.mjs";

export const PORTAL_LOGICAL_INDEX_MAX = 64;
export const DISABLED_TARGET_MAP = "999999999";

export function portalEdgeId(mapId, name) {
  return `${mapId}:${name}`;
}
