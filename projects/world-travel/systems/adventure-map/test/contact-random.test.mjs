import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTACT_RANDOM_LIMIT, MAX_CONTACT_RANDOM_DRAWS, createContactRandom, createContactRandomSequence,
  drawContactAmount, drawContactJitter } from '../combat/contact/contact-random.mjs';
const tape = words => createContactRandomSequence({ id: 'results', words });

test('all 201 residues and uint32 acceptance endpoints map without modulo bias', () => {
  assert.equal(CONTACT_RANDOM_LIMIT % 201, 0);
  for (let amount = 0; amount <= 200; amount++) assert.equal(drawContactAmount(tape([amount])).amount, amount);
  assert.equal(drawContactAmount(tape([201])).amount, 0);
  assert.equal(drawContactAmount(tape([CONTACT_RANDOM_LIMIT - 1])).amount, 200);
  const source = tape([CONTACT_RANDOM_LIMIT, 0xffffffff, 1]), result = drawContactAmount(source);
  assert.equal(result.amount, 1); assert.equal(source.cursor, 0); assert.equal(result.source.cursor, 3);
  assert.deepEqual(result.trace.words, [CONTACT_RANDOM_LIMIT, 0xffffffff, 1]);
});

test('exhaustion and bounded rejection fail without advancing the original source', () => {
  for (const words of [[], [0xffffffff]]) {
    const source = tape(words);
    assert.throws(() => drawContactAmount(source), { code: 'CONTACT_RANDOM_SEQUENCE_EXHAUSTED' });
    assert.equal(source.cursor, 0);
  }
  const source = tape(Array(MAX_CONTACT_RANDOM_DRAWS).fill(0xffffffff));
  assert.throws(() => drawContactAmount(source), { code: 'CONTACT_RANDOM_REJECTION_LIMIT' });
  assert.equal(source.cursor, 0);
  assert.equal(drawContactAmount(tape([...Array(31).fill(0xffffffff), 200])).source.cursor, 32);
});

test('seeded streams replay exactly; result and digit jitter consume independent cursors', () => {
  let a = createContactRandom({ id: 'results', seed: 0 }), b = createContactRandom({ id: 'results', seed: 0 });
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const x = drawContactAmount(a), y = drawContactAmount(b); assert.deepEqual(x, y);
    seen.add(x.amount); a = x.source; b = y.source;
  }
  assert.ok(seen.size > 100);
  const jitter = createContactRandom({ id: 'jitter', seed: 321 });
  assert.equal(drawContactJitter(jitter, 0).source, jitter);
  const digits = drawContactJitter(jitter, 3);
  assert.equal(digits.source.cursor, 3); assert.ok(digits.values.every(n => n === 0 || n === 1));
  assert.equal(a.cursor, 300); assert.equal(jitter.cursor, 0);
});

test('source ownership, uint32 shape and input tape immutability are enforced', () => {
  for (const word of [-1, 4294967296, 0.1, Infinity, NaN]) assert.throws(() => tape([word]));
  assert.throws(() => drawContactAmount({ id: 'forged', cursor: 0 }));
  assert.throws(() => createContactRandom({ id: 'seed', seed: -1 }));
  assert.throws(() => drawContactJitter(tape([]), 4));
  const words = [1], source = tape(words); words[0] = 200;
  assert.equal(drawContactAmount(source).amount, 1);
  assert.ok(Object.isFrozen(source.words));
});
