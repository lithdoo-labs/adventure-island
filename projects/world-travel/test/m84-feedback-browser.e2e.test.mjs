import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { startFieldServer } from "../../../src/presentation/components/ms-field/test/harness.mjs";
import { built, content, feedbackWorld, start, until } from "./m84-feedback-fixture.mjs";
import { createAttackFeedbackProjection, withAttackResources } from "../systems/adventure-map/presentation/combat/attack-feedback-projection.mjs";
import { buildMobProjection } from "../systems/adventure-map/presentation/field/mob-render-projection.mjs";
import { activeMobs, captureSnapshot } from "../systems/adventure-map/map/map-runtime-state.mjs";
import { createMobVisualAllocator } from "../systems/adventure-map/presentation/field/mob-visual-identity.mjs";
import { mobWorldOrderKey } from "../../../src/content/map/world-order.mjs";
import { planWorldRanks, applyWorldRankPlan } from "../systems/adventure-map/presentation/field/world-rank-plan.mjs";
import { createDamageNumberProjection } from "../systems/adventure-map/presentation/combat/damage-number-projection.mjs";
const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");
const manifest = withAttackResources({ key: "shared", tag: "ms-skill-resources", attrs: {}, data: { resources: [] }, children: [] }, content);
const resources = built.entries.filter(e => e.kind === "resource").map(e => ({ namespace: e.namespace, key: e.key,
  bytes: e.bytes.toString("base64"), contentVersion: `sha256:${createHash("sha256").update(e.bytes).digest("hex")}` }));
