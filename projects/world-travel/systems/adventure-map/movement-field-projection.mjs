/** Product FieldState projection of LRSS-owned movement. */
export function applyMovementToFieldState(fieldState, movement) {
  const player = Object.freeze({
    ...fieldState.player,
    worldX: movement.worldX,
    worldY: movement.worldY,
    facing: movement.facing,
    locomotion: movement.locomotion,
    layer: movement.layer,
    zM: movement.platform,
  });
  const nextMovement = Object.freeze({
    mode: movement.mode,
    grounded: movement.grounded,
    velocityX: movement.velocityX,
    velocityY: movement.velocityY,
    contact: movement.contact,
    ropeContact: movement.ropeContact ?? null,
    tickIndex: movement.tickIndex,
    simulationTimeMs: movement.simulationTimeMs,
    fallLanding: movement.fallLanding ?? null,
    seat: movement.seat ?? null,
  });
  return Object.freeze({
    ...fieldState,
    player,
    movement: nextMovement,
  });
}
