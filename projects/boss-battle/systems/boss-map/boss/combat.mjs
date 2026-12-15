import {ordinaryPlayerWorldRect, ordinaryPointInside, ordinaryRelativeSegmentIntersection} from '../../../../../src/simulation/contact/contact-geometry.mjs';
import {seekClipPresentation} from '../../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';
import {layoutDamageGlyphs} from '../../../../../src/presentation/components/ms-skill-visual/src/damage-number-layout.mjs';
import {encounterFor} from './encounter.mjs';
import {fly, roll} from './motion.mjs';

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const duration = clip => clip.frames.reduce((sum, frame) => sum + frame.durationMs, 0);

function box(actor, {lt, rb}) {
  const {worldX: x, worldY: y, facing} = actor;
  return {left: x + (facing === 'left' ? lt[0] : -rb[0]), right: x + (facing === 'left' ? rb[0] : -lt[0]),
    top: y + lt[1], bottom: y + rb[1]};
}

export function createMonster(slot, template, time, event) {
  const {key, templateId, x, y} = slot;
  const {info, idle, geometry} = template;
  const mob = {key, templateId, part: slot.part, worldX: x, worldY: y, vx: 0, vy: 0,
    facing: 'left', action: idle, elapsedMs: 0, frameIndex: 0, spawnedAt: time,
    readyAt: time + 2400, nextAttack: 0, castSerial: 0};
  if (slot.part === 'core') {
    mob.locked = true;
    mob.hidden = templateId !== event.cores[0];
  } else {
    mob.hp = info.maxHP;
    mob.mp = info.maxMP;
  }
  mob.body = box(mob, geometry[idle][0]);
  return mob;
}

function impact(m, action, attack, intersection, castSerial = m.castSerial) {
  m.impact = {action, sourceType: attack.type, castSerial, intersection,
    sourcePoint: {worldX: m.worldX, worldY: m.worldY}};
}

function setAction(mob, action) {
  delete mob.areas;
  mob.action = action;
  mob.elapsedMs = 0;
  mob.frameIndex = 0;
  mob.vx = mob.vy = 0;
}

// Draw once per cast. Keep this stream independent from damage and digit jitter.
function selectAreas(state, attack) {
  const rng = {seed: state.areaSeed ?? state.seed};
  const pool = attack.ground.slice();
  const areas = Array.from({length: attack.range.attackCount}, () => pool.splice(roll(rng, pool.length), 1)[0]);
  state.areaSeed = rng.seed;
  return areas;
}

function readyFor(attack, m, player) {
  if (attack.type === 3) return true;
  if (attack.type === 1) {
    const {sp, r} = attack.range;
    const cx = m.worldX + sp[0], cy = m.worldY + sp[1];
    // Fixed-facing altar arms. Positive opens left, negative opens right in the trial mode.
    if (attack.radiusMode === 'directional' && (r > 0 ? player.left >= cx : player.right <= cx)) return false;
    const dx = Math.max(player.left - cx, 0, cx - player.right);
    const dy = Math.max(player.top - cy, 0, cy - player.bottom);
    return Math.hypot(dx, dy) < Math.abs(r);
  }
  if (attack.type === 0) return overlaps(box(m, attack.range), player);
  const x = Math.max(player.left, Math.min(m.worldX, player.right));
  const y = Math.max(player.top, Math.min(m.worldY, player.bottom));
  return Math.hypot(x - m.worldX, y - m.worldY) <= attack.range.r;
}

function release(m, attack, player) {
  if (attack.type === 3) {
    // Even when the player straddles two columns, the cast produces only one candidate.
    if (m.areas.some(area => overlaps(box({...area, facing: m.facing}, attack.range), player))) {
      impact(m, m.action, attack, {kind: 'ordinary-rectangle'});
    }
    return;
  }
  if (attack.type === 0 || attack.type === 1) {
    if (readyFor(attack, m, player)) {
      impact(m, m.action, attack, {kind: attack.type === 0 ? 'ordinary-rectangle' : 'ordinary-circle'});
    }
    return;
  }
  const [sx, sy] = attack.range.sp;
  const x = m.worldX + (m.facing === 'left' ? sx : -sx), y = m.worldY + sy;
  const dx = (player.left + player.right) / 2 - x, dy = (player.top + player.bottom) / 2 - y;
  const distance = Math.hypot(dx, dy) || 1;
  const point = {worldX: x, worldY: y};
  if (ordinaryPointInside(point, player)) {
    impact(m, m.action, attack, {kind: 'ordinary-projectile-birth', enter: 0, exit: 0, point});
    return;
  }
  if (!distance) return;
  m.ball = {x, y, action: m.action, castSerial: m.castSerial, dx: dx / distance, dy: dy / distance, facing: m.facing, age: 0};
}