function frames() {
  const w = feedbackWorld([1,100,200,1,100,200,1,200], 1, 2), scene = createMobVisualAllocator().createScene(0), projection = createAttackFeedbackProjection(content);
  start(w); const result = {};
  for (const atMs of [0, 540, 680, 720, 900, 1800, 2680, 2700, 2800]) {
    until(w, atMs); const mobs = activeMobs(w.runtime), b = scene.prepareBindings(mobs.map(m => m.instanceId)); scene.commitBindings(b);
    const feedback = projection.project(w.feedback, w.runtime);
    const rank = planWorldRanks({ staticUnits: [], dynamics: [...mobs.map(m => {
      const p = w.runtime.plan.placements.find(p => p.placementId === m.placementId);
      return { key: b.bindings[m.instanceId].hostKey, orderKey: mobWorldOrderKey(p, p.depthAnchor) };
    }), ...feedback.dynamics] });
    const bodies = buildMobProjection({ plan: w.runtime.plan, snapshot: captureSnapshot(w.runtime), sceneEpoch: 0, bindings: b.bindings,
      ranks: Object.fromEntries(mobs.map(m => [m.instanceId, Number(rank.ranks[b.bindings[m.instanceId].hostKey])])) });
    result[atMs] = { key: "scene", tag: "ms-scene-view", attrs: { "camera-x": "-150", "camera-y": "-100", visible: "true" },
      data: { mapId: w.runtime.plan.mapId, pixelSnap: "round" }, children: applyWorldRankPlan([...bodies.nodes, ...feedback.nodes], rank) };
  }
  return result;
}
async function setup(t) {
  const server = await startFieldServer({ index: new Map(), scriptBytes: new Uint8Array() }); t.after(() => server.close());
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } }), errors = [];
  page.on("pageerror", e => errors.push(e.message)); t.after(() => assert.deepEqual(errors, []));
  await page.goto(server.origin);
  for (const name of ["ms-field", "ms-skill-visual", "ms-mob", "ms-viewport"]) await page.addScriptTag({ content:
    await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`, import.meta.url), "utf8") });
  await page.evaluate(async ({ resources, manifest, frames }) => {
    const { WebProjector } = await import("/packages/renderer/dist/internal/web-projector.js");
    window.frames = frames; window.manifest = manifest; window.resources = resources; window.reads = []; window.failures = [];
    const c = document.createElement("canvas"); c.width = 10; c.height = 20; const ctx = c.getContext("2d");
    ctx.fillStyle = "red"; ctx.fillRect(0, 0, 5, 20); ctx.fillStyle = "blue"; ctx.fillRect(5, 0, 5, 20);
    const mobBytes = new Uint8Array(await (await new Promise(r => c.toBlob(r))).arrayBuffer());
    window.client = { resource: async (db, ns, key, version) => {
      reads.push(`${ns}/${key}`);
      if (ns === "resource.Mob") return { bytes: mobBytes, mime: "image/png", contentVersion: version };
      const row = resources.find(r => r.namespace === ns && r.key === key && r.contentVersion === version);
      if (!row) throw new Error(`missing fixture ${key}`);
      return { bytes: Uint8Array.from(atob(row.bytes), c => c.charCodeAt(0)), mime: "image/png", contentVersion: version };
    } };
    const projector = new WebProjector({ document, resourceClient: client, reportFailure: e => failures.push(e.message) });
    window.render = age => projector.reevaluate({ read: () => ({ sessionId: "m84-feedback", subsystems: [{ subsystemKey: "game", generation: 1,
      eligible: true, domains: [{ domainId: "shared", zIndex: 0, roots: [manifest] }, { domainId: "world", zIndex: 1,
        roots: [{ key: "viewport", tag: "ms-viewport-frame", attrs: {}, data: {}, children: [frames[age]] }] }] }] }) }, () => {});
    window.teardown = () => projector.teardown();
    window.diag = () => document.querySelector("ms-viewport-frame").diagnostics({ includeResources: true });
  }, { resources, manifest, frames: frames() });
  return page;
}
async function ready(page) {
  await page.waitForFunction(() => window.diag().preparation.state === "ready"
    && document.querySelector("ms-skill-resources").getAttribute("data-resource-state") === "ready");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test("DR-04 actual Hit/mob/NoRed PNGs, alpha attributes, death cleanup and retired Canvas/lease release", { timeout: 30000 }, async t => {
  const page = await setup(t); await page.evaluate(() => render(0)); await ready(page);
  const warmReads = await page.evaluate(() => reads.length);
  await page.evaluate(() => render(540)); await ready(page);
  assert.equal(await page.locator("ms-effect").count(), 2); assert.equal(await page.locator("ms-damage-number").count(), 1);
  const miss = createDamageNumberProjection(content.glyphs).project([{ outcome: { sceneEpoch: 0, eventId: "0:999",
    kind: "miss", amount: 0, jitter: [], numberAnchor: { worldX: 100, worldY: 100 } }, ageMs: 0 }]).nodes[0];
  await page.evaluate(node => {
    const e = document.createElement("ms-damage-number"); for (const [k, v] of Object.entries(node.attrs)) e.setAttribute(k, v);
    e.receiveRenderContext(document.querySelector("ms-skill-resources")._context); e.receiveRenderData(node.data); document.body.append(e); window.missProbe = e;
  }, miss);
  await page.waitForFunction(() => missProbe.getAttribute("data-render-state") === "ready");
  const pixels = await page.evaluate(async () => {
    const results = [];
    for (const element of document.querySelectorAll("ms-effect,ms-damage-number")) {
      const c = element.shadowRoot.querySelector("canvas"), expected = document.createElement("canvas");
      expected.width = c.width; expected.height = c.height; const ctx = expected.getContext("2d");
      const items = element.localName === "ms-effect" ? [{ ...element._data.clip.frames[Number(element.getAttribute("frame-index"))], left: 0, top: 0 }]
        : element._data.glyphs.map(g => ({ ...g, left: g.left - element._data.bounds.left, top: g.top - element._data.bounds.top }));
      for (const item of items) {
        const row = resources.find(r => r.namespace === item.resource.namespace && r.key === item.resource.key);
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(row.bytes), c => c.charCodeAt(0))], { type: "image/png" }));
        ctx.drawImage(bitmap, item.left, item.top); bitmap.close();
      }
      const actual = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, wanted = ctx.getImageData(0, 0, c.width, c.height).data;
      results.push({ tag: element.localName, equal: actual.every((v, i) => v === wanted[i]), painted: actual.some(v => v !== 0) });
    }
    window.oldEffects = [...document.querySelectorAll("ms-effect")]; window.oldMob = document.querySelector("ms-mob");
    missProbe.remove(); return results;
  }); assert.ok(pixels.every(p => p.equal && p.painted));
  await page.evaluate(() => render(680)); await ready(page);
  assert.ok(Math.abs(await page.evaluate(() => Number(document.querySelector("ms-mob").shadowRoot.querySelector("canvas").style.opacity)) - 136 / 255) < 1e-6);
  await page.evaluate(() => render(720)); await ready(page);
  assert.equal(await page.evaluate(() => document.querySelector("ms-mob") === oldMob), true);
  await page.evaluate(() => render(1800)); await ready(page);
  assert.equal(await page.locator("ms-effect").count(), 0); assert.equal(await page.locator("ms-damage-number").count(), 6);
  assert.equal(await page.evaluate(() => oldEffects.every(e => !e.isConnected && e._resources === null && e._canvas.width === 0 && e._stage.width === 0)), true);
  await page.evaluate(() => render(2680)); await ready(page);
  assert.ok(Math.abs(await page.evaluate(() => Number(oldMob.shadowRoot.querySelector("canvas").style.opacity)) - 8 / 255) < 1e-6);
  const point = await page.evaluate(() => {
    document.documentElement.style.background = document.body.style.background = "transparent";
    document.querySelector("ms-scene-view").shadowRoot.querySelector(".viewport").style.background = "transparent";
    const r = oldMob.shadowRoot.querySelector("canvas").getBoundingClientRect();
    return [Math.floor(r.x + 2), Math.floor(r.y + 15)];
  });
  const png = await page.screenshot({ omitBackground: true });
  const compositorAlpha = await page.evaluate(async ({ png, point }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: "image/png" }));
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d"); ctx.drawImage(bitmap, 0, 0); bitmap.close();
    return ctx.getImageData(...point, 1, 1).data[3];
  }, { png: png.toString("base64"), point });
  assert.ok(Math.abs(compositorAlpha - 8) <= 2, `die alpha: ${compositorAlpha}`);
  await page.evaluate(() => render(2700)); await ready(page);
  assert.equal(await page.locator("ms-mob").count(), 0); assert.equal(await page.locator("ms-damage-number").count(), 1);
  assert.equal(await page.evaluate(() => oldMob._lease === null && oldMob.shadowRoot.querySelector("canvas").width === 0), true);
  await page.evaluate(() => { window.oldNumber = document.querySelector("ms-damage-number"); render(2800); }); await ready(page);
  assert.equal(await page.evaluate(() => oldNumber._lease === null && oldNumber.shadowRoot.querySelector("canvas").width === 0), true);
  assert.equal(await page.evaluate(() => document.querySelector("ms-skill-resources").diagnostics().cache.leases), 1);
  assert.equal(await page.evaluate(() => reads.length), warmReads, "hot hit/die/effects/numbers do not reload the prepared closure");
  assert.deepEqual(await page.evaluate(() => failures), []);
  await mkdir(new URL("../.work/m84-cr01/", import.meta.url), { recursive: true });
  await writeFile(new URL("../.work/m84-cr01/browser-pixels.json", import.meta.url), JSON.stringify({ pixels, compositorAlpha, warmReads, resourceOwnerAfterRetirement: 1, pageErrors: [] }, null, 2));
  await page.evaluate(() => teardown());
});

test("DR-04 removed cold Mob/target/number cannot repaint on late resolution; failed target preparation retries current age", { timeout: 30000 }, async t => {
  const page = await setup(t); await page.evaluate(() => render(0)); await ready(page);
  const result = await page.evaluate(async () => {
    const releases = [], coldClient = { resource: async (...args) => { await new Promise(r => releases.push(r)); return client.resource(...args); } };
    const context = { resources: coldClient }, owner = document.createElement("ms-skill-resources");
    owner.receiveRenderContext(context); owner.receiveRenderData(manifest.data); document.body.append(owner);
    const nodes = frames[540].children.flatMap(n => n.tag === "ms-world-item" ? n.children : [n]);
    const elements = nodes.map(node => {
      const e = document.createElement(node.tag); for (const [k, v] of Object.entries(node.attrs)) e.setAttribute(k, v);
      e.receiveRenderContext(context); e.receiveRenderData(node.data); document.body.append(e); return e;
    });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const pending = releases.length;
    for (const e of elements) e.remove(); owner.remove(); for (const release of releases) release();
    await new Promise(r => setTimeout(r, 40));
    const retired = elements.map(e => ({ tag: e.localName, width: e.shadowRoot.querySelector("canvas").width,
      leaseReleased: e.localName === "ms-effect" ? e._resources === null : e._lease === null }));
    let fail = true;
    const retryContext = { resources: { resource: (...args) => fail ? Promise.reject(new Error("target fixture failure")) : client.resource(...args) } };
    const node = nodes.find(n => n.tag === "ms-effect"), effect = document.createElement("ms-effect");
    for (const [k, v] of Object.entries(node.attrs)) effect.setAttribute(k, v);
    effect.receiveRenderContext(retryContext); effect.receiveRenderData(node.data); document.body.append(effect);
    window.retryEffect = effect; window.allowRetry = () => { fail = false; effect.setAttribute("frame-index", "2"); effect.setAttribute("elapsed-ms", "180"); effect.retryRenderPreparation(); };
    return { pending, retired };
  });
  assert.ok(result.pending > 0); assert.ok(result.retired.every(r => r.width === 0 && r.leaseReleased));
  await page.waitForFunction(() => retryEffect.getAttribute("data-render-state") === "error", null, { timeout: 5000 });
  await page.evaluate(() => allowRetry()); await page.waitForFunction(() => retryEffect.getAttribute("data-render-state") === "ready", null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => retryEffect.getAttribute("elapsed-ms")), "180");
  await page.evaluate(() => { retryEffect.remove(); teardown(); });
});
