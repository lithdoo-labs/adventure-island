import {MobContractError} from '../../combat/mob/mob-contract.mjs';
import {unpackField} from '../../map/field-record.mjs';
import {evaluatePortalOnUpEdge as evaluateUp,evaluatePortalCandidate as evaluateCandidate} from '../logic/portal-decision.mjs';
import { prepareAdventureField as prepareSkillField } from '../../map/prepare-field-content.mjs';
import { ContentReadError } from "@loomrealm/subsystem";
import { ADVENTURE_DATABASE_PATH } from "../../map/content-database.mjs";
import { validateFieldPlan, FIELD_PLAN_NAMESPACE } from "../../map/field-plan-model.mjs";
import { validateFieldTree } from "../../../../../../src/presentation/components/ms-field/src/validate.mjs";
import { fieldPlanRecordKeyForMap } from "../../map/field-plan-keys.mjs";
import { sceneRootKeyFromPlan } from "../../presentation/field/field-scene-runtime.mjs";
import { resolvePortalDestination } from "../logic/portal-target-resolve.mjs";
import {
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
export const evaluatePortalOnUpEdge = input => evaluateUp(input,planSameMapPortalCommit);
export const evaluatePortalCandidate = input => evaluateCandidate(input,planSameMapPortalCommit);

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
    if (record.value?.format !== undefined) {
      try {
        record = {...record, value: await unpackField(record.value, signal)};
      } catch (error) {
        if (signal.aborted) throw error;
        return Object.freeze({ok:false,kind:'rejected',code:'PORTAL_TARGET_PLAN_INVALID',travelToken});
      }
    }
    if(record.value?.mobPlan?.formatVersion===5){
      const value=await prepareSkillField(record.value,content,signal);
      record={...record,value};
    }
  } catch (cause) {
    if (signal.aborted || contentErrorCode(cause) === "CONTENT_CANCELLED") {
      return Object.freeze({ ok: false, code: "PORTAL_PREPARE_CANCELLED" });
    }
    if (cause instanceof MobContractError || cause?.name==="MobContractError") return Object.freeze({ok:false,kind:"rejected",code:"PORTAL_TARGET_PLAN_INVALID",travelToken});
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
  const resolution=resolvePortalDestination(targetPlan,sourcePortal,banish);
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

export {idlePortalTravelAfterFailedPrepare} from '../logic/portal-decision.mjs';

export { contentErrorCode };
