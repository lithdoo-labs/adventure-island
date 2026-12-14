import {seekClipPresentation} from '../../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';
import {layoutDamageGlyphs} from '../../../../../src/presentation/components/ms-skill-visual/src/damage-number-layout.mjs';
import {fly, roll} from './motion.mjs';

const attackNames = ['attack1', 'attack2'];
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const duration = clip => clip.frames.reduce((sum, frame) => sum + frame.durationMs, 0);

function box(actor, {lt, rb}) {
  const {worldX: x, worldY: y, facing} = actor;
  return {left: x + (facing === 'left' ? lt[0] : -rb[0]), right: x + (facing === 'left' ? rb[0] : -lt[0]),
    top: y + lt[1], bottom: y + rb[1]};
}

function contact(state, mob, name) {
  if (state.time < state.protectedUntil) return;
  state.protectedUntil = state.time + 1500;
  state.hits++;
  if (name) mob.hit = {name, at: state.time};
}

function setAction(mob, action) {
  mob.action = action;
  mob.elapsedMs = 0;
  mob.frameIndex = 0;
  mob.vx = mob.vy = 0;
}

function readyFor(attack, m, player) {
  if (attack.type === 0) return overlaps(box(m, attack.range), player);
  const x = Math.max(player.left, Math.min(m.worldX, player.right));
  const y = Math.max(player.top, Math.min(m.worldY, player.bottom));
  return Math.hypot(x - m.worldX, y - m.worldY) <= attack.range.r;
}

function release(state, m, attack, player) {
  if (attack.type === 0) {
    if (readyFor(attack, m, player)) contact(state, m, m.action);
    return;
  }
  const [sx, sy] = attack.range.sp;
  const x = m.worldX + (m.facing === 'left' ? sx : -sx), y = m.worldY + sy;
  const dx = (player.left + player.right) / 2 - x, dy = (player.top + player.bottom) / 2 - y;
  const distance = Math.hypot(dx, dy) || 1;
  m.ball = {x, y, dx: dx / distance, dy: dy / distance, facing: m.facing, age: 0};
}

function stepBall(state, m, attack, player) {
  if (!m.ball) return;
  const ball = {...m.ball, age: m.ball.age + 20};
  const step = (attack.bulletSpeed ?? 240) * 0.02;
  ball.x += ball.dx * step;
  ball.y += ball.dy * step;
  if (ball.x >= player.left && ball.x <= player.right && ball.y >= player.top && ball.y <= player.bottom) {
    contact(state, m, 'attack1');
    m.ball = null;
  } else m.ball = step * ball.age / 20 >= attack.range.r ? null : ball;
}

export function stepMonster(state, m, field, actions, movement) {
  if (m.retired) return;
  const {info, attacks, geometry} = field.boss;
  const before = m.elapsedMs;
  m.elapsedMs += 20;
  if (!m.hp) {
    if (m.elapsedMs >= duration(actions.die1)) { m.retired = true; return; }
    m.frameIndex = seekClipPresentation(actions.die1, m.elapsedMs).frameIndex;
    return;
  }
  const prone = movement.locomotion === 'prone';
  const player = box(movement, prone ? {lt: [-46, -31], rb: [0, 0]} : {lt: [-22, -65], rb: [22, 0]});
  if ((state.time - field.boss.spawnMs) % 5000 === 0) {
    m.hp = Math.min(info.maxHP, m.hp + info.hpRecovery);
    m.mp = Math.min(info.maxMP, m.mp + info.mpRecovery);
  }
  stepBall(state, m, attacks.attack1, player);
  const attack = attacks[m.action];
  if (attack && before < attack.attackAfter && m.elapsedMs >= attack.attackAfter) release(state, m, attack, player);
  if (m.action !== 'fly' && m.elapsedMs >= duration(actions[m.action])) setAction(m, 'fly');
  if (m.action === 'fly') {
    fly(m, state, field, movement);
    if (state.time >= m.readyAt) {
      for (let i = 0; i < attackNames.length; i++) {
        const index = (m.nextAttack + i) % attackNames.length;
        const name = attackNames[index], candidate = attacks[name];
        if (m.mp < candidate.conMP || !readyFor(candidate, m, player)) continue;
        m.facing = movement.worldX < m.worldX ? 'left' : 'right';
        setAction(m, name);
        m.nextAttack = (index + 1) % attackNames.length;
        m.readyAt = state.time + 2400;
        m.mp -= candidate.conMP;
        break;
      }
    }
  }
  m.frameIndex = seekClipPresentation(actions[m.action], m.elapsedMs).frameIndex;
  const frame = geometry[m.action][m.frameIndex];
  m.previousBody = m.body;
  m.body = box(m, frame);
  if (info.bodyAttack && [frame, ...(frame.rect ?? [])].some(r => overlaps(box(m, r), player))) contact(state, m);
}

export function receivers(state, plan) {
  const {min, max} = plan.damage;
  return {receivers: state.mobs.filter(m => m.hp > 0).map(m => ({...m, active: true, alive: true, boss: true})),
    evaluate: () => min + roll(state, max - min + 1)};
}

export function settle(state, request, field) {
  const plan = field.boss;
  const stacks = [];
  for (const result of request.targets) {
    const index = state.mobs.findIndex(m => m.key === result.key);
    const m = state.mobs[index];
    if (!m?.hp || !result.hit) continue;
    const head = plan.geometry[m.action][m.frameIndex].head;
    const x = m.worldX + (m.facing === 'left' ? head[0] : -head[0]), y = m.worldY + head[1];
    const stack = [];
    result.damage.forEach((amount, line) => {
      const slot = index * 3 + line;
      const jitter = Array.from(String(amount), () => roll(state, 2));
      const data = layoutDamageGlyphs({kind: 'damage', amount, jitter, sceneEpoch: field.sceneEpoch,
        eventId: plan.numbers[slot] + ':' + request.serial}, plan.glyphs);
      state.numbers[slot] = {x, y: y - 40 * line, at: state.time, data};
      stack.push(state.numbers[slot]);
      m.hp = Math.max(0, m.hp - amount);
    });
    stacks.push(stack);
    if (!m.hp) {
      setAction(m, 'die1');
      m.ball = m.hit = null;
    } else if (result.damage.some(amount => amount >= plan.info.pushed)) setAction(m, 'hit1');
  }
  // Preserve each target's position, separating only overlapping digit columns.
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
