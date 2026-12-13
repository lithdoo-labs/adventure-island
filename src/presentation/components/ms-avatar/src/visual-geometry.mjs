import { layoutFrame, placeAnchoredLayers, compareDrawOrder, occludedLayers, rotatePoint } from "../../cms-actor/src/avatar-model.mjs";
import { shouldMirrorAvatar } from "./compose-internal-plan.mjs";

/** Shared by actual paint and business visual-top derivation. */
export function avatarVisualItems(frame, zOrder, expressionLayers = []) {
    const layout = layoutFrame(frame, zOrder, 0, 0);
    const base = { x: frame.move?.[0] ?? 0, y: frame.move?.[1] ?? 0 };
    const placedExpression = expressionLayers.length
      ? placeAnchoredLayers(expressionLayers, layout.anchors, base)
      : { positioned: [], skipped: [] };
    for (const item of placedExpression.positioned) item.index += frame.layers.length;
    const orderIndex = new Map(zOrder.map((z, index) => [z, index]));
    const positioned = [...layout.positioned, ...placedExpression.positioned].sort((a, b) => compareDrawOrder(a, b, orderIndex));
    const hidden = occludedLayers(positioned, zOrder);
    return {layout, positioned: positioned.filter(item => !hidden.has(item.layer)),
      skipped: [...layout.skipped,...placedExpression.skipped]};
}
export function avatarVisualRects(frame, layout, drawItems, facing) {
  const mirrorPivotX = frame.move?.[0] ?? 0;
  const mirror = shouldMirrorAvatar(facing,frame.flip);
    const bodyItem = layout.positioned.find((item) => item.layer.id === "body") ?? layout.positioned[0];
    const originX = bodyItem?.originX ?? mirrorPivotX;
    const originY = bodyItem?.originY ?? (frame.move?.[1] ?? 0);
    const rotate = frame.rotate;
    return drawItems.map((item) => {
      const corners = [
        [item.left, item.top],
        [item.left + item.width, item.top],
        [item.left + item.width, item.top + item.height],
        [item.left, item.top + item.height],
      ].map(([x, y]) => rotate ? rotatePoint(x, y, originX, originY, rotate) : [x, y]);
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const [x, y] of corners) {
        const mirroredX = mirror ? (2 * mirrorPivotX - x) : x;
        if (mirroredX < left) left = mirroredX;
        if (mirroredX > right) right = mirroredX;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      return { left, right, top, bottom };
    });
}
