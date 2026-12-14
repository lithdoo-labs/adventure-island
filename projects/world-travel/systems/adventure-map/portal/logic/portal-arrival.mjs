import { projectLocalPlayer } from "../../avatar/movement-field-projection.mjs";

export { PORTAL_ARRIVAL_Y_OFFSET, arrivalPositionFromPortal, buildArrivalMovementState } from "../../../../../../src/simulation/map/portal.mjs";

export function portalTravelFieldPatch(fieldState, movementState, portalTravelPatch) {
  const player = projectLocalPlayer(fieldState.player, movementState);
  const movement = Object.freeze({
    mode: movementState.mode,
    grounded: movementState.grounded,
    velocityX: 0,
    velocityY: 0,
    contact: movementState.contact,
    tickIndex: movementState.tickIndex,
    simulationTimeMs: movementState.simulationTimeMs,
  });
  return Object.freeze({
    ...fieldState,
    player,
    movement,
    portalTravel: Object.freeze({
      ...fieldState.portalTravel,
      ...portalTravelPatch,
    }),
  });
}
