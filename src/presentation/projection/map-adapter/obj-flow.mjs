/**
 * Legacy flow=1 remains one animated sprite at the authored anchor. OpenMS's
 * Obj loader does not implement flow and is not an Obj motion reference.
 * The existing flow=1 adoption stays unchanged. flow=2/3 use the separately
 * stamped field-rectangle/GMS062 motion reference policy below.
 */
import { BACK_LAYOUT_LIMITS } from "./back-layout.mjs";
import { OBJ_FLOW_POLICY, objFlowMotion, assertObjCopyBudget } from "./obj-flow-geometry.mjs";

/** flow=1 is legacy; 2/3 opt into the explicit reference contract. */
export const SUPPORTED_OBJ_FLOW_VALUES = new Set([1, 2, 3]);

function positiveFinite(value, fallback, name) {
  const candidate = value ?? fallback;
  if (!Number.isFinite(candidate) || candidate <= 0) {
    throw new TypeError(`${name} must be finite and positive`);
  }
  return Math.ceil(candidate);
}

function assertCanvasSize(width, height) {
  if (width > BACK_LAYOUT_LIMITS.maxCanvasWidth
    || height > BACK_LAYOUT_LIMITS.maxCanvasHeight
    || width * height > BACK_LAYOUT_LIMITS.maxCanvasPixels) {
    throw new RangeError("obj flow layout exceeds field canvas budget");
  }
}

/**
 * @param {object} row Obj placement row
 * @returns {string|null} diagnostic message when flow is unsupported; null when the M7.5 slice may resolve
 */
export function objFlowUnsupportedMessage(row) {
  if (!Object.prototype.hasOwnProperty.call(row, "flow")) return null;
  const flow = Number(row.flow);
  if (flow === 0) return null;
  if (!SUPPORTED_OBJ_FLOW_VALUES.has(flow)) {
    return `obj flow mode ${flow} is not implemented`;
  }
  if (flow !== 1) {
    for (const key of ["rx", "ry"]) if (row[key] !== undefined && (!Number.isInteger(Number(row[key])) || Math.abs(Number(row[key])) > 200)) return `obj flow ${key} exceeds reference budget`;
    for (const key of ["cx", "cy"]) if (!Number.isSafeInteger(Number(row[key] ?? 0)) || Number(row[key] ?? 0) < 0 || Number(row[key] ?? 0) > 1_000_000) return `obj flow ${key} must be a bounded non-negative integer`;
    try { objFlowMotion(flow, row.rx, row.ry); } catch (error) { return error.message; }
    return null;
  }
  const rx = row.rx === undefined ? null : Number(row.rx);
  if (rx === null || !Number.isFinite(rx) || rx === 0) {
    return "obj flow horizontal scroll requires a non-zero rx";
  }
  return null;
}

export function objFlowViewAttrsForCamera(layout, cameraX, cameraY) {
  if (!layout || typeof layout !== "object") throw new TypeError("layout is required");
  if (!Number.isFinite(cameraX) || !Number.isFinite(cameraY)) {
    throw new TypeError("camera coordinates must be finite");
  }
  return Object.freeze({
    worldX: layout.pinToViewportX ? cameraX : layout.worldLeft,
    worldY: layout.pinToViewportY ? cameraY : layout.worldTop,
  });
}

/**
 * Anchor offsets recover authored (x,y) from the animation envelope. Legacy 1
 * returns one sprite; reference 2/3 return bounded repeating local surfaces.
 */
export function layoutObjFlowView({
  bounds,
  placement,
  frameWidth,
  frameHeight,
  anchorOffsetX,
  anchorOffsetY,
  cameraX = 0,
  cameraY = 0,
  viewport = { width: 800, height: 600 },
}) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) {
    throw new TypeError("obj flow layout requires finite bounds");
  }
  const flow = Number(placement.flow);
  if (!SUPPORTED_OBJ_FLOW_VALUES.has(flow)) throw new TypeError("obj flow layout requires a supported flow");
  const unsupported = objFlowUnsupportedMessage(placement);
  if (unsupported) throw new TypeError(unsupported);
  const sourceW = positiveFinite(frameWidth, null, "frameWidth");
  const sourceH = positiveFinite(frameHeight, null, "frameHeight");
  if (!Number.isFinite(anchorOffsetX) || !Number.isFinite(anchorOffsetY)) {
    throw new TypeError("obj flow layout requires finite anchor offsets");
  }
  assertCanvasSize(sourceW, sourceH);
  if (flow === 2 || flow === 3) {
    if (placement.policy !== OBJ_FLOW_POLICY) throw new TypeError("Obj flow reference policy required");
    const rect = placement.repeatBounds;
    if (!rect || ![rect.left, rect.top, rect.right, rect.bottom].every(Number.isSafeInteger)
      || rect.right <= rect.left || rect.bottom <= rect.top) throw new TypeError("Obj flow field rectangle required");
    const horizontal = Boolean(flow & 1), vertical = Boolean(flow & 2);
    const width = positiveFinite(viewport.width, null, "viewport width"), height = positiveFinite(viewport.height, null, "viewport height");
    const layout = Object.freeze({ kind: flow === 2 ? "flow-vertical" : "flow-both",
      worldLeft: bounds.x, worldTop: bounds.y, frameWidth: sourceW, frameHeight: sourceH,
      canvasWidth: horizontal ? width : sourceW, canvasHeight: vertical ? height : sourceH,
      viewportWidth: width, viewportHeight: height,
      tileHorizontal: horizontal, tileVertical: vertical, pinToViewportX: horizontal, pinToViewportY: vertical,
      tileStepX: horizontal ? Number(placement.cx) || rect.right - rect.left : 0,
      tileStepY: vertical ? Number(placement.cy) || rect.bottom - rect.top : 0,
      tileOriginX: 0, tileOriginY: 0, parallaxRx: null, parallaxRy: null, scroll: null,
      anchorOffsetX, anchorOffsetY, flowMotion: objFlowMotion(flow, placement.rx, placement.ry) });
    assertCanvasSize(layout.canvasWidth, layout.canvasHeight); assertObjCopyBudget(layout);
    return Object.freeze({ worldX: horizontal ? cameraX : bounds.x, worldY: vertical ? cameraY : bounds.y,
      canvasWidth: layout.canvasWidth, canvasHeight: layout.canvasHeight, layout });
  }
  return Object.freeze({
    worldX: bounds.x + anchorOffsetX,
    worldY: bounds.y + anchorOffsetY,
    canvasWidth: sourceW,
    canvasHeight: sourceH,
    layout: null,
  });
}
