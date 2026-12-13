import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = { absWorkingDir: root, platform: 'browser', bundle: true, write: false, metafile: true };

test('the content model bundles and runs without Node, DOM, products or rendering modules', async () => {
  const result = await build({ ...browser, entryPoints: ['src/content/index.mjs'], format: 'iife', globalName: 'Content' });
  const inputs = Object.keys(result.metafile.inputs);
  assert.ok(inputs.includes('src/content/validation/validate.mjs'));
  assert.ok(inputs.includes('src/content/map/resolve.mjs'));
  for (const name of inputs) {
    assert.match(name, /^src\/content\//);
    assert.doesNotMatch(name, /\/(?:fsdb\/|node\.mjs$|identity\/hash\.mjs$)/);
  }
  const model = runInNewContext(result.outputFiles[0].text + '\nContent');
  assert.equal(model.canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(model.portalVisualName(2), 'pv');
  assert.equal(model.cameraRectFromFootholds([{ x1: 0, x2: 40, y1: 0, y2: 0 }]).right, 30);
});

test('both product workers stay independent of Node content readers and the sibling product', async () => {
  for (const [product, system, sibling] of [
    ['world-travel', 'adventure-map', 'boss-battle'],
    ['boss-battle', 'boss-map', 'world-travel'],
  ]) {
    const entry = `projects/${product}/systems/${system}/subsystem.mjs`;
    const { metafile } = await build({ ...browser, entryPoints: [entry], format: 'esm' });
    const inputs = Object.keys(metafile.inputs);
    assert.ok(inputs.includes(entry), entry);
    assert.ok(inputs.includes('src/content/map/world-order.mjs'), entry);
    for (const path of inputs) {
      assert.ok(!path.startsWith('msc/components/ms-map-adapter/'), path);
      assert.doesNotMatch(path, /^src\/content\/(?:fsdb\/|node\.mjs$|identity\/hash\.mjs$)/);
      assert.ok(!path.startsWith(`projects/${sibling}/`) || path.startsWith('projects/world-travel/loom-realm/'), path);
    }
    if (product === 'world-travel') {
      assert.ok(inputs.includes('src/content/map/bounds.mjs'));
      assert.ok(inputs.includes('src/content/identity/canonical-json.mjs'));
    }
  }
});
