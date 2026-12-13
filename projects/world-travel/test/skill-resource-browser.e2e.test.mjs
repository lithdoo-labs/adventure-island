import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");

test("real skill elements share prepared ImageBitmaps across instance removal and keep readiness tied to painting", { timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = []; page.on("pageerror", (error) => errors.push(error.message));
    await page.addScriptTag({ content: await readFile(new URL("../../../src/presentation/components/ms-skill-visual/browser/ms-skill-visual.browser.js", import.meta.url), "utf8") });
    const result = await page.evaluate(async () => {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
      canvas.getContext("2d").fillRect(0, 0, 1, 1);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const contentVersion = "sha256:" + "b".repeat(64);
      const frames = Array.from({ length: 87 }, (_, index) => ({ width: 1, height: 1,
        resource: { namespace: "resource.Skill", key: "frame/" + index, contentVersion } }));
      let reads = 0; const events = [];
      const client = { resource: async () => { reads++; return { bytes, mime: "image/png", contentVersion }; } };
      const context = { resources: client, emitCustomEvent: (...args) => events.push(args) };
      const wait = async (condition) => {
        const deadline = performance.now() + 5000;
        while (!condition()) { if (performance.now() > deadline) throw new Error("element did not become ready"); await new Promise((r) => setTimeout(r, 5)); }
      };
      const prep = document.createElement("ms-skill-resources");
      // Exercise data/context before connection, the inverse of the PWA projector order.
      prep.receiveRenderData({ resources: frames }); prep.receiveRenderContext(context); document.body.append(prep);
      await wait(() => prep.getAttribute("data-resource-state") === "ready");
      const before = { reads, cache: prep.diagnostics().cache, events: events.length };
      const clip = { sourceFacing: "left", playback: { mode: "loop" },
        frames: frames.map((frame) => ({ ...frame, origin: [0, 0], durationMs: 100 })) };
      for (let instance = 0; instance < 3; instance++) {
        const morph = document.createElement("ms-morph");
        for (const [key, value] of Object.entries({ action: "stand", facing: "left", "frame-index": "0", "elapsed-ms": "0", opacity: "255" })) morph.setAttribute(key, value);
        document.body.append(morph); morph.receiveRenderContext(context);
        morph.receiveRenderData({ actions: { stand: clip }, presentation: { bodyKey: "body" + instance, sceneEpoch: 0 } });
        await wait(() => morph.getAttribute("data-render-state") === "ready");
        morph.setAttribute("frame-index", "86"); await Promise.resolve();
        if (morph.getAttribute("data-render-state") !== "ready") throw new Error("prepared action became loading");
        morph.remove();
      }
      const after = { reads, cache: prep.diagnostics().cache, events: events.length };
      const owner = prep._lease.owner;
      prep.remove();
      return { before, after, released: owner.stats() };
    });
    assert.equal(result.before.events, 0, "preparation is not a painted body");
    assert.equal(result.before.cache.entries, 87);
    assert.equal(result.after.events, 3, "one body.ready per painted instance");
    assert.equal(result.after.reads, result.before.reads);
    assert.equal(result.after.cache.decodes, result.before.cache.decodes);
    assert.equal(result.after.cache.entries, 87);
    assert.equal(result.after.cache.leases, 1);
    assert.equal(result.released.entries, 0); assert.equal(result.released.bytes, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
