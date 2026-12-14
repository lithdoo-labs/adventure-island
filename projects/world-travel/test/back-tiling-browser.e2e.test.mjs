import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");

test("real Canvas preserves sky/water alpha and scaled periods through flip, motion and animation envelopes", { timeout: 60_000 }, async (t) => {
  const bundled = await build({ stdin: { contents: `
    export { paintBackTiles } from '../../src/presentation/components/ms-field/src/elements.mjs';
    export { layoutBackView } from '../../src/presentation/projection/map-adapter/back-layout.mjs';
  `, resolveDir: fileURLToPath(new URL("../", import.meta.url)) },
  bundle: true, format: "iife", globalName: "BackTest", write: false });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundled.outputFiles[0].text });
  const pngs = await Promise.all([1, 5].map(async (no) => (await readFile(new URL(
    `../content/[FSDB]adventure/[resource]Map/back/safetyIslandWest/back/${no}.png`, import.meta.url))).toString("base64")));
  const result = await page.evaluate(async (pngs) => {
    const images = await Promise.all(pngs.map(async (png) => {
      const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode(); return image;
    }));
    const cases = [];
    function verify(bitmap, { stepX, stepY = 0, flip = false, phase = 0, offset = [0, 0], envelope = [bitmap.width, bitmap.height], margin = 0, opacity = 255 }) {
      const width = 320 + margin * 2, height = stepY ? 240 : envelope[1];
      const make = () => { const c = document.createElement("canvas"); c.width = width; c.height = height; return c; };
      const actual = make(), expected = make();
      const ctx = actual.getContext("2d"), ref = expected.getContext("2d");
      ctx.imageSmoothingEnabled = ref.imageSmoothingEnabled = false;
      BackTest.paintBackTiles(ctx, bitmap, { source: { x: 0, y: 0, w: bitmap.width, h: bitmap.height } }, {
        frameWidth: envelope[0], frameHeight: envelope[1], canvasWidth: 320, canvasHeight: height,
        tileHorizontal: true, tileVertical: stepY > 0, tileStepX: stepX, tileStepY: stepY,
      }, { flip, opacity }, offset, 0, phase, null, 0, { x: margin, y: 0 });
      ref.globalAlpha = opacity / 255;
      // Independent infinite-grid oracle: retain full source pixels; position copies
      // by the reference period, including copies crossing the viewport's top/left.
      const firstX = Math.floor((-phase - margin - envelope[0]) / stepX);
      const firstY = stepY ? Math.floor(-envelope[1] / stepY) : 0;
      for (let iy = firstY; iy <= (stepY ? Math.ceil(height / stepY) : 0); iy++) {
        for (let ix = firstX; ix <= Math.ceil((width - phase) / stepX); ix++) {
          const x = phase + ix * stepX + offset[0] + margin, y = (stepY ? iy * stepY : 0) + offset[1];
          ref.save();
          ref.translate(x + (flip ? bitmap.width : 0), y);
          if (flip) ref.scale(-1, 1);
          ref.drawImage(bitmap, 0, 0); ref.restore();
        }
      }
      const a = ctx.getImageData(0, 0, width, height).data, b = ref.getImageData(0, 0, width, height).data;
      let differences = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differences++;
      cases.push({ stepX, stepY, flip, phase, margin, differences });
      return actual;
    }
    const sky = verify(images[0], { stepX: 15 });
    const alpha = sky.getContext("2d").getImageData(0, 94, sky.width, 1).data.filter((_, i) => i % 4 === 3);
    for (const bitmap of images) for (const flip of [false, true]) for (const phase of [0, -7, 13]) {
      verify(bitmap, { stepX: bitmap.width, flip, phase, margin: 32 });
    }
    const scaled = document.createElement("canvas"); scaled.width = 80; scaled.height = 60;
    const s = scaled.getContext("2d"); s.fillStyle = "rgba(70,100,200,0.5)"; s.fillRect(0, 0, 80, 60);
    const layout = BackTest.layoutBackView({ type: 3, bounds: { x: 0, y: 0 }, placement: { cx: 0, cy: 0 },
      frameWidth: 100, frameHeight: 80, repeatFrameWidth: 80, repeatFrameHeight: 60, canvasScale: 2 });
    for (const flip of [false, true]) for (const phase of [0, -7, 13]) {
      verify(scaled, { stepX: layout.layout.tileStepX, stepY: layout.layout.tileStepY, flip, phase,
        envelope: [100, 80], offset: [10, 9], margin: 32, opacity: 128 });
    }
    // Non-integer presentation scale applies to the assembled canvas, not each copy.
    for (const scale of [1, 1.25, 1.5]) {
      const output = document.createElement("canvas"); output.width = Math.round(320 * scale); output.height = 377;
      const c = output.getContext("2d"); c.imageSmoothingEnabled = false;
      c.drawImage(sky, 0, 0, output.width, 377);
      const row = c.getImageData(0, 94, output.width, 1).data;
      cases.push({ presentationScale: scale, differences: [...row].filter((v, i) => i % 4 === 3 && v !== 97).length });
    }
    return { cases, skyAlpha: [...new Set(alpha)], periods: [layout.layout.tileStepX, layout.layout.tileStepY] };
  }, pngs);
  assert.deepEqual(result.skyAlpha, [97], "seams must have the original single-composite alpha");
  assert.deepEqual(result.periods, [77, 57]);
  assert.deepEqual(result.cases.filter((item) => item.differences), [], JSON.stringify(result.cases));
  console.log(JSON.stringify({ pixelCases: result.cases.length, skyAlpha: result.skyAlpha, periods: result.periods }));
});
