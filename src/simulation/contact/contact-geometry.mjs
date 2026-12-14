/** Current-frame endpoint unions; intentionally not exact relative-motion CCD. */
import { validateContactRect, MAX_CONTACT_RECTS } from './contact-plan.mjs';
import { freezeDeep, list, number, oneOf, record, requireMob } from './mob-contract.mjs';

export function validateContactPoint(point) {
  record(point, ['worldX', 'worldY']);
  number(point.worldX, -1_000_000, 1_000_000); number(point.worldY, -1_000_000, 1_000_000);
}
export function validateContactMotion(motion) {
  record(motion, ['previous', 'current', 'discontinuous']);
  validateContactPoint(motion.previous); validateContactPoint(motion.current);
  oneOf(motion.discontinuous, [true, false]);
}
export function resetContactMotion(current) {
  validateContactPoint(current);
  return freezeDeep({ previous: { ...current }, current: { ...current }, discontinuous: true });
}
export function validateContactShape(frame) {
  oneOf(frame?.facing, ['left', 'right']);
  if (frame.mainRect !== null) validateContactRect(frame.mainRect);
  let prior = -1;
  for (const r of list(frame.contactRects, MAX_CONTACT_RECTS)) {
    record(r, ['index', 'left', 'top', 'right', 'bottom']); number(r.index, 0, 1_000_000, true);
    requireMob(r.index > prior, 'contact rectangle indices must be increasing'); prior = r.index;
    const { index, ...rect } = r; validateContactRect(rect);
  }
}
export function sweptContactRect(local, facing, motion) {
  oneOf(facing, ['left', 'right']); validateContactMotion(motion);
  if (local === null) return null;
  validateContactRect(local);
  const left = facing === 'right' ? -local.right : local.left;
  const right = facing === 'right' ? -local.left : local.right;
  const a = motion.discontinuous ? motion.current : motion.previous, b = motion.current;
  return { left: left + Math.min(a.worldX, b.worldX), right: right + Math.max(a.worldX, b.worldX),
    top: local.top + Math.min(a.worldY, b.worldY), bottom: local.bottom + Math.max(a.worldY, b.worldY) };
}
export function shrinkMobContactRect(rect) {
  if (rect === null) return null;
  const cx = Math.trunc((rect.left + rect.right) / 2), cy = Math.trunc((rect.top + rect.bottom) / 2);
  return { left: Math.min(rect.left + 25, cx - 1), right: Math.max(rect.right - 25, cx + 1),
    top: Math.min(rect.top + 30, cy - 1), bottom: Math.max(rect.bottom - 10, cy + 1) };
}
export function contactRectsIntersect(a, b) {
  return a !== null && b !== null && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
export function contactPairIntersection(playerFrame, playerMotion, mobFrame, mobMotion) {
  validateContactShape(playerFrame); validateContactShape(mobFrame);
  validateContactMotion(playerMotion); validateContactMotion(mobMotion);
  const player = sweptContactRect(playerFrame.mainRect, playerFrame.facing, playerMotion);
  if (player === null) return null;
  for (const { index, ...rect } of mobFrame.contactRects) {
    if (contactRectsIntersect(player, sweptContactRect(rect, mobFrame.facing, mobMotion))) return { kind: 'extra', index };
  }
  return contactRectsIntersect(player, shrinkMobContactRect(sweptContactRect(mobFrame.mainRect, mobFrame.facing, mobMotion)))
    ? { kind: 'main', index: null } : null;
}

/** Shared endpoint projection; validation remains at each original caller. */
export function contactWorldRect(local, facing, point) {
  return local === null ? null : { left: point.worldX + (facing === "right" ? -local.right : local.left),
    right: point.worldX + (facing === "right" ? -local.left : local.right), top: point.worldY + local.top, bottom: point.worldY + local.bottom };
}

export const ordinaryPointInside = (p,r) => r !== null && p.worldX > r.left && p.worldX < r.right && p.worldY > r.top && p.worldY < r.bottom;

/** Exact open rectangle slab interval, using CURRENT shape/facing and relative player translation. */
export function ordinaryRelativeSegmentIntersection(previous, current, player) {
  validateContactPoint(previous); validateContactPoint(current); validateContactShape(player.frame); validateContactMotion(player.motion);
  const r = player.frame.mainRect; if (r === null) return null;
  const right = player.frame.facing === 'right';
  const bounds = { left: right ? -r.right : r.left, right: right ? -r.left : r.right, top: r.top, bottom: r.bottom };
  const fromPlayer = player.motion.discontinuous ? player.motion.current : player.motion.previous;
  const a = { x: previous.worldX - fromPlayer.worldX, y: previous.worldY - fromPlayer.worldY };
  const b = { x: current.worldX - player.motion.current.worldX, y: current.worldY - player.motion.current.worldY };
  let enter = 0, exit = 1;
  for (const [axis,low,high] of [['x',bounds.left,bounds.right],['y',bounds.top,bounds.bottom]]) {
    const delta = b[axis] - a[axis];
    if (delta === 0) { if (a[axis] <= low || a[axis] >= high) return null; continue; }
    const first = (low - a[axis]) / delta, last = (high - a[axis]) / delta;
    enter = Math.max(enter, Math.min(first,last)); exit = Math.min(exit, Math.max(first,last));
    if (enter >= exit) return null;
  }
  if (exit <= 0 || enter >= 1) return null;
  const middle = (enter + exit) / 2;
  return { kind: 'ordinary-projectile', enter, exit,
    point: { worldX: previous.worldX + (current.worldX - previous.worldX) * middle,
      worldY: previous.worldY + (current.worldY - previous.worldY) * middle } };
}

export function ordinaryPlayerWorldRect(player) {
  return contactWorldRect(player.frame.mainRect, player.frame.facing, player.motion.current);
}
export function playerCenter(player, previous = null) {
  validateContactShape(player.frame); validateContactMotion(player.motion);
  const r = ordinaryPlayerWorldRect(player);
  return r ? { worldX: (r.left + r.right) / 2, worldY: (r.top + r.bottom) / 2 } : previous;
}
