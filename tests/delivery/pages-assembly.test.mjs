import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {assembleSite, config, root, sha} from '../../tools/pages/assemble.mjs';

test('site assembly admits exactly both qualified scopes, APKs and root association files', async () => {
  const apks = resolve(root, '.work/pages/fixture-apks'); await mkdir(apks, {recursive: true});
  for (const product of config.products) await writeFile(resolve(apks, product.id + '.apk'), 'fixture APK for assembly only');
  const output = resolve(root, 'dist/pages-assembly-test');
  const report = await assembleSite({output, apkDirectory: apks, verify: async (_, product) => ({packageId: product.packageId,
    versionCode: 1000000001, certificateSha256: config.certificateSha256})});
  assert.deepEqual(report.products.map(p => p.id), ['world-travel', 'boss-battle']);
  assert.ok(report.totalBytes < 1000000000);
  const travel = JSON.parse(await readFile(resolve(output, 'pwa/world-travel/installation-bundle.json')));
  const maps = travel.content.filter(e => e.namespace === 'struct.AdventureFieldPlan' && e.key !== 'bootstrap');
  assert.equal(maps.length, 271);
  assert.ok(maps.some(e => e.key === 'map221030000'));
  const links = JSON.parse(await readFile(resolve(output, '.well-known/assetlinks.json')));
  assert.deepEqual(links.map(l => l.target.package_name), config.products.map(p => p.packageId));
  assert.ok(Object.keys(report.files).every(name => !/\.(wz|keystore|p12)$/.test(name) && !name.includes('source-assets')));
  for (const [name, identity] of Object.entries(report.files)) {
    const bytes = await readFile(resolve(output, name)); assert.equal(bytes.length, identity.bytes); assert.equal(sha(bytes), identity.sha256);
  }
  await assert.rejects(assembleSite({output: resolve(root, '../outside-pages')}), /below repository dist/);
});
