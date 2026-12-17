import assert from "node:assert/strict";

// The bundle entry resolves the selected installation before starting a session.
// Bound first install separately so it cannot consume the session or travel timeout.
export async function waitForPwaInstallation(page, t) {
  const start = Date.now();
  await page.waitForFunction(() => {
    const state = document.documentElement.dataset.loomrealmProduct;
    return (state === "starting" && document.documentElement.dataset.loomrealmPresentation === "ready")
      || state === "ready" || state === "failed"
      || document.getElementById("adventure-startup")?.dataset.state === "failed";
  }, null, { timeout: 120_000 });
  const status = await page.evaluate(() => ({
    product: document.documentElement.dataset.loomrealmProduct,
    shell: document.getElementById("adventure-startup")?.dataset.state,
  }));
  assert.notEqual(status.shell, "failed", "PWA installation failed");
  assert.notEqual(status.product, "failed", "PWA startup failed");
  t.diagnostic(`PWA installation wait ${Date.now() - start}ms`);
}
