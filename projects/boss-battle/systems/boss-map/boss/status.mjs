import {ailmentPolicy} from '../../../../../src/simulation/actor/ailments.mjs';
// This projection never advances the encounter. Updates use the same publication as the scene.
export function altarStatus(plan, state) {
  if (plan?.event.kind !== 'altar') return null;
  const {phase, stage, mobs} = state;
  if (phase === 'victory') return {phase, stage, elapsed: Math.floor(state.victoryAt / 1000)};
  if (phase === 'waiting') return {phase, stage};
  const hint = ailmentPolicy(state.ailments ?? [], state.time).canCleanse ? {cleanse: true} : {};
  if (!stage) {
    const arms = plan.slots.filter(s => s.part === 'arm');
    const count = mobs.length ? mobs.filter(m => m.part === 'arm' && m.hp > 0).length : arms.length;
    return {phase, stage, ...hint, count, total: arms.length};
  }
  const id = plan.event.cores[stage - 1];
  return {phase, stage, ...hint, hp: mobs.find(m => m.templateId === id).hp, maxHP: plan.templates[id].info.maxHP};
}
