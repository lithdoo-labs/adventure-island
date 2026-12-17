import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {finalizeOfflineRelease} from '../../frameworks/loom-realm/apps/pwa/scripts/finalize-offline-release.mjs';
import {parseLaunch, shellFiles} from '../../frameworks/loom-realm/apps/pwa/src/offline-format.mjs';

// The publishing workflow owns one sequence shared by both scopes. Local
// preview origins have independent histories and do not publish to Pages.
export function releaseNumber(value = process.env.PWA_RELEASE_SEQUENCE ?? String(Date.now())) {
  const number = Number(value);
  assert.ok(Number.isSafeInteger(number) && number > 0 && String(number) === String(value),
    'PWA_RELEASE_SEQUENCE must be a positive safe integer');
  return number;
}

function dependencies(manifest, scope) {
  for (const key of ['id', 'scope', 'start_url']) assert.equal(manifest[key], scope);
  assert.deepEqual(manifest.icons.map(icon => icon.sizes).sort(), ['192x192', '512x512']);
  return ['bootstrap.js', 'manifest.json', ...manifest.icons.map(icon => icon.src)];
}

export async function sealProduct(product, release = releaseNumber()) {
  const manifest = JSON.parse(await readFile(join(product.outputDir, 'manifest.json'), 'utf8'));
  await finalizeOfflineRelease({product, release: releaseNumber(release), assets: dependencies(manifest, product.basePath)});
  return release;
}

// Validate the bytes actually being distributed, after any staging copies.
// The release job only needs the checked-out framework, not the build toolchain.
export async function verifyOfflineRelease({read, basePath, appId, bundle, expected = process.env.PWA_RELEASE_SEQUENCE}) {
  const raw = await read('installation-launch.json');
  const {value, D} = await parseLaunch(raw.toString('utf8'), basePath);
  const meta = value.offlineRelease;
  assert.ok(meta, 'Missing offline seal for ' + basePath);
  if (expected !== undefined) assert.equal(meta.release, releaseNumber(expected), 'Unexpected release sequence');
  const generation = JSON.parse(await read('generation.json'));
  assert.equal(generation.appId, appId);
  assert.equal(meta.appId, appId);
  assert.equal(generation.basePath, basePath);
  assert.equal(meta.generation, generation.generation);
  assert.equal(value.bundleId, bundle.bundleId);
  assert.deepEqual(value.presentation, bundle.presentation);
  const manifest = JSON.parse(await read('manifest.json'));
  assert.deepEqual(meta.required.map(file => file.path), [...shellFiles, ...dependencies(manifest, basePath)].sort());
  for (const file of [meta.bundle, ...meta.required]) {
    const bytes = await read(file.path.split('?')[0]);
    assert.equal(bytes.length, file.bytes, file.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.path);
  }
  return {release: meta.release, launchSha256: D};
}
