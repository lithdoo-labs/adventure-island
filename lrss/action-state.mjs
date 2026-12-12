/** Advance the active action and return unused time to locomotion. No clock,
 * body definitions, renderer, skill policy or business execution cancellation.
 * The compatibility carrier has activeCast/locomotionElapsedMs; payload is opaque.
 */
export function advanceActionState(state, delta, climbStep = 0, climbing = false) {
  if (state.activeCast) {
    const cast = state.activeCast;
    const consumedByBody = Math.min(delta, Math.max(0, cast.body.durationMs - cast.elapsedMs));
    cast.elapsedMs += delta;
    if (cast.elapsedMs >= cast.body.durationMs) {
      state.activeCast = null;
      state.locomotionElapsedMs = 0;
      const remainder = delta - consumedByBody;
      if (!climbing && remainder > 0) state.locomotionElapsedMs += remainder;
    }
  } else if (climbing) {
    state.locomotionElapsedMs += climbStep;
  } else {
    state.locomotionElapsedMs += delta;
  }
  return state;
}

/** Sum an admitted action's timing frames; the definition adapter validates them. */
export const actionDuration = action => action.frames.reduce((sum, frame) => sum + frame.durationMs, 0);
