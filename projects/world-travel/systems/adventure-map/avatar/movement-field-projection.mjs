/** CMS079 0x9BC622 sets M+0x18 from arg1 (1 for the local user).
 * The static map seed has no active controller, including on a map change. */
export function projectLocalPlayer(player, movement) {
  return Object.freeze({
    ...player,
    controllerFlag: 1,
    worldX: movement.worldX,
    worldY: movement.worldY,
    facing: movement.facing,
    locomotion: movement.locomotion,
    layer: movement.layer,
    zM: movement.platform,
  });
}

/** Product FieldState projection of LRSS-owned movement. */
export function applyMovementToFieldState(fieldState, movement) {
  const player = projectLocalPlayer(fieldState.player, movement);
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
