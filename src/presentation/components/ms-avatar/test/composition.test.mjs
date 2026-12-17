import assert from "node:assert/strict";
import test from "node:test";
import { layoutFrame, occludedLayers } from "../../cms-actor/src/avatar-model.mjs";
import { composeCatalogPaintPlan, composeInternalPaintPlan, shouldMirrorAvatar } from "../src/compose-internal-plan.mjs";
import { validateAvatarRenderData, validateMsActionData } from "../src/avatar-render-data.mjs";
import { stagePaintRatio } from "../src/ms-avatar.mjs";
import { avatarVisualItems, avatarVisualRects } from "../src/visual-geometry.mjs";

const version = `sha256:${"1".repeat(64)}`;
const zOrder = ["hair", "face", "head", "body"];
const parent = validateAvatarRenderData({
  appearance: { zOrder },
  sprites: {
    pages: {
      body: { resource: { namespace: "resource.Avatar", key: "synthetic/body", contentVersion: version }, width: 27, height: 32 },
      head: { resource: { namespace: "resource.Avatar", key: "synthetic/head", contentVersion: version }, width: 24, height: 24 },
      face: { resource: { namespace: "resource.Avatar", key: "synthetic/face", contentVersion: version }, width: 12, height: 10 },
      hair: { resource: { namespace: "resource.Avatar", key: "synthetic/hair", contentVersion: version }, width: 24, height: 18 },
    },
    items: {
      body: { page: "body", source: { x: 0, y: 0, w: 27, h: 32 } },
      head: { page: "head", source: { x: 0, y: 0, w: 24, h: 24 } },
      face: { page: "face", source: { x: 0, y: 0, w: 12, h: 10 } },
      hair: { page: "hair", source: { x: 0, y: 0, w: 24, h: 18 } },
    },
  },
  expressions: { default: { frames: [{ durationMs: 0, layers: [] }] } },
});

const clipData = validateMsActionData({
  clip: {
    playback: { mode: "loop" },
    frames: [{
      durationMs: 180,
      layers: [
        { id: "body", sprite: "body", z: "body", origin: [19, 32], anchors: { neck: [-4, -32] } },
        { id: "head", sprite: "head", z: "head", origin: [12, 12], anchors: { neck: [-4, -10], brow: [0, -7] } },
        { id: "face", sprite: "face", z: "face", origin: [6, 5], anchors: { brow: [0, -5] } },
        { id: "hair", sprite: "hair", z: "hair", origin: [12, 9], anchors: { brow: [0, -8] } },
      ],
    }],
  },
}, zOrder, parent.sprites.items);

test("catalog bodies reuse only matching atlas and clip layers, with independent expression state", () => {
  const clips = { walk1: clipData.clip };
  const first = composeCatalogPaintPlan(parent, clips);
  const next = composeCatalogPaintPlan(parent, clips);
  assert.equal(first.actions.walk1, next.actions.walk1);
  assert.notEqual(first.expression, next.expression);
  assert.notEqual(first.actions.walk1, composeCatalogPaintPlan(structuredClone(parent), clips).actions.walk1);
  assert.notEqual(first.actions.walk1, composeCatalogPaintPlan(parent, structuredClone(clips)).actions.walk1);
  assert.deepEqual(next, composeInternalPaintPlan(parent, clips));
});

test("normalized paper-doll data preserves anchor placement and back-to-front z order", () => {
  const plan = composeInternalPaintPlan(parent, { walk1: clipData.clip });
  const layout = layoutFrame(plan.actions.walk1.frames[0], plan.zOrder);
  assert.deepEqual(layout.skipped, []);
  assert.deepEqual(layout.positioned.map(({ layer, originX, originY }) => [layer.id, originX, originY]), [
    ["body", 0, 0],
    ["head", 0, -22],
    ["face", 0, -24],
    ["hair", 0, -21],
  ]);
  assert.deepEqual(layout.drawOrder.map((item) => item.layer.id), ["body", "head", "face", "hair"]);
});

test("slot priority and facing/frame flip retain CMS079 composition semantics", () => {
  const low = { id: "low", z: "body", priority: 1, tag: ["pants"] };
  const high = { id: "high", z: "head", priority: 2, tag: ["pants"] };
  const hidden = occludedLayers([{ layer: low, index: 0 }, { layer: high, index: 1 }], zOrder);
  assert.equal(hidden.has(low), true);
  assert.equal(hidden.has(high), false);
  assert.equal(shouldMirrorAvatar("right", false), true);
  assert.equal(shouldMirrorAvatar("left", false), false);
  assert.equal(shouldMirrorAvatar("right", true), false);
  assert.equal(shouldMirrorAvatar("left", true), true);
});

test("each moved pose mirrors around the feet, including rotations and frame flips", () => {
  // An asymmetric body spans [-1,3] x [-3,0] before the authored transform.
  const body = { id: "body", z: "body", width: 4, height: 3, origin: [1, 3] };
  for (const [name, move, rotate, flip, left, top, right, bottom] of [
    ["somersault/1", [35, 0], 0, false, 34, -3, 38, 0],
    ["somersault/2", [-10, -8], 0, false, -11, -11, -7, -8],
    ["somersault/3", [-30, -112], 180, false, -33, -112, -29, -109],
    ["somersault/4", [-13, -115], 180, false, -16, -115, -12, -112],
    ["somersault/5", [-7, -111], 180, false, -10, -111, -6, -108],
    ["somersault/6", [35, -84], 270, false, 32, -87, 35, -83],
    ["somersault/7", [35, 0], 0, false, 34, -3, 38, 0],
    ["dragonstrike/3", [-7, -35], 0, true, -10, -38, -6, -35],
    ["tripleSwing/2", [31, -45], 90, true, -34, -46, -31, -42],
  ]) {
    const frame = { layers: [body], move, rotate, flip };
    const { layout, positioned } = avatarVisualItems(frame, ["body"]);
    assert.deepEqual(avatarVisualRects(frame, layout, positioned, "left"),
      [{ left, top, right, bottom }], name + " left");
    assert.deepEqual(avatarVisualRects(frame, layout, positioned, "right"),
      [{ left: -right, top, right: -left, bottom }], name + " right");
  }
});

test("the avatar backing follows the logical grid when the stage scale is fractional", () => {
  const previous = globalThis.devicePixelRatio;
  globalThis.devicePixelRatio = 1.25;
  try {
    const fractional = {
      closest() {
        return { diagnostics: () => ({ scaleX: 1.3723536737235367, scaleY: 1.3723536737235367 }) };
      },
    };
    const aligned = {
      closest() {
        return { diagnostics: () => ({ scaleX: 1.6, scaleY: 1.6 }) };
      },
    };
    assert.deepEqual(stagePaintRatio(fractional), { ratio: 1, smooth: true });
    assert.deepEqual(stagePaintRatio(aligned), { ratio: 2, smooth: false });
    assert.deepEqual(stagePaintRatio({ closest() { return null; } }), { ratio: 1.25, smooth: false });
  } finally {
    if (previous === undefined) delete globalThis.devicePixelRatio;
    else globalThis.devicePixelRatio = previous;
  }
});
