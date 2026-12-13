/** Trigger admission and travel decisions shared by original and logical hosts. */
import {mapEnvironmentIsSwim} from '../../../../../../src/simulation/movement/map-environment.mjs';
import {selectPortalTriggerCandidate} from './portal-trigger.mjs';
import {resolveTravelTarget} from './portal-target-resolve.mjs';
import {planSameMapPortalArrival} from './portal-logical-transaction.mjs';
export function evaluatePortalOnUpEdge({
  activePlan,
  portalIndex,
  fieldState,
  movementState,
  viewport,
}, sameMapPlanner = planSameMapPortalArrival) {
  if (fieldState.portalTravel?.phase === "preparing") {
    return Object.freeze({ type: "none" });
  }
  // On a swim map, Up travels only while a foothold is installed.
  // Airborne Up stays on the swim axis. Land maps still accept an Up edge
  // inside the trigger box during a jump.
  if (mapEnvironmentIsSwim(activePlan?.mapEnvironment)
    && (movementState?.grounded !== true || movementState.contact == null)) {
    return Object.freeze({ type: "none" });
  }
  const candidate = selectPortalTriggerCandidate(portalIndex, fieldState.player, true);
  return evaluatePortalCandidate({ activePlan, portalIndex, fieldState, movementState, viewport, candidate },sameMapPlanner);
}

/** Shared transaction planning after the trigger-specific admission checks. */
export function evaluatePortalCandidate({ activePlan, portalIndex, fieldState, movementState, viewport, candidate },sameMapPlanner = planSameMapPortalArrival) {
  if (fieldState.portalTravel?.phase === "preparing") return Object.freeze({ type: "none" });
  if (!candidate) return Object.freeze({ type: "none" });

  const travelToken = (fieldState.portalTravel?.activeToken ?? 0) + 1;
  const sameMap = String(candidate.targetMap) === activePlan.mapId;

  if (sameMap) {
    const resolution = resolveTravelTarget(candidate, portalIndex);
    if (!resolution.ok) return Object.freeze({ type: "none" });
    const commit = sameMapPlanner({
      activePlan,
      fieldState,
      movementState,
      sourcePortal: candidate,
      targetPortal: resolution.portal,
      viewport,
      travelToken,
    });
    return Object.freeze({ type: "same-map", commit });
  }

  const nextFieldState = Object.freeze({
    ...fieldState,
    portalTravel: Object.freeze({
      ...fieldState.portalTravel,
      phase: "preparing",
      activeToken: travelToken,
    }),
  });
  return Object.freeze({
    type: "cross-map",
    sourcePortal: candidate,
    travelToken,
    fieldState: nextFieldState,
    targetMapId: String(candidate.targetMap),
  });
}


export function idlePortalTravelAfterFailedPrepare(fieldState, code) {
  return Object.freeze({
    ...fieldState,
    portalTravel: Object.freeze({
      ...fieldState.portalTravel,
      phase: "idle",
      ...(code ? { lastRejectionCode: code } : {}),
    }),
  });
}
