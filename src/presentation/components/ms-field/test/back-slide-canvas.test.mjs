import assert from "node:assert/strict";
import test from "node:test";
import { BACK_PHASE_MARGIN_PX, chooseBackCanvas, chooseFieldCanvas } from "../src/elements.mjs";
import { FIELD_CANVAS_LIMITS } from "../src/limits.mjs";

test("only oversized device surfaces fall back to logical pixels at DPR 1–4", () => {
  for (const ratio of [1, 2, 3, 4]) {
    const edge = Math.floor(FIELD_CANVAS_LIMITS.maxCanvasWidth / ratio);
    assert.equal(chooseFieldCanvas(edge, edge, ratio).ratio, ratio);
    for (const [w, h] of [[1247, 340], [372, 1249], [1280, 720]]) {
      const surface = chooseBackCanvas({ canvasWidth: w, canvasHeight: h }, 1, 1, ratio);
      assert.equal(surface.ratio, 1);
      assert.deepEqual([surface.w, surface.h, surface.deviceW, surface.deviceH], [w, h, w, h]);
    }
    assert.equal(chooseFieldCanvas(315, 268, ratio).ratio, ratio);
  }
  for (const ratio of [NaN, Infinity, 0, -1, 5]) assert.equal(chooseFieldCanvas(800, 600, ratio), null);
  assert.equal(chooseBackCanvas(null, 2049, 340, 2), null);
  assert.equal(chooseBackCanvas(null, 800, 2049, 1), null);
});

test("scroll margins use the selected surface ratio, including after fallback", () => {
  const surface = chooseBackCanvas({
    canvasWidth: 1280, canvasHeight: 480, tileHorizontal: true, parallaxRx: -20,
  }, 1, 1, 2);
  assert.equal(surface.externalPhase, true);
  assert.equal(surface.ratio, 1);
  assert.equal(surface.deviceW, 1280 + 2 * BACK_PHASE_MARGIN_PX);
  assert.equal(surface.deviceH, 480);
});

test("large repeat spacing does not enlarge the backing canvas", () => {
  const layout = { canvasWidth: 800, canvasHeight: 600, tileHorizontal: true, tileVertical: true,
    parallaxRx: -20, parallaxRy: -20, kind: "tile-both" };
  assert.deepEqual(chooseBackCanvas({ ...layout, tileStepX: 50_000, tileStepY: 100_000 }, 800, 600, 1),
    chooseBackCanvas({ ...layout, tileStepX: 100, tileStepY: 100 }, 800, 600, 1));
});

test("a moving horizontal back gains 32px of slide margin on each side", () => {
  const chosen = chooseBackCanvas({
    canvasWidth: 640,
    canvasHeight: 220,
    tileHorizontal: true,
    tileVertical: false,
    parallaxRx: -20,
    kind: "tile-horizontal",
  }, 640, 220, 1.5);
  assert.equal(chosen.externalPhase, true);
  assert.equal(chosen.marginX, BACK_PHASE_MARGIN_PX);
  assert.equal(chosen.marginY, 0);
  assert.equal(chosen.w, 640 + BACK_PHASE_MARGIN_PX * 2);
  assert.equal(chosen.h, 220);
  assert.equal(chosen.deviceW, Math.round(chosen.w * 1.5));
  assert.ok(chosen.deviceW * chosen.deviceH <= FIELD_CANVAS_LIMITS.maxCanvasPixels);
});

test("a zero-rate tiled back stays on the viewport canvas", () => {
  const chosen = chooseBackCanvas({
    canvasWidth: 640,
    canvasHeight: 550,
    tileHorizontal: true,
    tileVertical: false,
    parallaxRx: 0,
    kind: "tile-horizontal",
  }, 640, 550, 1);
  assert.equal(chosen.externalPhase, false);
  assert.equal(chosen.w, 640);
  assert.equal(chosen.h, 550);
});

test("the 1028×720 water back slides by the short margin and stays under 900k", () => {
  const chosen = chooseBackCanvas({
    canvasWidth: 1028,
    canvasHeight: 720,
    frameWidth: 100,
    frameHeight: 99,
    tileStepX: 100,
    tileStepY: 99,
    tileHorizontal: true,
    tileVertical: true,
    parallaxRx: -20,
    parallaxRy: -20,
    kind: "tile-both",
  }, 1028, 720, 1);
  assert.equal(chosen.externalPhase, true);
  assert.equal(chosen.w, 1028 + BACK_PHASE_MARGIN_PX * 2);
  assert.equal(chosen.h, 720 + BACK_PHASE_MARGIN_PX * 2);
  assert.ok(chosen.w * chosen.h <= 900_000);
  assert.ok(chosen.deviceW * chosen.deviceH <= FIELD_CANVAS_LIMITS.maxCanvasPixels);
});

test("a slide buffer that would pass 900k keeps the viewport canvas", () => {
  const chosen = chooseBackCanvas({
    canvasWidth: 1000,
    canvasHeight: 900,
    tileHorizontal: true,
    tileVertical: true,
    parallaxRx: -20,
    parallaxRy: -20,
    kind: "tile-both",
  }, 1000, 900, 1);
  assert.equal(chosen.externalPhase, false);
  assert.equal(chosen.w, 1000);
  assert.equal(chosen.h, 900);
});

test("device-pixel overflow keeps the viewport canvas", () => {
  const chosen = chooseBackCanvas({
    canvasWidth: 480,
    canvasHeight: 200,
    tileHorizontal: true,
    tileVertical: false,
    parallaxRx: -40,
    kind: "tile-horizontal",
  }, 480, 200, 4);
  assert.equal(chosen.externalPhase, false);
  assert.equal(chosen.w, 480);
  assert.equal(chosen.deviceW, 1920);
  assert.ok(chosen.deviceW <= FIELD_CANVAS_LIMITS.maxCanvasWidth);
});
