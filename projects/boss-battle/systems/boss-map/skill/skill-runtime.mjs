import {lockTargets,resolveTargets} from './attack-targets.mjs';
import {startRush} from './rush-motion.mjs';
import {PlayerSkillRegistry} from '../../../../../src/simulation/skills/skill-registry.mjs';
import {advanceActionState} from '../../../../../src/simulation/execution/action-state.mjs';

// See research/skills/BB2.3-REFERENCE-RUNTIME.md for sources and open CMS079 questions.
export function skillRegistry(set) {
  const registry = new PlayerSkillRegistry();
  for (const definition of Object.values(set.definitions)) registry.register(definition);
  return registry;
}

export function initialSkills() {
  return {activeCast: null, effects: [], serial: 0, rush: null, rushReadyMs: 0, selfStunMs: 0};
}

export function admitSkill(state, skill, movement, fieldLimit, receivers) {
  if (state.activeCast || state.selfStunMs > 0 || movement.mode === 'climb') return state;
  if (skill.id === '1311006' && !movement.grounded) return state;
  if (skill.id === '1321003' && (!movement.grounded || (fieldLimit & 2) ||
      movement.simulationTimeMs < state.rushReadyMs)) return state;
  // HP and MP are unrestricted in Boss Battle, including the Roar threshold.
  const serial = state.serial + 1;
  const facing = movement.facing;
  const activeCast = {skill, elapsedMs: 0, body: skill.body, facing, released: false};
  // Lock without rolling damage or starting a reaction. Immunity and life are checked again at release.
  const request = release(activeCast, movement, serial, null, movement.simulationTimeMs);
  activeCast.origin = {worldX: movement.worldX, worldY: movement.worldY};
  if (receivers) activeCast.locked = lockTargets(request, receivers);
  return {...state, serial, activeCast, selfStunMs: skill.id === '1311006' ? skill.level.y * 1000 : 0,
    effects: [...state.effects, {id: skill.id, facing, elapsedMs: 0, endMs: skill.effectEndMs}]};
}

function release(cast, movement, serial, epoch, tickStart) {
  const {id, level, area, nodes} = cast.skill;
  const {worldX: x, worldY: y} = movement;
  const left = cast.facing === 'left';
  const [l, t] = area.lt, [r, b] = area.rb;
  return {id, serial, epoch, originX: x, originY: y, range: Math.abs(l), facing: cast.facing, atMs: tickStart + nodes[0].atMs - cast.elapsedMs,
    rect: {left: x + (left ? l : -r), right: x + (left ? r : -l), top: y + t, bottom: y + b},
    damagePercent: level.damage, maxTargets: level.mobCount, lines: level.attackCount ?? 1};
}

// One release describes an attack request, never a fabricated hit or damage result.
export function stepSkills(state, movement, epoch, delta, requests, combat) {
  if (state.selfStunMs > 0) state = {...state, selfStunMs: Math.max(0,state.selfStunMs - delta)};
  if (!state.activeCast && !state.effects.length) return state;
  const cast = state.activeCast && {...state.activeCast};
  if (cast && !cast.released && cast.elapsedMs + delta >= cast.skill.nodes[0].atMs) {
    const request = release(cast, cast.origin ?? movement, state.serial, epoch, movement.simulationTimeMs);
    const targets = combat ? resolveTargets(request, combat.receivers, combat.evaluate, cast.locked) : [];
    requests.push({...request, targets});
    if (request.id === '1321003' && targets.some(t => t.hit)) {
      state = {...state, rush: startRush(request), rushReadyMs: request.atMs + 1770};
    }
    cast.released = true;
  }
  const body = advanceActionState({activeCast: cast, locomotionElapsedMs: 0}, delta);
  const effects = state.effects.map(effect => ({...effect, elapsedMs: effect.elapsedMs + delta}))
    .filter(effect => effect.elapsedMs < effect.endMs);
  return {...state, activeCast: body.activeCast, effects, remainder: body.locomotionElapsedMs};
}
