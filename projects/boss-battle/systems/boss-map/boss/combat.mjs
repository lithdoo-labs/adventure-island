import {ordinaryPlayerWorldRect, ordinaryPointInside, ordinaryRelativeSegmentIntersection} from '../../../../../src/simulation/contact/contact-geometry.mjs';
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

function impact(m, action, attack, intersection, castSerial = m.castSerial) {
  m.impact = {action, sourceType: attack.type, castSerial, intersection,
    sourcePoint: {worldX: m.worldX, worldY: m.worldY}};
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

function release(m, attack, player) {
  if (attack.type === 0) {
    if (readyFor(attack, m, player)) impact(m, m.action, attack, {kind: 'ordinary-rectangle'});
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
  m.ball = {x, y, castSerial: m.castSerial, dx: dx / distance, dy: dy / distance, facing: m.facing, age: 0};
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
    impact(m, 'attack1', attack, intersection, ball.castSerial);
    m.ball = null;
  } else m.ball = step * ball.age / 20 >= attack.range.r ? null : ball;
}

export function stepMonster(state, m, field, actions, movement, target) {
  if (m.retired) return;
  const {info, attacks, geometry} = field.boss;
  const before = m.elapsedMs;
  m.elapsedMs += 20;
  if (!m.hp) {
    if (m.elapsedMs >= duration(actions.die1)) { m.retired = true; return; }
    m.frameIndex = seekClipPresentation(actions.die1, m.elapsedMs).frameIndex;
    return;
  }
  const player = ordinaryPlayerWorldRect(target);
  if ((state.time - field.boss.spawnMs) % 5000 === 0) {
    m.hp = Math.min(info.maxHP, m.hp + info.hpRecovery);
    m.mp = Math.min(info.maxMP, m.mp + info.mpRecovery);
  }
  stepBall(m, attacks.attack1, target);
  const attack = attacks[m.action];
  if (attack && before < attack.attackAfter && m.elapsedMs >= attack.attackAfter) release(m, attack, player);
  if (m.action !== 'fly' && m.elapsedMs >= duration(actions[m.action])) setAction(m, 'fly');
  if (m.action === 'fly') {
    fly(m, state, field, movement);
    if (!m.ball && !m.impact && state.time >= m.readyAt) {
      for (let i = 0; i < attackNames.length; i++) {
        const index = (m.nextAttack + i) % attackNames.length;
        const name = attackNames[index], candidate = attacks[name];
        if (m.mp < candidate.conMP || !readyFor(candidate, m, player)) continue;
        m.facing = movement.worldX < m.worldX ? 'left' : 'right';
        m.castFacing = m.facing;
        m.castSerial++;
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
      m.ball = null;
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
