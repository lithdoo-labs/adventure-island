import assert from "node:assert/strict";
import test from "node:test";
import { preflightRenderResources } from "../src/render-preparation.mjs";
const image = (width, height, rest = {}) => ({ resource: { namespace: "resource.Mob", key: "mob/1/stand/0", contentVersion: "sha256:" + "a".repeat(64) }, width, height, ...rest });
test("scene preflight counts physical images once while enforcing every consumer size contract", () => {
  assert.deepEqual(preflightRenderResources([image(10, 20), image(10, 20)], 800), { images: 1, bytes: 800 });
  assert.deepEqual(preflightRenderResources([image(2, 3, { exactSize: false, minSize: true }), image(10, 20)], 800), { images: 1, bytes: 800 });
  assert.throws(() => preflightRenderResources([image(10, 20), image(10, 19)], 800), /conflicting/);
  assert.throws(() => preflightRenderResources([image(10, 20), image(11, 20, { exactSize: false })], 900), /extent/);
  assert.throws(() => preflightRenderResources([image(10, 20)], 799), /RESOURCE_LIMIT/);
  assert.throws(() => preflightRenderResources([image(0, 20)], 800), /declaration/);
});
