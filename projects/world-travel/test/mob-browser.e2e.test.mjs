import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { startFieldServer } from "../../../src/presentation/components/ms-field/test/harness.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent as buildMob } from "../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { contentVersionOf } from "../../../src/content/identity/hash.mjs";
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot } from "../systems/adventure-map/map/map-runtime-state.mjs";
import { createMobVisualAllocator } from "../systems/adventure-map/presentation/field/mob-visual-identity.mjs";
import { buildMobProjection } from "../systems/adventure-map/presentation/field/mob-render-projection.mjs";

const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");
async function setup(t) {
  const server = await startFieldServer({ index: new Map(), scriptBytes: new Uint8Array() }); t.after(() => server.close());
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(server.origin);
  for (const name of ["ms-viewport", "ms-field", "ms-skill-visual", "ms-mob"]) await page.addScriptTag({ content: await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`, import.meta.url), "utf8") });
  await page.evaluate(async () => {
    const { WebProjector } = await import("/packages/renderer/dist/internal/web-projector.js");
    const c = document.createElement("canvas"); c.width = 2; c.height = 1; const ctx = c.getContext("2d");
    ctx.fillStyle = "red"; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = "blue"; ctx.fillRect(1, 0, 1, 1);
    const bytes = new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer());
    const version = "sha256:" + "a".repeat(64), gates = new Map();
    window.reads = []; window.failKeys = new Set(); window.failures = [];
    window.hold = (key) => { let release; const promise = new Promise((r) => { release = r; }); gates.set(key, { promise, release }); };
    window.release = (key) => { gates.get(key)?.release(); gates.delete(key); };
    const client = { resource: async (_db, ns, key) => {
      window.reads.push(key); await gates.get(key)?.promise;
      if (window.failKeys.has(key)) throw new Error("fixture resource failure");
      const real = window.realImages?.[key];
      return real ? { bytes: Uint8Array.from(atob(real.base64), (c) => c.charCodeAt(0)), mime: "image/png", contentVersion: real.contentVersion }
        : { bytes, mime: "image/png", contentVersion: version };
    } };
    const projector = new WebProjector({ document, resourceClient: client, reportFailure: (e) => window.failures.push(e.message) });
    const frame = (action, index) => ({ width: 2, height: 1, origin: [0, 0], durationMs: 100,
      resource: { namespace: "resource.Mob", key: `mob/1000000/${action}/${index}`, contentVersion: version } });
    const actions = { stand: { sourceFacing: "left", playback: { mode: "loop" }, frames: [frame("stand", 0), frame("stand", 1)] },
      move: { sourceFacing: "left", playback: { mode: "loop" }, frames: [frame("move", 0)] } };
    window.render = ({ epoch = 0, count = 2, facing = "left", action = "stand", frameIndex = 0, elapsed = 0, x = 0, fixed = false, hidden = false, appearance = null } = {}) => {
      const nodes = Array.from({ length: count }, (_, i) => {
        const key = `mob:e${epoch}:${i}`, presentation = { sceneEpoch: epoch, bodyKey: `${key}:body` };
        return { key, tag: "ms-world-item", attrs: { "world-x": String(x + i * 20), "world-y": "0", "stack-rank": String(i + 1), visible: String(!hidden) },
          data: { actorVisualId: key, anchor: "origin", presentation }, children: [{ key: presentation.bodyKey, tag: "ms-mob",
            attrs: { action, facing, "frame-index": String(frameIndex), "elapsed-ms": String(elapsed) },
            data: { presentation, ...(appearance ?? { mirroring: fixed ? "fixed" : "directional", actions }) }, children: [] }] };
      });
      const prep = { key: "skill:resources", tag: "ms-skill-resources", attrs: {}, data: { resources: [{ width: 2, height: 1,
        resource: { namespace: "resource.Skill", key: "skill", contentVersion: version } }] }, children: [] };
      const root = { key: "viewport", tag: "ms-viewport-frame", attrs: {}, data: {}, children: [{ key: `scene:${epoch}`, tag: "ms-scene-view",
        attrs: { "camera-x": "0", "camera-y": "0", visible: "true" }, data: { mapId: "1", pixelSnap: "round" }, children: [...nodes, ...(window.extraNodes ?? [])] }] };
      projector.reevaluate({ read: () => ({ sessionId: "mob-test", subsystems: [{ subsystemKey: "game", generation: 1, eligible: true,
        domains: [{ domainId: "prep", zIndex: 0, roots: [prep] }, { domainId: "map", zIndex: 0, roots: [root] }] }] }) }, () => {});
    };
    window.viewport = () => document.querySelector("ms-viewport-frame");
    window.diag = () => window.viewport().diagnostics({ includeResources: true });
    window.retry = () => window.viewport().shadowRoot.querySelector("button").click();
    window.teardown = () => projector.teardown();
    window.pixel = () => { const canvas = document.querySelector("ms-mob").shadowRoot.querySelector("canvas");
      return { left: canvas.style.left, rgba: [...canvas.getContext("2d").getImageData(0, 0, 1, 1).data] }; };
  });
  return page;
}
const ready = (page) => page.waitForFunction(() => window.diag().preparation.state === "ready");
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test("Mob cold closure, hidden instances, shared images, hot actions, origin mirroring and warm return", { timeout: 30000 }, async (t) => {
  const page = await setup(t);
  await page.evaluate(() => { window.hold("mob/1000000/move/0"); window.render({ hidden: true }); });
  await page.waitForFunction(() => window.reads.includes("mob/1000000/move/0"));
  assert.equal(await page.evaluate(() => window.diag().preparation.state), "loading");
  assert.equal(await page.evaluate(() => window.viewport().shadowRoot.querySelector(".stage").style.opacity), "0");
  await page.evaluate(() => window.release("mob/1000000/move/0")); await ready(page);
  assert.deepEqual(await page.evaluate(() => window.pixel()), { left: "0px", rgba: [255, 0, 0, 255] });
  const baseline = await page.evaluate(() => ({ reads: window.reads.length, decodes: window.diag().resources.decodes, paints: document.querySelector("ms-mob").diagnostics().paints }));
  assert.equal(baseline.reads, 4); assert.equal(baseline.decodes, 4);
  await page.evaluate(() => window.render({ x: 6000, elapsed: 30 })); await settle(page);
  assert.equal(await page.evaluate(() => document.querySelector("ms-mob").diagnostics().paints), baseline.paints);
  await page.evaluate(() => window.render({ action: "move", facing: "right" })); await settle(page);
  assert.deepEqual(await page.evaluate(() => window.pixel()), { left: "-2px", rgba: [0, 0, 255, 255] });
  await page.evaluate(() => window.render({ fixed: true, facing: "right" })); await ready(page);
  assert.deepEqual(await page.evaluate(() => window.pixel()), { left: "0px", rgba: [255, 0, 0, 255] });
  await page.evaluate(() => window.render({ epoch: 1, count: 0 })); await ready(page);
  await page.evaluate(() => window.render({ epoch: 2 })); await ready(page);
  assert.equal(await page.evaluate(() => window.reads.length), baseline.reads);
  assert.equal(await page.evaluate(() => window.diag().resources.decodes), baseline.decodes);
  assert.deepEqual(await page.evaluate(() => window.failures), []); await page.evaluate(() => window.teardown());
});

test("scene failure suspends current and newly added actors; retry preserves independent skill ownership", { timeout: 30000 }, async (t) => {
  const page = await setup(t);
  await page.evaluate(() => { window.failKeys.add("mob/1000000/move/0"); window.render(); });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  await page.waitForFunction(() => document.querySelector("ms-skill-resources").getAttribute("data-resource-state") === "ready");
  const before = await page.evaluate(() => { window.skillLease = document.querySelector("ms-skill-resources")._lease; return window.reads.length; });
  for (let i = 0; i < 4; i++) { await page.evaluate((i) => window.render({ count: 3, frameIndex: i % 2, facing: i % 2 ? "right" : "left", elapsed: i * 20 }), i); await settle(page); }
  assert.equal(await page.evaluate(() => window.reads.length), before);
  assert.equal(await page.evaluate(() => document.querySelectorAll("ms-mob")[2].diagnostics().paints), 0);
  assert.equal(await page.evaluate(() => window.diag().resources.refs), 1, "only the independent skill owner retains a lease");
  await page.evaluate(() => { window.failKeys.clear(); window.retry(); window.retry(); }); await ready(page);
  assert.equal(await page.evaluate(() => document.querySelector("ms-skill-resources")._lease === window.skillLease), true);
  assert.equal(await page.evaluate(() => window.reads.filter((k) => k === "skill").length), 1);
  assert.equal(await page.evaluate(() => document.querySelectorAll("ms-mob")[2].diagnostics().paints), 1);
  await page.evaluate(() => { window.viewport().configureResources({ maxDecodedBytes: 8 }); window.render({ epoch: 1 }); });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  assert.match(await page.evaluate(() => window.diag().preparation.error), /RESOURCE_LIMIT/);
  await page.evaluate(() => { window.viewport().configureResources({ maxDecodedBytes: 1024 }); window.retry(); }); await ready(page);
  assert.deepEqual(await page.evaluate(() => window.failures), []); await page.evaluate(() => window.teardown());
});

test("retired Mob pending reads cannot paint a replacement; independent failed preparation retries itself", { timeout: 30000 }, async (t) => {
  const page = await setup(t);
  await page.evaluate(() => { window.hold("mob/1000000/stand/0"); window.render(); });
  await page.waitForFunction(() => window.reads.includes("mob/1000000/stand/0"));
  await page.evaluate(() => { window.retired = document.querySelector("ms-mob"); window.render({ epoch: 1, count: 0 }); window.release("mob/1000000/stand/0"); });
  await ready(page); await settle(page);
  assert.equal(await page.evaluate(() => window.retired.diagnostics().paints), 0);
  await page.evaluate(() => { window.render({ epoch: 2 }); }); await ready(page);
  assert.equal(await page.evaluate(() => window.retired.isConnected), false);
  // A fresh independent owner must be able to retry without a scene cancelling it.
  await page.evaluate(() => {
    const prep = document.querySelector("ms-skill-resources");
    const data = structuredClone(prep._data); data.resources[0].resource.key = "skill-failed";
    window.failKeys.add("skill-failed"); prep.receiveRenderData(data);
  });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  await page.evaluate(() => { window.failKeys.delete("skill-failed"); window.retry(); }); await ready(page);
  assert.equal(await page.evaluate(() => document.querySelector("ms-skill-resources").getAttribute("data-resource-state")), "ready");
  await page.evaluate(() => window.teardown());
});

test("real air/water/freeze-first/fixed and dense map templates decode their full admitted PNG closure", { timeout: 60000 }, async (t) => {
  const page = await setup(t);
  const allocator = createMobVisualAllocator(), business = createMapInstanceAllocator(), modes = new Set();
  for (const mapId of ["230040410", "230010000", "211040101", "230030200", "222010000", "230040400"]) {
    const { plan, resources } = await buildMob({ mapId, includeResources: true });
    const images = Object.fromEntries(resources.map((r) => [r.key, { base64: r.bytes.toString("base64"), contentVersion: contentVersionOf(r.bytes) }]));
    const snapshot = captureSnapshot(createMapRuntime(plan, business)), scene = allocator.createScene();
    const bindings = scene.prepareBindings(snapshot.mobs.map((m) => m.instanceId)).bindings;
    const ranks = Object.fromEntries(snapshot.mobs.map((m, i) => [m.instanceId, i + 1]));
    const { nodes } = buildMobProjection({ plan, snapshot, sceneEpoch: scene.sceneEpoch, bindings, ranks });
    await page.evaluate(({ images, nodes, epoch }) => { window.realImages = images; window.extraNodes = nodes; window.render({ epoch, count: 0 }); }, { images, nodes, epoch: scene.sceneEpoch });
    await ready(page);
    assert.equal(await page.locator('ms-mob[data-render-state="ready"]').count(), plan.placements.length);
    const read = new Set(await page.evaluate(() => window.reads));
    assert.ok(resources.every((r) => read.has(r.key)), `${mapId}: every admitted image prepared`);
    for (const template of plan.templates) { modes.add(template.mirroring); for (const a of Object.values(template.actions)) modes.add(a.playback.mode); }
    scene.retire();
  }
  assert.ok(modes.has("fixed") && modes.has("freeze-first"));
  assert.deepEqual(await page.evaluate(() => window.failures), []); await page.evaluate(() => window.teardown());
});

test("invalid freeze-first phase stays failed through input updates and retries the latest corrected input", { timeout: 30000 }, async (t) => {
  const page = await setup(t);
  await page.evaluate(() => {
    window.render();
    const data = structuredClone(document.querySelector("ms-mob")._data);
    data.actions.stand.playback.mode = "freeze-first"; data.actions.stand.frames[0].durationMs = null;
    window.frozenAppearance = { actions: data.actions, mirroring: data.mirroring };
    window.render({ appearance: window.frozenAppearance, epoch: 1 });
  }); await ready(page);
  await page.evaluate(() => window.render({ appearance: window.frozenAppearance, epoch: 1, elapsed: 1 }));
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  await page.evaluate(() => window.render({ appearance: window.frozenAppearance, epoch: 1, elapsed: 0, x: 500 })); await settle(page);
  assert.equal(await page.evaluate(() => window.diag().preparation.state), "error");
  await page.evaluate(() => window.retry()); await ready(page);
  assert.deepEqual(await page.evaluate(() => window.failures), []); await page.evaluate(() => window.teardown());
});

test("a Mob preparation failure suspends real map and player painters plus later effects", { timeout: 30000 }, async (t) => {
  const page = await setup(t);
  await page.evaluate(() => {
    const ref = { namespace: "resource.Skill", key: "skill", contentVersion: "sha256:" + "a".repeat(64) };
    const clip = { sourceFacing: "left", playback: { mode: "loop" }, frames: [{ width: 2, height: 1, origin: [0, 0], durationMs: 100, resource: ref }] };
    window.effectNode = { key: "effect", tag: "ms-effect", attrs: { "world-x": "0", "world-y": "0", "stack-rank": "20", facing: "left", "frame-index": "0", "elapsed-ms": "0", visible: "true" }, data: { clip }, children: [] };
    window.extraNodes = [{ key: "player", tag: "ms-world-item", attrs: { "world-x": "0", "world-y": "0", "stack-rank": "10", visible: "true" },
      data: { actorVisualId: "player", anchor: "feet", presentation: { sceneEpoch: 0, bodyKey: "player:body" } }, children: [{ key: "player:body", tag: "ms-morph",
        attrs: { action: "stand", facing: "left", "frame-index": "0", "elapsed-ms": "0" }, data: { actions: { stand: clip }, presentation: { sceneEpoch: 0, bodyKey: "player:body" } }, children: [] }] },
      { key: "batch", tag: "ms-map-batch", attrs: { "stack-rank": "30", visible: "true" }, data: { batchId: "batch", bounds: { x: 0, y: 0, w: 2, h: 1 },
        sprites: { pages: { page: { width: 2, height: 1, resource: { ...ref, namespace: "resource.Map" } } }, items: { item: { page: "page", source: { x: 0, y: 0, w: 2, h: 1 }, origin: [0, 0] } } },
        placements: [{ placementId: "tile", kind: "tile", sprite: "item", x: 0, y: 0, flip: false, opacity: 255, order: { depth: 0, tieOrder: 0 } }] }, children: [] }];
    window.render();
  }); await ready(page);
  await page.evaluate(() => {
    const data = structuredClone(document.querySelector("ms-mob")._data);
    data.actions.move.frames[0].resource.key = "mob/1000000/move/9";
    window.badAppearance = { mirroring: data.mirroring, actions: data.actions };
    window.failKeys.add("mob/1000000/move/9"); window.render({ appearance: window.badAppearance });
  });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  const reads = await page.evaluate(() => window.reads.length);
  const requests = await page.evaluate(() => document.querySelector("ms-morph").diagnostics().paintRequests);
  await page.evaluate(() => {
    window.extraNodes.push(window.effectNode);
    window.extraNodes[0].children[0].attrs.facing = "right";
    window.extraNodes[1].attrs["stack-rank"] = "31";
    window.render({ appearance: window.badAppearance });
  }); await settle(page);
  assert.equal(await page.evaluate(() => window.reads.length), reads);
  assert.equal(await page.evaluate(() => document.querySelector("ms-morph").diagnostics().paintRequests), requests);
  assert.equal(await page.evaluate(() => document.querySelector("ms-effect").diagnostics().paintRequests), 0);
  await page.evaluate(() => { window.failKeys.clear(); window.retry(); }); await ready(page);
  assert.equal(await page.evaluate(() => document.querySelector("ms-effect").getAttribute("data-render-state")), "ready");
  assert.deepEqual(await page.evaluate(() => window.failures), []); await page.evaluate(() => window.teardown());
});
