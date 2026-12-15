import {seekClipPresentation} from '../../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';
import {coreAction} from './core-action.mjs';
import {encounterFor} from './encounter.mjs';
import {bodyElapsed, createMonster, stepMonster} from './combat.mjs';

export function createBoss(field) {
  if (!field.boss) return null;
  const state = {time: 0, seed: Math.floor(Math.random() * 4294967296), mobs: [], numbers: [], hits: 0};
  const {event} = field.boss;
  encounterFor(event).enter?.(event, state);
  return state;
}

// Stage all state, including random draws, before the host publishes any changes.
export function stepBoss(previous, field, nodes, player, target, readyAction = null) {
  const state = {...previous, time: previous.time + 20, numbers: previous.numbers.slice(),
    mobs: previous.mobs.map(m => ({...m}))};
  state.numbers.forEach((row, index) => {
    if (row?.next && state.time >= row.next.at) state.numbers[index] = row.next;
    else if (row && state.time - row.at >= 1000) state.numbers[index] = null;
  });
  const {event, slots, templates} = field.boss;
  const controller = encounterFor(event);
  const active = controller.advance(event, state);
  // Dead slots stay in place until the scene closes. Never recycle a retired slot on the next tick.
  if (active && !state.mobs.length) {
    state.mobs = slots.map(slot => createMonster(slot, templates[slot.templateId], state.time, event));
  } else {
    // Rotate only the opportunity to start an arm attack. Incoming priority stays in slot order.
    const start = state.nextArmIndex ?? 0;
    for (let offset = 0; offset < state.mobs.length; offset++) {
      const index = (start + offset) % state.mobs.length;
      const mob = state.mobs[index];
      const actions = nodes.get(slots[index].bodyKey).data.actions;
      const serial = mob.castSerial;
      const arm = event.kind === 'altar' && mob.part === 'arm';
      const request = coreAction(field.boss, mob);
      const canCast = request ? !request.casting && request.token === readyAction : !arm || state.time >= (state.armReadyAt ?? 0);
      stepMonster(state, mob, field, actions, player, target, canCast, request?.name);
      if (arm && mob.castSerial !== serial) {
        state.nextArmIndex = index + 1;
        state.armReadyAt = state.time + event.armCastIntervalMs;
      }
    }
  }
  controller.afterStep?.(field.boss, state);
  return state;
}

function position(x, y) {
  return {'world-x': String(Math.round(x)), 'world-y': String(Math.round(y))};
}

export function projectBoss(state, field, nodes, add, previous) {
  const {slots, event, numbers} = field.boss;
  const attrs = (key, set) => add({key, attrs: {set}});
  const backdrop = encounterFor(event).backdrop?.(state);
  if (backdrop) attrs(event.backdropKey, {...position(backdrop.x, backdrop.y), visible: 'true', opacity: String(backdrop.opacity)});
  slots.forEach(({key, bodyKey, effects}, index) => {
    const m = state.mobs[index];
    if (!m || m.hidden || m.retired) {
      attrs(key, {visible: 'false'});
      for (const id of Object.values(effects)) attrs(id, {visible: 'false'});
      return;
    }
    attrs(key, {...position(m.worldX, m.worldY), visible: 'true'});
    const base = nodes.get(bodyKey).data.actions;
    const deferred = field.boss.onDemand?.[m.templateId];
    const active = deferred?.[m.action];
    const prior = deferred?.[previous.mobs[index]?.action];
    if (active !== prior) {
      add({key: bodyKey, data: {set: {actions: active ? {[m.action]: active.body} : base}}});
    }
    const clip = active?.body ?? base[m.action];
    const last = clip.frames.at(-1).durationMs;
    const fading = m.action === 'die1' && m.frameIndex === clip.frames.length - 1 &&
      field.boss.templates[m.templateId].fadeDeath;
    const opacity = fading ? Math.round(255 * (1 - seekClipPresentation(clip, m.elapsedMs).elapsedWithinFrame / last)) : 255;
    attrs(bodyKey, {action: m.action, facing: m.facing, opacity: String(opacity),
      'frame-index': String(m.frameIndex), 'elapsed-ms': String(bodyElapsed(m, clip))});
    for (const [id, effectKey] of Object.entries(effects)) {
      const [action, kind, column] = id.split(':');
      const original = nodes.get(effectKey).data.clip;
      const dynamic = kind === 'effect' && deferred?.[action];
      const effect = dynamic && active === dynamic ? active.effect : original;
      if (dynamic && (active === dynamic) !== (prior === dynamic)) {
        add({key: effectKey, data: {set: {clip: effect}}});
        attrs(effectKey, {'frame-index': '0', 'elapsed-ms': '0'});
      }
      const age = kind === 'ball' ? (m.ball?.action === action ? m.ball.age : null) : kind === 'hit'
        ? m.hit?.name === action ? state.time - m.hit.at : null
        : m.action === action ? m.elapsedMs - (dynamic ? field.boss.templates[m.templateId].attacks[action].effectAfter : 0) : null;
      if (age == null || age < 0 || kind !== 'ball' && age >= effect.frames.reduce((sum, f) => sum + f.durationMs, 0)) {
        attrs(effectKey, {visible: 'false'});
        continue;
      }
      const target = kind === 'hit' ? m.hit : kind === 'warning' ? m.areas[column] : m;
      const pos = kind === 'ball' ? position(m.ball.x, m.ball.y) : position(target.worldX, target.worldY);
      const frame = seekClipPresentation(effect, age).frameIndex;
      attrs(effectKey, {...pos, visible: 'true', facing: kind === 'ball' ? m.ball.facing : target.facing ?? m.facing,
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
