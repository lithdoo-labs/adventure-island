import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "esbuild";
import { startFieldServer } from "../../../src/presentation/components/ms-field/test/harness.mjs";

const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");

test("WebProjector preserves retained canvases through capacity growth, effect removal and depth changes", { timeout: 30000 }, async (t) => {
  const server = await startFieldServer({ index: new Map(), scriptBytes: new Uint8Array() });
  t.after(() => server.close());
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.origin);
  // Capture lifecycle at registration, before the browser snapshots callbacks.
  await page.evaluate(() => {
    window.lifecycle = new WeakMap();
    const define = customElements.define.bind(customElements);
    customElements.define = (name, Constructor, options) => define(name, class extends Constructor {
      connectedCallback() {
        const counts = window.lifecycle.get(this) ?? { connects: 0, disconnects: 0, draws: 0 };
        window.lifecycle.set(this, counts); counts.connects++; super.connectedCallback?.();
      }
      disconnectedCallback() { window.lifecycle.get(this).disconnects++; super.disconnectedCallback?.(); }
    }, options);
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      const host = this.canvas.getRootNode().host, counts = window.lifecycle.get(host);
      if (counts) counts.draws++;
      return draw.apply(this, args);
    };

  });
  for (const name of ["ms-field", "ms-skill-visual", "ms-mob"]) await page.addScriptTag({ content: await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`, import.meta.url), "utf8") });
  const bundle = await build({ stdin: { contents: 'export * from "./systems/adventure-map/presentation/field/world-rank-plan.mjs"; export * from "../../src/content/map/world-order.mjs";', resolveDir: process.cwd() }, bundle: true, write: false, format: "iife", globalName: "Depth" });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(async () => {
    const { WebProjector } = await import("/packages/renderer/dist/internal/web-projector.js");
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
    canvas.getContext("2d").fillRect(0, 0, 1, 1);
    const bytes = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r))).arrayBuffer());
    const contentVersion = "sha256:" + "a".repeat(64);
    window.reads = 0; window.failures = [];
    const projector = new WebProjector({ document, resourceClient: { resource: async () => {
      window.reads++; return { bytes, mime: "image/png", contentVersion };
    } }, reportFailure: (e) => window.failures.push(e.message) });
    const resource = (namespace) => ({ namespace, key: "pixel", contentVersion });
    const clip = { sourceFacing: "left", playback: { mode: "loop" }, frames: [{ width: 1, height: 1,
      origin: [0, 0], durationMs: 100, resource: resource("resource.Skill") }] };
    const batch = { key: "batch", tag: "ms-map-batch", attrs: { visible: "true" }, data: {
      batchId: "batch", bounds: { x: 0, y: 0, w: 1, h: 1 },
      sprites: { pages: { page: { resource: resource("resource.Map"), width: 1, height: 1 } },
        items: { item: { page: "page", source: { x: 0, y: 0, w: 1, h: 1 }, origin: [0, 0] } } },
      placements: [{ placementId: "tile", kind: "tile", sprite: "item", x: 0, y: 0, flip: false, opacity: 255, order: { depth: 100, tieOrder: 0 } }],
    }, children: [] };
    const actor = (key, tag, anchor) => ({ key, tag: "ms-world-item", attrs: { "world-x": "0", "world-y": "0", visible: "true" },
      data: { actorVisualId: key, anchor, presentation: { sceneEpoch: 0, bodyKey: `${key}:body` } }, children: [{ key: `${key}:body`, tag,
        attrs: { action: "stand", facing: "left", "frame-index": "0", "elapsed-ms": "0" },
        data: { ...(tag === "ms-mob" ? { mirroring: "directional", actions: { stand: { ...clip, frames: clip.frames.map((f) => ({ ...f, resource: { ...f.resource, namespace: "resource.Mob", key: "mob/1000000/stand/0" } })) } } } : { actions: { stand: clip } }), presentation: { sceneEpoch: 0, bodyKey: `${key}:body` } }, children: [] }] });
    const player = actor("player", "ms-morph", "feet"), mob = actor("mob", "ms-mob", "origin");
    const staticKey = Depth.staticWorldOrderKey({ stableId: "batch", sourceOrder: 0, tieKey: 0, sortKey: 100 });
    const owner = { ...Depth.playerWorldOrderKey({ layer: 0, zM: 0 }), primary: 95 };
    let previous = null, children = null;
    window.renderDepth = (effectCount = 0, mobPrimary = 105, x = 0) => {
      const effects = Array.from({ length: effectCount }, (_, i) => ({ key: `effect:${i}`, tag: "ms-effect",
        attrs: { "world-x": "0", "world-y": "0", facing: "left", "frame-index": "0", "elapsed-ms": "0", visible: "true" },
        data: { clip }, children: [] }));
      const dynamics = [{ key: "player", orderKey: owner }, { key: "mob", orderKey: { ...owner, primary: mobPrimary, stableOwnerId: "mob" } },
        ...effects.map((e, i) => ({ key: e.key, orderKey: Depth.attachedEffectOrderKey(owner, { relation: "after", castSerial: i + 1 }) }))];
      const ranks = Depth.planWorldRanks({ staticUnits: [{ key: "batch", firstOrderKey: staticKey, lastOrderKey: staticKey }], dynamics, previous });
      window.samePlan = ranks === previous; previous = ranks; window.capacity = ranks.capacity;
      children = Depth.applyWorldRankPlan([batch, player, { ...mob, attrs: { ...mob.attrs, "world-x": String(x) } }, ...effects], ranks, children);
      const scene = { key: "scene", tag: "ms-scene-view", attrs: { "camera-x": "0", "camera-y": "0", visible: "true" }, data: { mapId: "1", pixelSnap: "round" }, children };
      projector.reevaluate({ read: () => ({ sessionId: "depth", subsystems: [{ subsystemKey: "game", generation: 1, eligible: true,
        domains: [{ domainId: "map", zIndex: 0, roots: [scene] }] }] }) }, () => {});
    };
    window.capture = () => [...document.querySelectorAll("ms-map-batch, ms-world-item, ms-morph, ms-mob")].map((el) => ({ el, canvas: el.shadowRoot?.querySelector("canvas"), counts: { ...window.lifecycle.get(el) } }));
    window.retainedStatus = () => window.initial.map(({ el, canvas, counts }) => ({ sameCanvas: el.shadowRoot?.querySelector("canvas") === canvas,
      connected: el.isConnected, before: counts, after: { ...window.lifecycle.get(el) } }));
    window.teardownDepth = () => projector.teardown(); window.renderDepth();
  });
  await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("data-render-state") === "ready" && document.querySelector("ms-map-batch")?.diagnostics().state === "ready" && document.querySelector("ms-mob")?.getAttribute("data-render-state") === "ready");
  const reads = await page.evaluate(() => { window.initial = window.capture(); return window.reads; });
  for (const args of [[3, 105, 0], [1, 105, 0], [0, 90, 7], [0, 90, 8]]) {
    await page.evaluate((args) => window.renderDepth(...args), args);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await page.evaluate(() => window.capacity), 8);
    for (const status of await page.evaluate(() => window.retainedStatus())) {
      assert.equal(status.sameCanvas, true); assert.equal(status.connected, true);
      assert.deepEqual(status.after, status.before, "retained nodes must not reconnect or repaint");
    }
  }
  assert.equal(await page.evaluate(() => window.samePlan), true, "position changes reuse the depth plan");
  assert.equal(await page.evaluate(() => window.reads), reads);
  assert.deepEqual(await page.evaluate(() => window.failures), []);
  await page.evaluate(() => window.teardownDepth()); assert.deepEqual(errors, []);
});
