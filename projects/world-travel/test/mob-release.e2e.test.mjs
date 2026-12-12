import assert from "node:assert/strict";
import test from "node:test";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { setup, travel, ready, evidenceDir, canonical } from "./mob-pwa-shared.mjs";
import { MOB_RELEASE_BUDGETS as budgets, sampleCadence, assertCadence, createHeapProbe, sceneMetrics } from "./mob-release-shared.mjs";

const durationMs = Number(process.env.ADVENTURE_MOB_SOAK_MS ?? 0);
assert.ok(Number.isSafeInteger(durationMs) && durationMs >= 0 && durationMs <= 3600000);
const ids = ["230030200", "230040410", "230010000", "200030000", "230040400", "211040101", "200000000"];
const output = new URL(durationMs >= budgets.minQualificationMs ? "release-qualification.json" : "release-bounded.json", evidenceDir);
const report = { canonicalBundleId: canonical.bundleId, platform: process.platform, release: os.release(),
  cpu: os.cpus()[0].model, node: process.version, budgets, requestedDurationMs: durationMs,
  scope: "Windows desktop headless Chromium/PWA; canonical code/assets, fixture entrance/portal ring; GC samples exclude GPU/process memory",
  complete: false, performanceFailures: [], scenes: [], heaps: [], transitions: [] };
const save = () => writeFile(output, JSON.stringify(report, null, 2));
function checkCadence(sample, label) {
  try { assertCadence(sample); }
  catch (error) { report.performanceFailures.push({ label, sample, message: error.message }); }
}

