import {planSameMapPortalArrival,planCrossMapPortalArrival} from '../logic/portal-logical-transaction.mjs';
import { applyCameraToFieldState } from "../../presentation/field/camera-state.mjs";
import { projectAdventureMapFieldSceneFromPlan } from "../../presentation/field/field-scene-runtime.mjs";
import { buildArrivalMovementState } from "../logic/portal-arrival.mjs";
import { applySceneEpochToRenderRoot } from "../../presentation/field/portal-scene-epoch.mjs";
import { projectInitialMovementRoot } from "../../presentation/field/movement-render-projection.mjs";

/**
 * Plan an atomic same-map commit (Player/Movement/Camera/portalTravel only).
 */
export function planSameMapPortalCommit(input) {
  const logical = planSameMapPortalArrival(input);
  const cameraProjection = applyCameraToFieldState(
    logical.fieldState,
    input.viewport,
    input.activePlan,
  );
  return Object.freeze({
    crossMap: false,
    fieldState: cameraProjection.fieldState,
    movementState: logical.movementState,
    camera: cameraProjection.camera,
    sceneEpoch: logical.sceneEpoch,
    renderReplace: false,
  });
}

/**
 * Plan cross-map commit after target FieldPlan is validated.
 */
export function planCrossMapPortalCommit(input) {
  const {targetPlan,movementState,targetPortal,viewport,nextSceneEpoch}=input;
  const arrivalMovement = buildArrivalMovementState(
    targetPortal,
    targetPlan.footholdCollisionPlan,
    { facing: movementState.facing, mapEnvironment: targetPlan.mapEnvironment },
  );
  const targetProjection = projectAdventureMapFieldSceneFromPlan(targetPlan, viewport);
  const logical = planCrossMapPortalArrival(input,arrivalMovement);
  const cameraProjection = applyCameraToFieldState(
    logical.fieldState,
    viewport,
    targetPlan,
  );
  const epochRoot = applySceneEpochToRenderRoot(targetProjection.root, nextSceneEpoch);
  const renderRoot = projectInitialMovementRoot(
    epochRoot,
    cameraProjection.fieldState,
    cameraProjection.camera,
  );
  return Object.freeze({
    ok: true,
    crossMap: true,
    fieldState: cameraProjection.fieldState,
    movementState: arrivalMovement,
    camera: cameraProjection.camera,
    activePlan: targetPlan,
    projection: targetProjection,
    sceneEpoch: nextSceneEpoch,
    sceneRootKey: renderRoot.key,
    renderRoot,
    renderReplace: true,
  });
}

export function createPortalTravelIdle(sceneEpoch = 0) {
  return Object.freeze({
    phase: "idle",
    activeToken: 0,
    sceneEpoch,
    crossMap: false,
  });
}

export function nextPortalTravelToken(current) {
  return (current?.activeToken ?? 0) + 1;
}