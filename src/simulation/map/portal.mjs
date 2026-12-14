import { mapEnvironmentIsSwim } from "../movement/map-environment.mjs";
import { createMovementStateForMap } from "../movement/movement-step.mjs";
import { GROUND_EPSILON_PX, UNCONTACTED_LAYER } from "../movement/movement-sim.mjs";

/** CMS079 cross-map spawn writes the portal anchor, then adds y - 0xA. */
export const PORTAL_ARRIVAL_Y_OFFSET = 10;

/** Destination feet position from target portal anchor (Subsystem authority). */
export function arrivalPositionFromPortal(portal) {
  return Object.freeze({
    worldX: portal.x,
    worldY: portal.y - PORTAL_ARRIVAL_Y_OFFSET,
  });
}

/**
 * Cross-map / same-map arrival: zero velocity + foothold snap via M5 support query.
 * @param {object} targetPortal portalLogicalIndex entry on destination map
 * @param {object} footholdCollisionPlan validated plan
 * @param {{ facing?: string, mapEnvironment?: object }} [options]
 */
export function buildArrivalMovementState(targetPortal, footholdCollisionPlan, options = {}) {
  const pos = arrivalPositionFromPortal(targetPortal);
  const arrived = createMovementStateForMap({
    mapEnvironment: options.mapEnvironment,
    // CMS079 0x9BC72B: water arrivals also start without a foothold.
    layer: UNCONTACTED_LAYER,
    platform: 0,
    worldX: pos.worldX,
    worldY: pos.worldY,
    facing: options.facing ?? "right",
    segments: footholdCollisionPlan.segments,
  });
  // Spawn support snaps to any surface above the feet. A portal arrival is
  // portal.y - 10, which is just above its own floor, so that query can grab
  // a higher platform. Keep the arrival point and let the next ticks fall.
  if (!mapEnvironmentIsSwim(options.mapEnvironment)
    && arrived.grounded === true
    && pos.worldY - arrived.worldY > GROUND_EPSILON_PX) {
    return createMovementStateForMap({
      mapEnvironment: options.mapEnvironment,
      worldX: pos.worldX,
      worldY: pos.worldY,
      facing: options.facing ?? "right",
      segments: [],
    });
  }
  return arrived;
}

/** CMS079-proven portal trigger half-extents (MAP-SCENE-PLAN-V1 §7). */
export const PORTAL_TRIGGER_HALF_X = 20;
export const PORTAL_TRIGGER_HALF_Y = 50;

/**
 * CMS079 / MAP-SCENE-PLAN-V1 fixed trigger box (Up-edge portals only).
 * @param {{ worldX: number, worldY: number }} player feet
 * @param {{ x: number, y: number }} portal
 */
export function playerInPortalTriggerBox(player, portal) {
  const px = player.worldX;
  const py = player.worldY;
  return px >= portal.x - PORTAL_TRIGGER_HALF_X
    && px <= portal.x + PORTAL_TRIGGER_HALF_X
    && py >= portal.y - PORTAL_TRIGGER_HALF_Y
    && py <= portal.y + PORTAL_TRIGGER_HALF_Y;
}