test("M8.2 desktop release: real content matrix, worker/page heaps and continuous map travel", { timeout: durationMs + 600000 }, async (t) => {
  t.after(save);
  const { page, browser, plans, pageErrors, coldReadyMs, firstSceneReadyMs } = await setup(t, { ids, keepHistory: false });
  report.chromium = browser.version(); report.coldReadyMs = coldReadyMs; report.firstSceneReadyMs = firstSceneReadyMs;
  assert.ok(coldReadyMs < budgets.coldReadyMs, `cold startup ${coldReadyMs}ms`);
  assert.ok(firstSceneReadyMs < budgets.sceneReadyMs, `scene preparation ${firstSceneReadyMs}ms`);
  const probe = await createHeapProbe(browser, page);
  const warnings = []; page.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") warnings.push(m.text()); });
  let arrival = 1;
  async function next() {
    const start = performance.now();
    try { await travel(page, ++arrival); await ready(page); }
    catch (error) {
      report.failure = await page.evaluate(() => ({ arrivals: mobEvidence.arrivalCount,
        player: (document.querySelector("ms-avatar") ?? document.querySelector("ms-morph"))?.parentElement.outerHTML,
        scene: document.querySelector("ms-scene-view")?._data, diagnostics: mobDiag() }));
      throw error;
    }
    const mapId = await page.evaluate(() => document.querySelector("ms-scene-view")._data.mapId);
    report.transitions.push({ arrival, mapId, readyMs: performance.now() - start });
    assert.equal(mapId, ids[(arrival - 1) % ids.length]);
  }
  for (let index = 0; index < ids.length; index++) {
    if (index) await next();
    const plan = plans[index], mapId = ids[index];
    for (const viewport of [{ width: 800, height: 600 }, { width: 1000, height: 700 }, { width: 878, height: 881 }]) {
      await page.setViewportSize(viewport); await ready(page); await page.waitForTimeout(300);
      assert.equal(await page.locator('ms-mob[data-render-state="ready"]').count(), plan.mobPlan.placements.length);
      const metrics = await sceneMetrics(page);
      assert.ok(metrics.resources.bytes <= metrics.resources.config.maxDecodedBytes);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.loomrealmProduct), "ready");
      if (mapId === "230040410") {
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("ms-scene-view").shadowRoot.querySelector(".viewport")).backgroundColor), "rgb(0, 0, 0)");
      }
      await page.screenshot({ path: fileURLToPath(new URL(`release-${mapId}-${viewport.width}x${viewport.height}.png`, evidenceDir)) });
      report.scenes.push({ mapId, viewport, ...metrics });
    }
    const cadence = await sampleCadence(page); checkCadence(cadence, mapId);
    report.scenes.at(-1).cadence = cadence;
    if (index === 0) {
      await page.keyboard.press("KeyC");
      await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("opacity") === "255" && !document.querySelector("ms-effect"), null, { timeout: 10000 });
      report.denseMorphCadence = await sampleCadence(page, 10000);
      checkCadence(report.denseMorphCadence, "dense-morph");
      await page.keyboard.press("KeyV");
      await page.waitForFunction(() => Boolean(document.querySelector("ms-effect")));
      report.denseSkillCadence = await sampleCadence(page, 10000);
      checkCadence(report.denseSkillCadence, "dense-skill");
      await page.keyboard.press("KeyX");
      await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "demolition");
      await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "stand" && !document.querySelector("ms-effect"), null, { timeout: 15000 });
      await page.keyboard.press("KeyC");
      await page.waitForFunction(() => !document.querySelector("ms-morph"), null, { timeout: 10000 });
    }
    if (mapId === "230040400") {
      const fixed = await page.evaluate(() => [...document.querySelectorAll("ms-mob")].filter((m) => m._data.mirroring === "fixed").map((m) => {
        const frame = m._data.actions[m.getAttribute("action")].frames[Number(m.getAttribute("frame-index"))];
        return { left: parseFloat(m.shadowRoot.querySelector("canvas").style.left), expected: -frame.origin[0] };
      }));
      assert.ok(fixed.length); assert.ok(fixed.every((m) => m.left === m.expected));
    }
    console.log(`release matrix ${mapId}: ${plan.mobPlan.placements.length} mobs, p95 ${cadence.p95FrameMs.toFixed(1)}ms`);
    await save();
  }
  await next(); await page.setViewportSize({ width: 900, height: 650 }); await ready(page);
  // Use the same fully warmed, densest scene at each heap sample. Test history is disabled.
  const start = performance.now();
  async function sample() {
    const heap = await probe.sample(), metrics = await sceneMetrics(page);
    assert.equal(metrics.retainedTestHistory, 0);
    report.heaps.push({ elapsedMs: performance.now() - start, arrival, ...heap, ...metrics });
    await save();
  }
  await sample();
  do {
    for (let i = 0; i < ids.length; i++) {
      await page.waitForTimeout(durationMs ? 5000 : 100); await next();
    }
    await sample();
    const cadence = await sampleCadence(page, 1000);
    report.heaps.at(-1).cadence = cadence;
    checkCadence(cadence, `arrival-${arrival}`);
    console.log(`release soak ${(performance.now() - start).toFixed(0)}ms, ${arrival - 1} transitions, page ${(report.heaps.at(-1).page.usedSize / 1048576).toFixed(1)}MiB`);
  } while (performance.now() - start < durationMs);
  report.elapsedMs = performance.now() - start;
  const first = report.heaps[0], last = report.heaps.at(-1);
  report.pageHeapGrowthBytes = last.page.usedSize - first.page.usedSize;
  const totalWorkerHeap = (s) => s.workers.reduce((n, w) => n + w.usedSize, 0);
  report.workerHeapGrowthBytes = totalWorkerHeap(last) - totalWorkerHeap(first);
  assert.ok(report.pageHeapGrowthBytes <= budgets.pageHeapGrowthBytes);
  assert.ok(report.workerHeapGrowthBytes <= budgets.workerHeapGrowthBytes);
  for (const h of report.heaps) {
    assert.equal(h.lightDomNodes, first.lightDomNodes); assert.equal(h.canvases, first.canvases);
    assert.equal(h.resources.refs, first.resources.refs);
    assert.ok(h.resources.bytes <= h.resources.config.maxDecodedBytes);
  }
  report.identityHistory = await probe.identityHistory();
  assert.ok(report.identityHistory.page.totalEntries > 0);
  assert.ok(report.identityHistory.workers.some((w) => w.totalEntries > 0));
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(report.performanceFailures, [], "all measured cadence windows must pass");
  report.warnings = warnings; report.complete = true;
  report.qualification = durationMs >= budgets.minQualificationMs && report.elapsedMs >= budgets.minQualificationMs;
  await probe.close(); await save();
});
