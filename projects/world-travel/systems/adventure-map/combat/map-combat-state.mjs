/** World Travel's persistent combat fields. Per-tick outcomes and source candidates
 * are deliberately excluded; an uncommitted decision never becomes pursuit intent.
 */
import { CommittedState } from '../../../../../src/simulation/actor/committed-state.mjs';

function committedFields(result) {
  const { state, attack, ordinary, eventSequence, pursuitIntents,
    slow, stun, seal, applicationSequence, playerEffects } = result;
  return { state, attack, ordinary, eventSequence, pursuitIntents,
    slow, stun, seal, applicationSequence, playerEffects };
}

export function createMapCombatState({ incoming, attack, ordinary, eventSequence, controls }) {
  const { slow = null, stun = null, seal = null, applicationSequence = 0 } = controls ?? {};
  const state = new CommittedState({ state: incoming, attack, ordinary, eventSequence,
    pursuitIntents: [], slow, stun, seal, applicationSequence, playerEffects: controls?.arrivalEffects ?? [] });
  return Object.freeze({
    get current() { return state.value; },
    prepareTick: result => state.prepare(committedFields(result)),
    preparePatch: patch => state.prepare({ ...state.value, ...patch }),
    install: prepared => state.install(prepared),
  });
}
