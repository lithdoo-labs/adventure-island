import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {finalizeOfflineRelease} from '../../frameworks/loom-realm/apps/pwa/scripts/finalize-offline-release.mjs';
import {parseLaunch, shellFiles, parseParts, partsIndex, partPath, partSize} from '../../frameworks/loom-realm/apps/pwa/src/offline-format.mjs';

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
  await finalizeOfflineRelease({product, release: releaseNumber(release), assets: dependencies(manifest, product.basePath), bundleParts: true});
  return release;
}

// Offline tools still need the original logical bytes for map audits and provenance.
// Keep just one part in flight and never persist a second bundle in staging.
export async function readInstallation(dir) {
  const read = name => readFile(join(dir, name));
  const {basePath} = JSON.parse(await read('generation.json'));
  const {value} = await parseLaunch((await read('installation-launch.json')).toString('utf8'), basePath);
  return readParts(read, value.offlineRelease);
}

async function readParts(read, meta) {
  const index = await read(partsIndex);
  const descriptor = meta.required.find(file => file.path === partsIndex);
  assert.equal(index.length, descriptor?.bytes, partsIndex);
  assert.equal(createHash('sha256').update(index).digest('hex'), descriptor.sha256, partsIndex);
  const hashes = parseParts(index.toString('utf8'), meta.bundle);
  const output = Buffer.allocUnsafe(meta.bundle.bytes);
  for (const [i, hash] of hashes.entries()) {
    const name = partPath(hash), bytes = await read(name);
    const offset = i * partSize;
    assert.equal(bytes.length, Math.min(partSize, output.length - offset), name);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, name);
    bytes.copy(output, offset);
  }
  assert.equal(createHash('sha256').update(output).digest('hex'), meta.bundle.sha256, 'Reassembled bundle');
  return output;
}

// Validate the bytes actually being distributed, after any staging copies.
// The release job only needs the checked-out framework, not the build toolchain.
export async function loadRelease({read, basePath, appId, expected = process.env.PWA_RELEASE_SEQUENCE}) {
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
  const manifest = JSON.parse(await read('manifest.json'));
  assert.deepEqual(meta.required.map(file => file.path), [...shellFiles, partsIndex, ...dependencies(manifest, basePath)].sort());
  for (const file of meta.required) {
    const bytes = await read(file.path.split('?')[0]);
    assert.equal(bytes.length, file.bytes, file.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.path);
  }
  const bytes = await readParts(read, meta);
  return {launch: value, bytes, offline: {release: meta.release, launchSha256: D}};
}

export function verifyIdentity(launch, bundle) {
  assert.equal(launch.bundleId, bundle.bundleId);
  assert.deepEqual(launch.presentation, bundle.presentation);
}

export async function verifyOfflineRelease({bundle, ...options}) {
  const {launch, offline} = await loadRelease(options);
  verifyIdentity(launch, bundle);
  return offline;
}
