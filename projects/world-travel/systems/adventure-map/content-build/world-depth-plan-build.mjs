import { playerWorldOrderKey, compareWorldOrder } from "../../../../../src/content/map/world-order.mjs";
import { reachableMobOrderKeys, validateWorldDepthPlan } from "../presentation/field/world-depth-plan.mjs";

export function buildWorldDepthPlan({ mobPlan, mapProjection, extraPlayerPoints = [] }) {
  const keys = new Map();
  for (const p of [...mapProjection.scene.insertionPoints, ...extraPlayerPoints]) {
    for (const controllerFlag of [false, true]) {
      const key = playerWorldOrderKey({ layer: p.layer, zM: p.zM, controllerFlag }); keys.set(JSON.stringify(key), key);
    }
  }
  return validateWorldDepthPlan({ formatVersion: 1, mapId: mobPlan.mapId, mobCompatibilityStamp: mobPlan.compatibilityStamp,
    staticProjectionHash: mapProjection.projection.hash,
    staticUnits: mapProjection.paintUnits.map((p) => ({ planKey: p.stableId, firstOrderKey: p.firstOrderKey, lastOrderKey: p.lastOrderKey })),
    reachableOrderKeys: reachableMobOrderKeys(mobPlan), playerOrderKeys: [...keys.values()].sort(compareWorldOrder),
  }, mobPlan, { root: mapProjection.projection.root, mapProjectionHash: mapProjection.projection.hash });
}
