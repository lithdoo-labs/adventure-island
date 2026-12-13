import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { startFieldServer } from "../../../src/presentation/components/ms-field/test/harness.mjs";

const { chromium } = createRequire(new URL("../../../frameworks/loom-realm/apps/pwa/package.json", import.meta.url))("playwright");

test("real projector keeps the scene covered through independent preloading and first paint; warm return, cancellation and retry", { timeout: 60_000 }, async (t) => {
  const server = await startFieldServer({ index: new Map(), scriptBytes: new Uint8Array() });
  t.after(() => server.close());
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = []; page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server.origin);
  for (const name of ["ms-viewport", "ms-field", "ms-avatar", "ms-skill-visual"]) {
    await page.addScriptTag({ content: await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`, import.meta.url), "utf8") });
  }
  await page.evaluate(async () => {
    const { WebProjector } = await import("/packages/renderer/dist/internal/web-projector.js");
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
    canvas.getContext("2d").fillRect(0, 0, 1, 1);
    const blob = await new Promise((r) => canvas.toBlob(r));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const version = "sha256:" + "a".repeat(64);
    const gates = new Map();
    window.hold = (key) => {
      let release; const promise = new Promise((r) => { release = r; });
      gates.set(key, { promise, release });
    };
    window.release = (key) => { gates.get(key)?.release(); gates.delete(key); };
    window.failKeys = new Set();
    window.calls = [];
    window.projectorFailures = [];
    const projector = new WebProjector({ document, resourceClient: {
      resource: async (_db, _namespace, key) => {
        window.calls.push(key);
        await gates.get(key)?.promise;
        if (window.failKeys.has(key)) throw new Error("fixture read failure");
        return { bytes, mime: "image/png", contentVersion: version };
      },
    }, reportFailure: (error) => window.projectorFailures.push(error.message) });
    window.paintHold = null;
    const prototype = customElements.get("ms-map-batch").prototype;
    const paint = prototype._paint;
    prototype._paint = async function (...args) {
      if (window.paintHold) await gates.get(window.paintHold)?.promise;
      return paint.apply(this, args);
    };
    const resource = (key, namespace = "resource.Map") => ({ namespace, key, contentVersion: version });
    let current;
    const prep = { key: "skills", tag: "ms-skill-resources", attrs: {}, data: {
      resources: [{ resource: resource("skill", "resource.Skill"), width: 1, height: 1 }],
    }, children: [] };
    window.render = (epoch, key = "map") => {
      current = { sessionId: "test", subsystems: [{ subsystemKey: "game", generation: 1, eligible: true,
        domains: [
          { domainId: "preparation", zIndex: 0, roots: [prep] },
          { domainId: "map", zIndex: 0, roots: [{ key: "viewport:frame", tag: "ms-viewport-frame", attrs: {}, data: {}, children: [
            { key: `scene:${epoch}`, tag: "ms-scene-view", attrs: { "camera-x": "0", "camera-y": "0", visible: "true" },
              data: { mapId: "1", pixelSnap: "round" }, children: [
                { key: `batch:${epoch}`, tag: "ms-map-batch", attrs: { "stack-rank": "1", visible: "true" },
                  data: { batchId: `batch:${epoch}`, bounds: { x: 0, y: 0, w: 1, h: 1 },
                    sprites: { pages: { page: { resource: resource(key), width: 1, height: 1 } },
                      items: { item: { page: "page", source: { x: 0, y: 0, w: 1, h: 1 }, origin: [0, 0] } } },
                    placements: [{ placementId: "tile", kind: "tile", sprite: "item", x: 0, y: 0, flip: false, opacity: 255,
                      order: { depth: 0, tieOrder: 0 } }],
                  }, children: [] },
              ] },
          ] }] },
        ].filter((domain) => window.includeSkills !== false || domain.domainId !== "preparation") }] };
      projector.reevaluate({ read: () => current }, () => {});
    };
    window.camera = () => {
      current.subsystems[0].domains[1].roots[0].children[0].attrs["camera-x"] = "10";
      projector.reevaluate({ read: () => current }, () => {});
    };
    window.frame = () => document.querySelector("ms-viewport-frame");
    window.diag = () => window.frame().diagnostics({ includeResources: true });
    window.teardown = () => projector.teardown();
    window.hold("skill"); window.hold("paint"); window.paintHold = "paint";
    window.render(1);
  });
  await page.waitForFunction(() => window.calls.includes("skill") && window.calls.includes("map"));
  assert.equal(await page.evaluate(() => window.diag().preparation.state), "loading");
  assert.equal(await page.evaluate(() => window.frame().shadowRoot.querySelector(".stage").style.opacity), "0");
  await page.evaluate(() => window.release("skill"));
  await page.waitForFunction(() => document.querySelector("ms-skill-resources").getAttribute("data-resource-state") === "ready");
  assert.equal(await page.evaluate(() => window.diag().preparation.state), "loading", "decoded resources are not a painted scene");
  await page.evaluate(() => { window.paintHold = null; window.release("paint"); });
  await page.waitForFunction(() => window.diag().preparation.state === "ready");
  const before = await page.evaluate(() => window.diag());
  assert.equal(before.resources.decodes, 2);
  assert.equal(before.resources.reads.reads, 2, "classic bundles share the same client service");
  assert.equal(await page.evaluate(() => window.frame().shadowRoot.querySelector(".stage").style.opacity), "1");
  await page.evaluate(() => window.camera());
  await page.waitForTimeout(30);
  assert.equal(await page.evaluate(() => window.diag().preparation.generation), before.preparation.generation);

  // An abandoned map can finish late without opening the next map's gate.
  await page.evaluate(() => { window.hold("slow"); window.render(2, "slow"); });
  await page.waitForFunction(() => window.calls.includes("slow"));
  await page.evaluate(() => { window.hold("next"); window.render(3, "next"); window.release("slow"); });
  await page.waitForFunction(() => window.calls.includes("next"));
  assert.equal(await page.evaluate(() => window.diag().preparation.state), "loading");
  await page.evaluate(() => window.release("next"));
  await page.waitForFunction(() => window.diag().preparation.state === "ready");
  const decodes = await page.evaluate(() => window.diag().resources.decodes);
  await page.evaluate(() => window.render(4, "map"));
  await page.waitForFunction(() => window.diag().preparation.state === "ready");
  assert.equal(await page.evaluate(() => window.diag().resources.decodes), decodes, "returning map is already decoded");
  assert.equal(await page.evaluate(() => window.calls.filter((key) => key === "map").length), 1);

  await page.evaluate(() => { window.failKeys.add("bad"); window.render(5, "bad"); });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  assert.equal(await page.evaluate(() => window.frame().shadowRoot.querySelector(".stage").style.opacity), "0");
  await page.evaluate(() => { window.failKeys.delete("bad"); window.frame().shadowRoot.querySelector("button").click(); });
  await page.waitForFunction(() => window.diag().preparation.state === "ready");
  // A finite failure exit is required even when the resource provider never settles.
  await page.evaluate(() => {
    window.frame().configureResources({ prepareTimeoutMs: 50 });
    window.hold("timeout"); window.render(6, "timeout");
  });
  await page.waitForFunction(() => window.diag().preparation.state === "error");
  assert.match(await page.evaluate(() => window.diag().preparation.error), /timed out/);
  await page.evaluate(() => {
    window.frame().configureResources({ prepareTimeoutMs: 5000 });
    window.release("timeout"); window.includeSkills = false; window.render(7, "map");
  });
  await page.waitForFunction(() => window.diag().preparation.state === "ready");
  assert.equal(await page.locator("ms-skill-resources").count(), 0, "no optional preparation domain is required");
  assert.deepEqual(await page.evaluate(() => window.projectorFailures), []);
  await page.evaluate(() => window.teardown());
  assert.deepEqual(errors, []);
});
