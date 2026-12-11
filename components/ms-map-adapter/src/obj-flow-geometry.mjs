// CMS079 axes/rect differences; fixed GMS062 motion reference. The concrete
// field rectangle below is an explicit product adoption, not a CMS runtime dump.
import { referenceMotionOffset } from './back-layout.mjs';
export const OBJ_FLOW_POLICY = "obj-flow-reference-v1";
export const OBJ_FLOW_MAX_COPIES = 4096;

export function objRepeatBounds(footholds) {
  if (!Array.isArray(footholds) || !footholds.length) throw new TypeError("Obj flow needs field foothold bounds");
  const xs = footholds.flatMap(f => [Number(f.x1), Number(f.x2)]);
  const ys = footholds.flatMap(f => [Number(f.y1), Number(f.y2)]);
  if (![...xs, ...ys].every(Number.isFinite)) throw new TypeError("invalid Obj field bounds");
  const bounds = { left: Math.floor(Math.min(...xs)), top: Math.floor(Math.min(...ys)),
    right: Math.ceil(Math.max(...xs)), bottom: Math.ceil(Math.max(...ys)) };
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) throw new RangeError("empty Obj field bounds");
  return Object.freeze(bounds);
}

export function objFlowMotion(flow, rx, ry) {
  if (![1, 2, 3].includes(flow)) throw new TypeError("invalid Obj flow axes");
  const rate = Number((flow === 2 ? ry : rx) ?? 0);
  if (!Number.isInteger(rate) || Math.abs(rate) > 200) throw new RangeError("Obj flow rate exceeds reference budget");
  const duration = rate === 0 ? 0 : Math.trunc(20000 / Math.abs(rate));
  const initial = rate === 0 ? 0 : -Math.sign(rate) * 100;
  const speed = duration === 0 ? 0 : Math.sign(rate) * 100 / duration;
  return Object.freeze({ initialX: flow & 1 ? initial : 0, initialY: flow & 2 ? initial : 0,
    pixelsPerMsX: flow & 1 ? speed : 0, pixelsPerMsY: flow & 2 ? speed : 0 });
}

export function assertObjCopyBudget(layout) {
  const columns = layout.tileHorizontal ? Math.ceil((layout.canvasWidth + layout.frameWidth) / layout.tileStepX) + 1 : 1;
  const rows = layout.tileVertical ? Math.ceil((layout.canvasHeight + layout.frameHeight) / layout.tileStepY) + 1 : 1;
  if (!Number.isSafeInteger(columns * rows) || columns * rows > OBJ_FLOW_MAX_COPIES) throw new RangeError("Obj flow copy budget exceeded");
}

/** Visible copies only; unscaled source pixels, stable world anchors and phase. */
export function objFlowCopies(layout, frame, cameraX, cameraY, elapsedMs) {
  assertObjCopyBudget(layout);
  if (![cameraX, cameraY, elapsedMs].every(Number.isFinite) || elapsedMs < 0) throw new TypeError("invalid Obj flow sample");
  const { width, height, origin, flip } = frame;
  const left = flip ? origin[0] - width : -origin[0], top = -origin[1];
  const motion = layout.flowMotion;
  const phase = (initial, speed) => initial + referenceMotionOffset(speed, elapsedMs);
  const anchorX = layout.tileHorizontal
    ? layout.worldLeft + layout.anchorOffsetX - cameraX + phase(motion.initialX, motion.pixelsPerMsX)
    : layout.anchorOffsetX;
  const anchorY = layout.tileVertical
    ? layout.worldTop + layout.anchorOffsetY - cameraY + phase(motion.initialY, motion.pixelsPerMsY)
    : layout.anchorOffsetY;
  const range = (repeat, anchor, low, size, extent, step) => repeat
    ? [Math.floor((-anchor - low - size) / step) + 1, Math.ceil((extent - anchor - low) / step) - 1]
    : [0, 0];
  const [x0, x1] = range(layout.tileHorizontal, anchorX, left, width, layout.canvasWidth, layout.tileStepX);
  const [y0, y1] = range(layout.tileVertical, anchorY, top, height, layout.canvasHeight, layout.tileStepY);
  const copies = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    copies.push({ x: anchorX + (layout.tileHorizontal ? x * layout.tileStepX : 0) + left,
      y: anchorY + (layout.tileVertical ? y * layout.tileStepY : 0) + top });
  }
  if (copies.length > OBJ_FLOW_MAX_COPIES) throw new RangeError("Obj flow copy budget exceeded");
  return copies;
}
