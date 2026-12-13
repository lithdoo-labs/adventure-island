// Run after all three deterministic World Travel logical hosts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
for (const file of ['lrss-mainchain/host-run.json', 'lrss-transfer/host-roundtrip.json', 'lrss-portal-logical/host-portals.json']) {
  const [current, frozen] = await Promise.all([
    read('.work/' + file), read('lrss-msc/evidence/delivery-20261212/comparisons/' + file),
  ]);
  for (const field of ['mapId', 'ticks', 'admission', 'transfers', 'checkpoints', 'traceSha256']) {
    assert.deepEqual(current[field], frozen[field], file + ' ' + field);
  }
  console.log(file, current.ticks, 'ticks', current.traceSha256);
}
