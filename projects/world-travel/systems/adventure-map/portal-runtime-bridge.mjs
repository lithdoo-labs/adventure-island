import { prepareAdventureField as prepareSkillField } from './prepare-field-content.mjs';
import { ContentReadError } from "@loomrealm/subsystem";
import { ADVENTURE_DATABASE_PATH } from "./content-database.mjs";
import { validateFieldPlan, FIELD_PLAN_NAMESPACE } from "./field-plan-model.mjs";
import { validateFieldTree } from "../../../../msc/components/ms-field/src/validate.mjs";
import { fieldPlanRecordKeyForMap } from "./field-plan-keys.mjs";
import { sceneRootKeyFromPlan } from "./field-scene-runtime.mjs";
import { mapEnvironmentIsSwim } from "../../../../lrss/movement/map-environment.mjs";
import { selectPortalTriggerCandidate } from "./portal-trigger.mjs";
import { resolveTravelTarget } from "./portal-target-resolve.mjs";
import {
  nextPortalTravelToken,
  planCrossMapPortalCommit,
  planSameMapPortalCommit,
} from "./portal-transaction.mjs";

function contentErrorCode(cause) {
  if (cause !== null && typeof cause === "object"
    && (cause instanceof ContentReadError || cause.name === "ContentReadError")
    && typeof cause.code === "string" && cause.code.startsWith("CONTENT_")) {
    return cause.code;
  }
  return null;
}

export function bootstrapPortalState(bootstrapValue) {
  return Object.freeze({
    activePlan: bootstrapValue,
    portalIndex: bootstrapValue.portalLogicalIndex,
    sceneEpoch: bootstrapValue.sceneEpoch ?? 0,
    sceneRootKey: sceneRootKeyFromPlan(bootstrapValue),
  });
}

/**
 * @returns {{ type: "none" } | { type: "same-map", commit: object } | { type: "cross-map", sourcePortal: object, travelToken: number, fieldState: object }}
 */
export function evaluatePortalOnUpEdge({
  activePlan,
  portalIndex,
  fieldState,
  movementState,
  viewport,
}) {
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
  return evaluatePortalCandidate({ activePlan, portalIndex, fieldState, movementState, viewport, candidate });
}

/** Shared transaction planning after the trigger-specific admission checks. */
export function evaluatePortalCandidate({ activePlan, portalIndex, fieldState, movementState, viewport, candidate }) {
  if (fieldState.portalTravel?.phase === "preparing") return Object.freeze({ type: "none" });
  if (!candidate) return Object.freeze({ type: "none" });

  const travelToken = nextPortalTravelToken(fieldState.portalTravel);
  const sameMap = String(candidate.targetMap) === activePlan.mapId;

  if (sameMap) {
    const resolution = resolveTravelTarget(candidate, portalIndex);
    if (!resolution.ok) return Object.freeze({ type: "none" });
    const commit = planSameMapPortalCommit({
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

export async function prepareCrossMapPortalCommit({
  scope,
  signal,
  sourcePlan,
  fieldState,
  movementState,
  sourcePortal,
  viewport,
  travelToken,
  sceneEpoch,
  banish, deferCommit = false,
  prepareGeneration = 0,
  sourceInstanceGeneration = null,
  bootstrapMapId,
}) {
  const targetMapId = String(sourcePortal.targetMap);
  const content = scope.content ?? scope;
  let record;
  try {
    record = await content.record(
      ADVENTURE_DATABASE_PATH,
      FIELD_PLAN_NAMESPACE,
      fieldPlanRecordKeyForMap(targetMapId, bootstrapMapId),
      { signal },
    );
    if(record.value?.mobPlan?.formatVersion===5){
      const value=await prepareSkillField(record.value,content,signal);
      record={...record,value};
    }
  } catch (cause) {
    if (signal.aborted || contentErrorCode(cause) === "CONTENT_CANCELLED") {
      return Object.freeze({ ok: false, code: "PORTAL_PREPARE_CANCELLED" });
    }
    if (cause?.name==="MobContractError") return Object.freeze({ok:false,kind:"rejected",code:"PORTAL_TARGET_PLAN_INVALID",travelToken});
    if (contentErrorCode(cause)) return Object.freeze({ ok: false, kind: "rejected", code: contentErrorCode(cause), travelToken });
    throw cause;
  }
  if (signal.aborted) return Object.freeze({ ok: false, code: "PORTAL_PREPARE_CANCELLED" });
  let targetPlan;
  try { targetPlan = validateFieldPlan(record.value); }
  catch (cause) {
    if (cause instanceof TypeError || cause?.name === "MobContractError") return Object.freeze({ ok: false, kind: "rejected", code: "PORTAL_TARGET_PLAN_INVALID", travelToken });
    throw cause;
  }
  const sourceVersion=sourcePlan.mobPlan?.formatVersion, targetVersion=targetPlan.mobPlan?.formatVersion;
  if(sourcePlan.npcCapability!==targetPlan.npcCapability)return Object.freeze({ok:false,kind:'rejected',code:'PORTAL_TARGET_PLAN_INVALID',travelToken});
  if (targetPlan.mobPlan && sourceVersion !== targetVersion && [sourceVersion,targetVersion].includes(5)) {
    return Object.freeze({ok:false,kind:"rejected",code:"PORTAL_TARGET_PLAN_INVALID",travelToken});
  }
  if (targetPlan.mapId !== targetMapId) {
    return Object.freeze({ ok: false, code: "PORTAL_PREPARE_MAP_MISMATCH" });
  }
  if (sourcePlan.mobPlan && !targetPlan.mobPlan) return Object.freeze({ ok: false, kind: "rejected", code: "PORTAL_TARGET_MOB_PLAN_MISSING", travelToken });
  if (sourcePlan.mobPlan && !validateFieldTree(targetPlan.root).ok) return Object.freeze({ ok: false, kind: "rejected", code: "PORTAL_TARGET_TREE_INVALID", travelToken });
  let resolution;
  if (banish) {
    const match=banish.matchingPortals.filter(p=>p.pt===0 && p.pn===banish.destination.portal)
      .sort((a,b)=>a.sourceIndex-b.sourceIndex)[0];
    const portal=targetPlan.portalLogicalIndex.entries.find(p=>p.type===0 && p.name===match?.pn
      && p.sourceOrder===match.sourceIndex && p.x===match.x && p.y===match.y);
    resolution={ok:Boolean(portal),portal,code:'BANISH_TARGET_SPAWN_MISMATCH'};
  } else resolution=resolveTravelTarget(sourcePortal, targetPlan.portalLogicalIndex);
  if (!resolution.ok) return Object.freeze({ ok: false, code: resolution.code });
  if (deferCommit) return Object.freeze({ ok: true, travelToken, ticket: Object.freeze({
    travelToken, prepareGeneration, sourceMapId: sourcePlan.mapId, sourceInstanceGeneration,
    targetPlan, sourcePortal, targetPortal: resolution.portal,
  }) });
  const nextEpoch = (sceneEpoch ?? 0) + 1;
  const commit = planCrossMapPortalCommit({
    sourcePlan,
    targetPlan,
    fieldState,
    movementState,
    sourcePortal,
    targetPortal: resolution.portal,
    viewport,
    travelToken,
    nextSceneEpoch: nextEpoch,
  });
  return Object.freeze({ ok: true, commit, travelToken });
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

export { contentErrorCode };
