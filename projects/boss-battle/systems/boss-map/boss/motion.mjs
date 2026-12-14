// The transaction owns its random state: retrying a failed publication replays the same draws.
export function roll(state, count) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(state.seed * count / 4294967296);
}

export function approachShip(plan, state) {
  const {x, y, f, tMove} = plan.ship;
  const duration = tMove * 1000;
  if (state.time <= duration) {
    const k = state.time / duration;
    return {x: x + (f ? -100 : 100) * (1 - k), y: y - 100 * (1 - k), opacity: Math.round(255 * k)};
  }
  // GMS062 004FDFC8: bias the direction at the 50/100px bands, don't clamp the step.
  let path = state.drift;
  if (!path || state.time >= path.end) {
    const step = (at, center, band) => {
      const distance = 20 + roll(state, 30);
      const direction = roll(state, 2) ? 1 : -1;
      return distance * (at <= center - band ? 1 : at >= center + band ? -1 : direction);
    };
    const fromX = path ? path.fromX + path.dx : x, fromY = path ? path.fromY + path.dy : y;
    const start = path?.end ?? duration;
    path = state.drift = {fromX, fromY, dx: step(fromX, x, 50), dy: step(fromY, y, 100),
      start, end: start + (10 + roll(state, 10)) * 100};
  }
  const k = (state.time - path.start) / (path.end - path.start);
  return {x: path.fromX + path.dx * k, y: path.fromY + path.dy * k, opacity: 255};
}

const bound = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const approach = (v, goal, change) => v + bound(goal - v, -change, change);

// OpenMS free-flight target offsets, intent bands and midpoint integration, sampled every 20ms.
export function fly(m, state, field, player) {
  const {flyForce, flySpeed, info} = field.boss;
  const {left, right, top, bottom} = field.root.data.bounds.sourceBounds;
  if (!m.goal || Math.abs(m.goal.x - m.worldX) < 11 && Math.abs(m.goal.y - m.worldY) < 11 ||
      Math.abs(player.worldX - m.goal.x) > 150 || Math.abs(player.worldY - m.goal.y) > 150) {
    m.goal = {x: Math.trunc(player.worldX) + roll(state, 240) - 120,
      y: Math.trunc(player.worldY) + roll(state, 80) - 40};
  }
  const dx = m.goal.x - m.worldX, dy = m.goal.y - m.worldY;
  const limit = flySpeed * (100 + info.flySpeed) / 100;
  const accel = flyForce / 100 * 0.02;
  const horizontal = Math.abs(dx) < 10 ? 0 : Math.sign(dx);
  const vx = approach(m.vx, horizontal * limit, horizontal ? accel : field.movementConfig.floatDrag1 / 100 * 0.02);
  if (dy <= -10) m.vy = -limit;
  const target = Math.abs(dy) < 10 ? limit * 0.3 : limit;
  const vy = approach(m.vy, target, target < limit && m.vy < target ? accel / 2 : accel);
  m.worldX = bound(m.worldX + (vx + m.vx) * 0.01, left, right);
  m.worldY = bound(m.worldY + (vy + m.vy) * 0.01, top, bottom);
  m.vx = vx;
  m.vy = vy;
  if (horizontal) m.facing = horizontal < 0 ? 'left' : 'right';
}
