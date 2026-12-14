import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as reader from '../../src/content/node.mjs';
import * as model from '../../src/content/index.mjs';
import * as oldHash from '../../msc/components/ms-map-adapter/src/hash.mjs';
import * as oldFsdb from '../../msc/components/ms-map-adapter/src/fsdb-reader.mjs';

const version = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

test('historical Node imports retain binding identity without leaking into the browser entry', () => {
  assert.deepEqual(Object.keys(reader).sort(),
    ['contentVersionOf', 'defaultAdventureFsdbRoot', 'projectionHash', 'readMapFacts', 'sha256Hex']);
  const { canonicalJson, ...hash } = oldHash;
  assert.equal(canonicalJson, model.canonicalJson);
  assert.deepEqual({ ...reader }, { ...oldFsdb, ...hash });
  for (const key of Object.keys(reader)) assert.equal(key in model, false, key);
  assert.equal(reader.projectionHash({ z: 2, a: ['地图', 1] }), version('{"a":["地图",1],"z":2}'));
});

test('FSDB keeps raw byte identities, physical line order and absent/empty distinctions', async t => {
  const gameRoot = await mkdtemp(join(tmpdir(), 'content-reader-'));
  t.after(() => rm(gameRoot, { recursive: true, force: true }));
  const root = join(gameRoot, 'content', '[FSDB]adventure');
  const mapId = '900000001';
  const key = 'map.' + mapId;
  assert.equal(reader.defaultAdventureFsdbRoot(gameRoot), root);
  const missing = await reader.readMapFacts({ gameRoot, mapId });
  assert.equal(missing.status, model.SOURCE_ABSENT);
  assert.equal(missing.diagnostics[0].code, 'map-absent');
  await assert.rejects(reader.readMapFacts({ gameRoot, mapId: 'not-a-map' }), /decimal/);

  const record = JSON.stringify({ mapId }) + '\r\n';
  const seat = '{"x":10,"sourceOrder":99}\r\n\r\n[]\r\n{"x":11}\r\n';
  for (const group of ['[struct]map.Map', '[group]map.Seat', '[group]map.Rope', '[resource]Map']) {
    await mkdir(join(root, group), { recursive: true });
  }
  await Promise.all([
    writeFile(join(root, '[struct]map.Map', key + '.json'), record),
    writeFile(join(root, '[group]map.Seat', key + '.jsonl'), seat),
    writeFile(join(root, '[group]map.Rope', key + '.jsonl'), ''),
  ]);
  const facts = await reader.readMapFacts({ gameRoot, mapId });
  assert.deepEqual(await reader.readMapFacts({ fsdbRoot: root, mapId }), facts);
  assert.equal(facts.mapContentVersion, version(record));
  assert.equal(facts.groups.seat.contentVersion, version(seat));
  assert.equal(facts.groups.seat.status, model.SOURCE_PRESENT);
  assert.equal(facts.groups.rope.status, model.SOURCE_EMPTY);
  assert.equal(facts.groups.rope.contentVersion, version(''));
  assert.equal(facts.groups.back.status, model.SOURCE_ABSENT);
  assert.equal(facts.groups.back.contentVersion, null);
  assert.deepEqual(facts.groups.seat.rows.map(row => row.sourceOrder), [0, 3]);
  assert.deepEqual(facts.diagnostics.filter(item => item.group === 'seat').map(item => [item.code, item.sourceOrder]),
    [['jsonl-blank-line', 1], ['jsonl-record-invalid', 2]]);
});
