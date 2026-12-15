// Stable across the wind-up and the cast. A later cast of the same action gets a fresh serial.
export function coreAction(plan, mob) {
  const clips = plan.onDemand?.[mob.templateId];
  if (!clips || !mob.hp) return null;
  const casting = Object.hasOwn(clips, mob.action);
  const name = casting ? mob.action : mob.planned;
  if (!name) return null;
  return {name, casting, token: mob.key + ':' + name + ':' + (mob.castSerial + (casting ? 0 : 1))};
}

export function requestedAction(plan, state) {
  if (!plan?.onDemand || state?.phase !== 'core') return null;
  const id = plan.event.cores[state.stage - 1];
  const mob = state.mobs.find(m => m.templateId === id);
  const request = coreAction(plan, mob);
  return request && {...request, templateId: id};
}
