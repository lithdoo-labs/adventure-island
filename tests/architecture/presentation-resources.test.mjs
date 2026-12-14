import assert from "node:assert/strict";
import test from "node:test";
import { restoreClassicSourceLabels } from "../../src/presentation/build/classic-source-labels.mjs";
import { getRenderResourceService } from "../../src/presentation/resources/render-resource-service.mjs";
import { borrowSharedBitmap, releaseSharedBitmap } from "../../src/presentation/components/ms-field/src/render-resource-service.mjs";
import { resourceReadDiagnostics } from "../../src/presentation/components/ms-field/src/resource-read-pool.mjs";

const modules = [
  ["ms-field", "resources", "resource-read-pool"],
  ["ms-field", "resources", "render-resource-service"],
  ["ms-avatar", "resources", "decoded-resource-owner"],
  ["ms-field", "rendering", "render-preparation"],
  ["ms-avatar", "rendering", "paint-coordinator"],
];

test("component entry points preserve every shared resource and rendering binding", async () => {
  for (const [component, folder, name] of modules) {
    const [legacy, current] = await Promise.all([
      import(`../../src/presentation/components/${component}/src/${name}.mjs`),
      import(`../../src/presentation/${folder}/${name}.mjs`),
    ]);
    assert.ok(Object.keys(current).length, name);
    assert.deepEqual(Object.keys(legacy), Object.keys(current), name);
    for (const key of Object.keys(current)) assert.equal(legacy[key], current[key], name + "." + key);
  }
});

test("a legacy borrow and a shared lease keep the same bitmap alive until both release", async () => {
  const ref = { namespace: "resource.Map", key: "test/0", contentVersion: "sha256:" + "a".repeat(64) };
  let reads = 0, decodes = 0, closes = 0;
  const client = {
    async resource(_database, namespace, key, contentVersion) {
      assert.deepEqual({ namespace, key, contentVersion }, ref);
      reads++;
      return { bytes: new Uint8Array(4), mime: "image/png", contentVersion };
    },
  };
  const hint = {
    width: 1, height: 1,
    async decodeBitmap() {
      decodes++;
      return { width: 1, height: 1, close() { closes++; } };
    },
  };
  const service = getRenderResourceService(client);
  service.configure({ idleTtlMs: 0 });
  const lease = service.acquire(ref, hint);
  const [bitmap, borrowed] = await Promise.all([lease.ready, borrowSharedBitmap(client, ref, undefined, hint)]);
  assert.equal(bitmap, borrowed);
  assert.equal(reads, 1);
  assert.equal(resourceReadDiagnostics(client).reads, 1);
  assert.equal(decodes, 1);
  lease.release();
  assert.equal(closes, 0);
  assert.equal(service.diagnostics().refs, 1);
  releaseSharedBitmap(borrowed);
  assert.equal(closes, 1);
  assert.equal(service.bytes, 0);
});

test("classic bundle labels preserve the original paths without replacing string literals", () => {
  for (const prefix of ["", "../../"]) {
    for (const [component, folder, name] of modules) {
      const path = prefix + "src/presentation/" + folder + "/" + name + ".mjs";
      const line = '  const value = "' + path + '";';
      const expected = prefix + "msc/components/" + component + "/src/" + name + ".mjs";
      assert.equal(restoreClassicSourceLabels("  // " + path + "\n" + line), "  // " + expected + "\n" + line);
    }
  }
});
