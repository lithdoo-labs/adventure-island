import { layoutFrame, placeAnchoredLayers, compareDrawOrder, occludedLayers, avatarFrameTransform, avatarLayerRects } from "../../cms-actor/src/avatar-model.mjs";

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
  return avatarLayerRects(drawItems, avatarFrameTransform(frame, layout, facing));
}