function stepBall(m, attack, player) {
  if (!m.ball) return;
  const ball = {...m.ball, age: m.ball.age + 20};
  const step = (attack.bulletSpeed ?? 240) * 0.02;
  ball.x += ball.dx * step;
  ball.y += ball.dy * step;
  const intersection = ordinaryRelativeSegmentIntersection({worldX: m.ball.x, worldY: m.ball.y},
    {worldX: ball.x, worldY: ball.y}, player);
  if (intersection) {
    impact(m, ball.action, attack, intersection, ball.castSerial);
    m.ball = null;
  } else m.ball = step * ball.age / 20 >= attack.range.r ? null : ball;
}

export function stepMonster(state, m, field, actions, movement, target, canCast = true, preparedName) {
  if (m.retired || m.hidden) return;
  const {info, attacks, geometry, idle} = field.boss.templates[m.templateId];
  const clip = () => actions[m.action] ?? field.boss.onDemand[m.templateId][m.action].body;
  const before = m.elapsedMs;
  m.elapsedMs += 20;
  if (m.locked) {
    m.frameIndex = seekClipPresentation(actions[idle], m.elapsedMs).frameIndex;
    return;
  }
  if (!m.hp) {
    if (m.elapsedMs >= duration(actions.die1)) { m.retired = true; return; }
    m.frameIndex = seekClipPresentation(actions.die1, m.elapsedMs).frameIndex;
    return;
  }
  const player = ordinaryPlayerWorldRect(target);
  if ((state.time - m.spawnedAt) % 5000 === 0) {
    m.hp = Math.min(info.maxHP, m.hp + (info.hpRecovery ?? 0));
    m.mp = Math.min(info.maxMP, m.mp + (info.mpRecovery ?? 0));
  }
  if (m.ball) stepBall(m, attacks[m.ball.action], target);
  const attack = attacks[m.action];
  if (attack && (before < attack.attackAfter || before === 0) && m.elapsedMs >= attack.attackAfter) release(m, attack, player);
  if (m.action !== idle && m.elapsedMs >= duration(clip()) &&
      (!attack || m.elapsedMs >= Math.max(attack.attackAfter, attack.warningMs ?? 0))) setAction(m, idle);
  if (m.action === idle) {
    if (idle === 'fly') fly(m, state, field, movement, info);
    if (canCast && !m.ball && !m.impact && state.time >= m.readyAt) {
      const attackNames = Object.keys(attacks);
      for (let i = 0; i < attackNames.length; i++) {
        const index = (m.nextAttack + i) % attackNames.length;
        const name = attackNames[index], candidate = attacks[name];
        if (preparedName && preparedName !== name) continue;
        if (m.mp < (candidate.conMP ?? 0) || !readyFor(candidate, m, player)) continue;
        if (idle === 'fly') m.facing = movement.worldX < m.worldX ? 'left' : 'right';
        m.castFacing = m.facing;
        m.castSerial++;
        setAction(m, name);
        if (candidate.type === 3) m.areas = selectAreas(state, candidate);
        m.nextAttack = (index + 1) % attackNames.length;
        m.readyAt = state.time + (m.part === 'arm' ? field.boss.event.armCastIntervalMs : 2400);
        m.mp -= candidate.conMP ?? 0;
        break;
      }
    }
  }
  // Later cores finish their body clip before the strike. Keep the logical clock running.
  m.frameIndex = seekClipPresentation(clip(), bodyElapsed(m, clip())).frameIndex;
  const frame = geometry[m.action][m.frameIndex];
  m.previousBody = m.body;
  m.body = box(m, frame);
}

export function bodyElapsed(m, clip) {
  return m.areas ? Math.min(m.elapsedMs, duration(clip) - 1) : m.elapsedMs;
}

