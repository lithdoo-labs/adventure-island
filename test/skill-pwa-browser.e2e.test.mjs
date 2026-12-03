import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const { chromium } = createRequire(new URL("../loom-realm/apps/pwa/package.json", import.meta.url))("playwright");

test("canonical PWA: X/V cast real Morph actions, retain facing, paint small frames and recover movement", { timeout: 90_000 }, async () => {
  const url = process.env.LOOMREALM_PWA_URL ?? "http://127.0.0.1:4173/pwa/adventure-island/";
  assert.ok(url.endsWith("/pwa/adventure-island/"));
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: "allow", viewport: { width: 900, height: 650 } });
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("response", (response) => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector("ms-avatar")?.getAttribute("data-render-state") === "ready", null, { timeout: 45_000 });
    await page.keyboard.press("KeyV");
    await page.keyboard.press("KeyX");
    assert.equal(await page.locator("ms-morph").count(), 0);
    await page.keyboard.press("KeyC");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("opacity") === "255"
      && !document.querySelector("ms-effect"), null, { timeout: 15_000 });
    await page.evaluate(() => { window.skillTestBody = document.querySelector("ms-morph"); });
    const pose = () => page.evaluate(() => {
      const body = document.querySelector("ms-morph");
      const canvas = body?.shadowRoot?.querySelector("canvas");
      return { action: body?.getAttribute("action"), facing: body?.getAttribute("facing"),
        frame: body?.getAttribute("frame-index"), elapsed: Number(body?.getAttribute("elapsed-ms")),
        sameBody: body === window.skillTestBody,
        x: Number(document.querySelector("ms-world-item")?.getAttribute("world-x")),
        size: canvas ? [canvas.width, canvas.height] : null };
    });
    // Ground movement establishes a facing; subsequent opposite input must not flip the cast.
    await page.keyboard.down("ArrowRight");
    await page.waitForTimeout(100);
    await page.keyboard.up("ArrowRight");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "stand");
    await page.keyboard.press("KeyV");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "snatch");
    assert.equal((await pose()).sameBody, true);
    await page.waitForFunction(() => {
      const effect = document.querySelector("ms-effect");
      const canvas = effect?.shadowRoot?.querySelector("canvas");
      return effect?.getAttribute("frame-index") === "0" && canvas?.width === 1;
    });
    await page.keyboard.down("ArrowLeft");
    await page.keyboard.press("KeyX"); // busy body cannot be replaced
    await page.waitForTimeout(350);
    const during = await pose();
    assert.equal(during.action, "snatch");
    assert.equal(during.facing, "right");
    await page.waitForFunction(() => {
      const effect = document.querySelector("ms-effect");
      const canvas = effect?.shadowRoot?.querySelector("canvas");
      return effect?.getAttribute("data-render-state") === "ready" && canvas?.width > 100;
    });
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "walk");
    await page.keyboard.up("ArrowLeft");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "stand");
    await page.waitForFunction(() => !document.querySelector("ms-effect"));
    assert.notEqual((await pose()).x, during.x, "held input resumes after body end");
    assert.equal((await pose()).facing, "left");

    await page.keyboard.press("KeyX");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "demolition");
    await page.keyboard.down("ArrowRight");
    await page.waitForFunction(() => {
      const body = document.querySelector("ms-morph");
      const canvas = body?.shadowRoot?.querySelector("canvas");
      return body?.getAttribute("action") === "demolition" && body.getAttribute("frame-index") === "3"
        && body.getAttribute("data-render-state") === "ready" && canvas?.width === 1 && canvas?.height === 1;
    });
    const hidden = await pose();
    assert.equal(hidden.sameBody, true);
    assert.equal(hidden.facing, "left");
    assert.deepEqual(hidden.size, [1, 1]);
    assert.equal(await page.locator("ms-effect").count(), 0, "no invented target hit or state effects");
    await page.keyboard.press("KeyC");
    assert.equal(await page.locator("ms-avatar").count(), 0, "manual cancellation respects body occupancy");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "walk");
    await page.keyboard.up("ArrowRight");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "stand");
    await page.keyboard.press("KeyX");
    assert.equal((await pose()).action, "stand", "same skill remains gated after body completion");
    await page.waitForTimeout(950);
    await page.keyboard.press("KeyX");
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "demolition");
    assert.equal((await pose()).sameBody, true);
    await page.waitForFunction(() => document.querySelector("ms-morph")?.getAttribute("action") === "stand");
    await page.keyboard.press("KeyC");
    await page.waitForFunction(() => document.querySelector("ms-avatar")?.getAttribute("data-render-state") === "ready");
    assert.equal(await page.locator("ms-morph").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.loomrealmProduct), "ready");
    assert.deepEqual(failures, []);
  } finally { await browser.close(); }
});
