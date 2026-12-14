import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import test from 'node:test';
import {decodePng} from '../../../src/presentation/components/ms-field/test/png-decode.mjs';
import {projectRoot, sha256} from '../scripts/content.mjs';

const dir = resolve(projectRoot, '.work/boss-assets');
const {actions, attacks, audio} = JSON.parse(await readFile(resolve(dir, 'boss.json')));

test('all 32 body frames and 25 attack frames match CMS079 including linked images', async () => {
  const frames = Object.values(actions).flat();
  assert.equal(frames.length, 32);
  for (const attack of Object.values(attacks)) {
    for (const key of ['ball', 'effect', 'hit']) frames.push(...attack[key] ?? []);
  }
  assert.equal(frames.length, 57);
  assert.equal(new Set(frames.map(f => f.key)).size, 57);
  assert.equal(attacks.attack2.hit.filter(f => f.link).length, 6);
  assert.ok([...attacks.attack1.ball, ...attacks.attack1.hit].every(f => !('delay' in f)));
  for (const f of frames) {
    const bytes = await readFile(resolve(dir, 'content/[FSDB]adventure/[resource]Mob', f.key + '.png'));
    assert.equal(sha256(bytes), f.sha256);
    const image = decodePng(bytes);
    assert.deepEqual([image.width, image.height], [f.width, f.height]);
    assert.equal(sha256(image.rgba), f.rgba, f.key);
  }
});

test('all six original sound references resolve offline', async () => {
  assert.equal(Object.keys(audio).length, 6);
  for (const [name, sound] of Object.entries(audio)) {
    const bytes = await readFile(resolve(dir, name + '.mp3'));
    assert.equal(bytes.length, sound.bytes);
    assert.equal(sha256(bytes), sound.sha256);
  }
});
