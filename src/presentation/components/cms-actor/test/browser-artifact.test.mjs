import {worldTravelRoot} from "../../../../../tests/helpers/world-travel-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const componentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = worldTravelRoot;
const loomRealmRoot = path.join(repoRoot, "../../frameworks/loom-realm");

async function importLoomRealmInternal(module) {
  const { pathToFileURL } = await import("node:url");
  return import(pathToFileURL(path.join(loomRealmRoot, "packages", "renderer", "dist", "internal", `${module}.js`)).href);
}

test("checked-in classic-script artifact is byte-identical to a fresh bundle", () => {
  const build = path.join(componentRoot, "scripts", "build.mjs");
  execFileSync(process.execPath, [build, "--check"], { cwd: componentRoot, stdio: "pipe" });
});

test("classic entry registers cms-actor and carries no module syntax", async () => {
  const source = await readFile(path.join(componentRoot, "browser", "cms-actor.browser.js"), "utf8");
  assert.match(source, /customElements\.define\("cms-actor"/);
  assert.doesNotMatch(source, /(^|\n)\s*(import|export)\s[{"'\s(]/);
  assert.match(source, /^\/\*! cms-actor browser entry \(classic script; no module loader\)\./);
});

test("presentation.json is a valid Web Presentation Config v1 declaration", async () => {
  const { validateWebPresentationConfigV1 } = await importLoomRealmInternal("web-presentation-config");
  const config = JSON.parse(await readFile(path.join(componentRoot, "presentation.json"), "utf8"));
  const validated = validateWebPresentationConfigV1(config);
  assert.equal(validated.formatVersion, 1);
  assert.deepEqual(validated.styles, []);
  assert.deepEqual(validated.scripts, [
    { databasePath: "adventure", namespace: "resource.Presentation", key: "cms-actor/cms-actor.browser.js" },
  ]);
});

test("prepareWebPresentationV1 resolves the script ref with frozen MIME essence and version", async () => {
  const { prepareWebPresentationV1 } = await importLoomRealmInternal("web-presentation-config");
  const { createHash } = await import("node:crypto");
  const config = JSON.parse(await readFile(path.join(componentRoot, "presentation.json"), "utf8"));
  const scriptBytes = await readFile(path.join(componentRoot, "browser", "cms-actor.browser.js"));
  const contentVersion = `sha256:${createHash("sha256").update(scriptBytes).digest("hex")}`;
  const prepared = await prepareWebPresentationV1(config, async (ref) => {
    assert.deepEqual(ref, { databasePath: "adventure", namespace: "resource.Presentation", key: "cms-actor/cms-actor.browser.js" });
    return { contentVersion, mime: "text/javascript; charset=utf-8", browserSource: "http://127.0.0.1:1/presentation/cms-actor/cms-actor.browser.js" };
  });
  assert.equal(prepared.styles.length, 0);
  assert.equal(prepared.scripts.length, 1);
  assert.equal(prepared.scripts[0].contentVersion, contentVersion);
  assert.equal(prepared.scripts[0].mime, "text/javascript; charset=utf-8");
});

test("prepareWebPresentationV1 rejects the script ref with a wrong MIME essence", async () => {
  const { prepareWebPresentationV1 } = await importLoomRealmInternal("web-presentation-config");
  const config = JSON.parse(await readFile(path.join(componentRoot, "presentation.json"), "utf8"));
  await assert.rejects(
    () => prepareWebPresentationV1(config, async () => ({
      contentVersion: `sha256:${"0".repeat(64)}`,
      mime: "application/javascript",
      browserSource: "http://127.0.0.1:1/x.js",
    })),
    /Invalid prepared bootstrap resource/,
  );
});

test("final canvas safety and decode concurrency are independent of atlas byte limits", async () => {
  const { COMPOSITE_CANVAS_LIMITS, MAX_CONCURRENT_DECODES } = await import("../src/cms-actor.mjs");
  const { AVATAR_PLAN_LIMITS } = await import("../src/avatar-model.mjs");
  assert.ok(COMPOSITE_CANVAS_LIMITS.maxDevicePixelRatio >= 2
    && COMPOSITE_CANVAS_LIMITS.maxDevicePixelRatio <= 16);
  assert.ok(Number.isSafeInteger(COMPOSITE_CANVAS_LIMITS.maxDevicePixels)
    && COMPOSITE_CANVAS_LIMITS.maxDevicePixels > 0);
  assert.ok(COMPOSITE_CANVAS_LIMITS.maxDeviceWidth * COMPOSITE_CANVAS_LIMITS.maxDeviceHeight
    >= COMPOSITE_CANVAS_LIMITS.maxDevicePixels);
  assert.ok(MAX_CONCURRENT_DECODES >= 1
    && MAX_CONCURRENT_DECODES <= AVATAR_PLAN_LIMITS.maxLayersPerFrame);
  assert.equal(AVATAR_PLAN_LIMITS.maxDecodedFrameBytes, undefined,
    "atlas page decoding must not have an estimated sprite-byte cap");
});