export function receivers(state, plan) {
  const {min, max} = plan.damage;
  return {receivers: state.mobs.filter(m => m.hp > 0).map(m => {
    const target = {...m, active: true, alive: true, boss: true};
    if (m.part === 'arm' || m.part === 'core') {
      // Each altar part is stationary. Test its current main and extra rectangles separately.
      const frame = plan.templates[m.templateId].geometry[m.action][m.frameIndex];
      target.hitBoxes = [frame, ...(frame.rect ?? [])].map(rect => box(m, rect));
    }
    return target;
  }),
    evaluate: () => min + roll(state, max - min + 1)};
}

export function settle(state, request, field) {
  const plan = field.boss;
  const stacks = [];
  for (const result of request.targets) {
    const index = state.mobs.findIndex(m => m.key === result.key);
    const m = state.mobs[index];
    if (!m?.hp || !result.hit) continue;
    const template = plan.templates[m.templateId];
    const head = template.geometry[m.action][m.frameIndex].head;
    const x = m.worldX + (m.facing === 'left' ? head[0] : -head[0]), y = m.worldY + head[1];
    const stack = [];
    result.damage.forEach((amount, line) => {
      const jitter = Array.from(String(amount), () => roll(state, 2));
      const data = layoutDamageGlyphs({kind: 'damage', amount, jitter, sceneEpoch: field.sceneEpoch,
        eventId: m.key + ':' + request.serial + ':' + line}, plan.glyphs);
      stack.push({x, y: y - 40 * line, at: state.time, data});
      m.hp = Math.max(0, m.hp - amount);
    });
    stacks.push(stack);
    if (!m.hp) {
      setAction(m, 'die1');
      m.ball = null;
      if (m.part === 'arm' || m.part === 'core') {
        m.impact = null;
        m.hit = null;
      }
    } else if (result.damage.some(amount => amount >= template.info.pushed && template.geometry.hit1)) setAction(m, 'hit1');
  }
  encounterFor(plan.event).afterDamage?.(state);
  displayDamage(state, plan, stacks);
  // Preserve each target's position, separating only overlapping digit columns.
  if (stacks.length > 2) separateStacks(stacks);
  if (stacks.length === 2) {
    const [left, right] = stacks.sort((a, b) => a[0].x - b[0].x);
    const half = stack => Math.ceil(Math.max(...stack.map(n => n.data.bounds.width)) / 2);
    const overlap = left[0].x + half(left) + 4 - (right[0].x - half(right));
    if (overlap > 0) {
      for (const n of left) n.x -= overlap / 2;
      for (const n of right) n.x += overlap / 2;
    }
  }
}

// Keep closely spaced part labels near their heads without moving an entire side of the boss.
function separateStacks(stacks) {
  const placed = [];
  for (const stack of stacks) {
    const x = stack[0].x;
    const half = Math.ceil(Math.max(...stack.map(n => n.data.bounds.width)) / 2);
    const top = stack.at(-1).y - 40, bottom = stack[0].y + 10;
    const neighbors = placed.filter(p => top < p.bottom && bottom > p.top);
    const choices = [x, ...neighbors.flatMap(p => [p.left - half - 4, p.right + half + 4])];
    const center = choices.sort((a, b) => Math.abs(a - x) - Math.abs(b - x))
      .find(c => neighbors.every(p => c + half + 4 <= p.left || c - half - 4 >= p.right));
    for (const row of stack) row.x = center;
    placed.push({left: center - half, right: center + half, top, bottom});
  }
}

// Only presentation is staggered. All damage lines have already settled in the same tick.
// Keep each target's lines together, including the third target of a three-line attack.
function displayDamage(state, plan, stacks) {
  if (!stacks.length) return;
  const lines = stacks[0].length;
  const capacity = Math.floor(plan.numbers.length / lines);
  if (!capacity) throw new RangeError('skill exceeds available damage lanes');
  const waves = Math.ceil(stacks.length / capacity);
  const interval = Math.ceil(1000 / waves / 20) * 20;
  const free = plan.numbers.map((_, i) => i).sort((a, b) =>
    (state.numbers[a]?.at ?? -Infinity) - (state.numbers[b]?.at ?? -Infinity));
  const tails = [];
  for (const [i, stack] of stacks.entries()) {
    const wave = Math.floor(i / capacity);
    for (const [line, row] of stack.entries()) {
      const lane = free[(i % capacity) * lines + line];
      row.at += wave * interval;
      if (wave) tails[lane].next = row;
      else state.numbers[lane] = row;
      tails[lane] = row;
    }
  }
}
