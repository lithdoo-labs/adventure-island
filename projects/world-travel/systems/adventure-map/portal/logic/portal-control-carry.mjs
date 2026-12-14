import {actionDuration} from '../../../../../../src/simulation/execution/action-state.mjs';
/** Original control carry at cross-map arrival; no new control or duration rule. */
export function carryPortalControls(carried,banish) {
  if (banish) {
    const affected=banish.clips.affected;
    const sequence=carried.applicationSequence+1;
    return {...carried,applicationSequence:sequence,arrivalEffects:[{family:'banish',affected,elapsedMs:0,
      applicationSequence:sequence,remainingMs:actionDuration(affected)}]};
  }
  return carried;
}
