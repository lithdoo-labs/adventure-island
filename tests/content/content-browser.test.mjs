import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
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
      assert.doesNotMatch(path, /^(?:lrss|msc\/components)\//, path);
      assert.doesNotMatch(path, /^src\/content\/(?:fsdb\/|node\.mjs$|identity\/hash\.mjs$)/);
      assert.ok(!path.startsWith(`projects/${sibling}/`), path);
    }
    if (product === 'world-travel') {
      assert.ok(inputs.includes('src/content/map/bounds.mjs'));
      assert.ok(inputs.includes('src/content/identity/canonical-json.mjs'));
    }
  }
});

test('World Travel hosts share gameplay while scene publication stays on the worker side', async () => {
  const base = 'projects/world-travel/systems/adventure-map/';
  async function graph(file) {
    const {metafile} = await build({...browser, entryPoints: [base + file], format: 'esm'});
    return new Set(Object.keys(metafile.inputs));
  }
  const [worker, logical, decision] = await Promise.all([
    graph('subsystem.mjs'), graph('public-host.mjs'), graph('portal/logic/portal-decision.mjs'),
  ]);
  for (const module of ['avatar/actor-tick', 'combat/map-combat-runtime', 'map/map-runtime-state',
    'portal/logic/portal-decision', 'portal/logic/portal-logical-transaction']) {
    const path = base + module + '.mjs';
    assert.ok(worker.has(path) && logical.has(path), path);
  }
  assert.ok(worker.has(base + 'portal/host/portal-handoff.mjs'));
  assert.ok(logical.has(base + 'hosts/logical-host.mjs'));
  for (const path of logical) {
    assert.doesNotMatch(path, /^projects\/boss-battle\/|\/loom-realm\/|@loomrealm/);
    assert.ok(!path.startsWith(base + 'portal/host/'), path);
    assert.ok(!path.startsWith(base + 'presentation/audio/') && !path.includes('/ms-audio/'), path);
    assert.notEqual(path, base + 'map/map-session.mjs');
    assert.notEqual(path, base + 'subsystem.mjs');
  }
  for (const path of decision) {
    assert.ok(path.startsWith(base + 'portal/logic/') || /^src\/simulation\/movement\//.test(path)
      || path === base + 'avatar/movement-field-projection.mjs'
      || path === 'src/simulation/map/portal.mjs'
      || path === base + 'transport/helios-elevator.mjs' || path === 'src/simulation/map/reactor.mjs', path);
  }
  assert.ok(decision.has('src/simulation/map/portal.mjs'));
  for (const name of ['trigger', 'target-resolve', 'decision', 'arrival', 'logical-transaction']) {
    assert.ok(decision.has(base + 'portal/logic/portal-' + name + '.mjs'), name);
  }
});
