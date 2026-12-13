import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import test from 'node:test';
import { buildMapProjection } from '../../msc/components/ms-map-adapter/src/index.mjs';
import { resetSyntheticFsdb, writeSyntheticMap } from '../../msc/components/ms-map-adapter/test/fixtures/synthetic-fsdb.mjs';

// Captured on M4 a825f096 using the default synthetic map (900000001).
// A malformed group and an empty group can paint alike but admit differently.
const cases = [
  ['normal', {}, true, '943b948d571a9dde6a1c79600d62e36bff31d52cfdf4b1bbe9a459b966785ad2'],
  ['animated', { animatedBack: true, animatedObj: true, includeSeat: true, authoredSourceOrder: 777 }, true, 'aa6c4523aa04a9b0a712c7874e4484662032ff84d995f0b81876b04581b37403'],
  ['malformed', { malformedTile: true }, false, '38af41efb27b7c3cf8639cf050273c6b3a183f8c059c979628b4b86ccaabadd2'],
  ['empty', { emptyTile: true }, true, '38af41efb27b7c3cf8639cf050273c6b3a183f8c059c979628b4b86ccaabadd2'],
  ['absent', { omitTile: true }, true, 'b15cb653a420455a6d28ad46109a8cd004c4760205944028a86ea048fafd6864'],
  ['missing frame', { omitTileFrame: true }, false, '475ecee895d30b2871e7b85862fec69e66fd87e4a182a71ac6b406458b0a65bb'],
  ['missing resource', { missingResource: true }, false, '475ecee895d30b2871e7b85862fec69e66fd87e4a182a71ac6b406458b0a65bb'],
  ['missing animation', { animatedBack: true, missingAnimatedBackResource: true }, false, '783b4237922918b469fd7c795dda676d9addc96fa02bda62ff41d58f19d60242'],
];

for (const [label, options, ok, digest] of cases) {
  test(`M4 projection and content closure remain stable for ${label}`, async t => {
    const suiteId = `content-${process.pid}-${label.replaceAll(' ', '-')}`;
    const fsdbRoot = await resetSyntheticFsdb(suiteId);
    t.after(() => rm(fsdbRoot, { recursive: true, force: true }));
    const fixture = await writeSyntheticMap({ suiteId, ...options });
    const { projection, closure } = await buildMapProjection(fixture);
    assert.equal(projection.hash, 'sha256:' + digest);
    assert.equal(closure.ok, ok);
  });
}
