import {seekClipPresentation} from '../../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';
import {approachShip} from './motion.mjs';
import {stepMonster} from './combat.mjs';

export function createBoss(field) {
  if (!field.boss) return null;
  const state = {time: 0, seed: Math.floor(Math.random() * 4294967296), mobs: [], numbers: [], protectedUntil: 0, hits: 0};
  state.ship = approachShip(field.boss, state);
  return state;
}

// Stage all state, including random draws, before the host publishes any changes.
export function stepBoss(previous, field, actions, player) {
  const state = {...previous, time: previous.time + 20, numbers: previous.numbers.slice(),
    mobs: previous.mobs.map(m => ({...m}))};
  state.numbers.forEach((row, index) => {
    if (row && state.time - row.at >= 1000) state.numbers[index] = null;
  });
  state.ship = approachShip(field.boss, state);
  const {slots, info, x, y, spawnMs} = field.boss;
  if (previous.time < spawnMs && state.time >= spawnMs) {
    state.mobs = slots.map(({key}) => ({key, worldX: x, worldY: y, vx: 0, vy: 0, hp: info.maxHP, mp: info.maxMP,
      facing: 'left', action: 'fly', elapsedMs: 0, frameIndex: 0, readyAt: state.time + 2400, nextAttack: 0,
      body: null}));
    const {lt, rb} = field.boss.geometry.fly[0];
    for (const m of state.mobs) m.body = {left: x + lt[0], right: x + rb[0], top: y + lt[1], bottom: y + rb[1]};
  } else {
    for (const m of state.mobs) stepMonster(state, m, field, actions, player);
  }
  return state;
}

function position(x, y) {
  return {'world-x': String(Math.round(x)), 'world-y': String(Math.round(y))};
}

export function projectBoss(state, field, nodes, add, movement, previous) {
  const {slots, shipKey, numbers} = field.boss;
  const attrs = (key, set) => add({key, attrs: {set}});
  attrs(shipKey, {...position(state.ship.x, state.ship.y), visible: 'true', opacity: String(state.ship.opacity)});
  const hurt = state.time < state.protectedUntil && Math.floor((state.protectedUntil - state.time) / 100) % 2 === 0;
  attrs(field.player.nodeKey, {'body-tint': hurt ? '#ff8888' : '#ffffff'});
  slots.forEach(({key, bodyKey, effects}, index) => {
    const m = state.mobs[index];
    if (!m || m.retired) {
      attrs(key, {visible: 'false'});
      for (const id of Object.values(effects)) attrs(id, {visible: 'false'});
      return;
    }
    attrs(key, {...position(m.worldX, m.worldY), visible: 'true'});
    const clip = nodes.get(bodyKey).data.actions[m.action];
    const last = clip.frames.at(-1).durationMs;
    const fading = m.action === 'die1' && m.frameIndex === clip.frames.length - 1;
    const opacity = fading ? Math.round(255 * (1 - seekClipPresentation(clip, m.elapsedMs).elapsedWithinFrame / last)) : 255;
    attrs(bodyKey, {action: m.action, facing: m.facing, opacity: String(opacity),
      'frame-index': String(m.frameIndex), 'elapsed-ms': String(m.elapsedMs)});
    for (const [id, effectKey] of Object.entries(effects)) {
      const [action, kind] = id.split(':');
      const effect = nodes.get(effectKey).data.clip;
      const age = kind === 'ball' ? m.ball?.age : kind === 'hit'
        ? m.hit?.name === action ? state.time - m.hit.at : null
        : m.action === action ? m.elapsedMs : null;
      if (age == null || kind !== 'ball' && age >= effect.frames.reduce((sum, f) => sum + f.durationMs, 0)) {
        attrs(effectKey, {visible: 'false'});
        continue;
      }
      const target = kind === 'hit' ? movement : m;
      const pos = kind === 'ball' ? position(m.ball.x, m.ball.y) : position(target.worldX, target.worldY);
      const frame = seekClipPresentation(effect, age).frameIndex;
      attrs(effectKey, {...pos, visible: 'true', facing: kind === 'ball' ? m.ball.facing : m.facing,
        'frame-index': String(frame), 'elapsed-ms': String(age)});
    }
  });
  numbers.forEach((key, i) => {
    const row = state.numbers[i];
    if (!row || state.time - row.at >= 1000) { attrs(key, {visible: 'false'}); return; }
    attrs(key, {...position(row.x, row.y), visible: 'true', 'elapsed-ms': String(state.time - row.at)});
    if (row !== previous.numbers[i]) add({key, data: {set: row.data}});
  });
}
