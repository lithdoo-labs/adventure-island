import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readReactorTemplate} from '../../../../../src/content/map/reactor.mjs';
import {createReactor, setReactorState, sampleReactor} from '../../../../../src/simulation/map/reactor.mjs';

const raw = JSON.parse(readFileSync(new URL('../../../design/references/M9-HELIOS-REACTOR.json', import.meta.url)));
const template = readReactorTemplate(raw);

test('independent placements share the same visual definition and do not restart an opening', () => {
  const [lower, upper] = template.instances.map(p => createReactor(p.key, template.graph, 1));
  assert.notEqual(lower.key, upper.key);
  const opening = setReactorState(lower, 0, 200);
  assert.equal(setReactorState(opening, 0, 300), opening);
  assert.deepEqual([200,319,320,420,520,620,719,720,999].map(ms => sampleReactor(opening, ms).frame),
    [6,6,5,4,3,2,2,0,0]);
  assert.equal(sampleReactor(upper, 720).state, 1);
  const closing = setReactorState(opening, 1, 1000);
  assert.deepEqual([1000,1100,1200,1300,1400,1499,1500,3000].map(ms => sampleReactor(closing, ms).frame),
    [1,2,3,4,5,5,6,6]);
  assert.equal(sampleReactor(closing, 1500).moving, false);
  assert.throws(() => setReactorState(opening, 1, 10), /Stale/);
  assert.throws(() => setReactorState(opening, 2, 500), /Unknown/);
});

test('content validation rejects dangling frames, duplicate instances and bad timing', () => {
  for (const mutate of [
    r => r.states[0].frame = 7,
    r => r.states[1].transitions[0].frames.push(44),
    r => r.placements.push(r.placements[0]),
    r => r.frames[1].delay = 0,
    r => r.frames[0].sha256 = 'not-a-digest',
  ]) {
    const record = structuredClone(raw);
    mutate(record);
    assert.throws(() => readReactorTemplate(record), TypeError);
  }
});
