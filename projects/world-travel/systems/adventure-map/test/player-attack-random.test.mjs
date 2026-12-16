import test from "node:test";
import assert from "node:assert/strict";
import { ATTACK_RANDOM_LIMIT, ATTACK_RANDOM_MAX_DRAWS, createAttackRandom, createAttackRandomSequence,
  restoreAttackRandom, drawOutcome201, attackNumberJitter } from "../combat/player/player-attack-random.mjs";
import { createContactRandom, drawContactAmount } from "../combat/contact/contact-random.mjs";

test("attack uint32 rejection maps all 201 outcomes without modulo bias", () => {
  assert.equal(ATTACK_RANDOM_LIMIT % 201, 0);
  for (let amount = 0; amount <= 200; amount++) assert.equal(drawOutcome201(createAttackRandomSequence([amount])).amount, amount);
  assert.equal(drawOutcome201(createAttackRandomSequence([ATTACK_RANDOM_LIMIT - 1])).amount, 200);
  const source = createAttackRandomSequence([ATTACK_RANDOM_LIMIT, 0xffffffff, 201]);
  const result = drawOutcome201(source);
  assert.equal(result.amount, 0); assert.equal(result.source.cursor, 3); assert.equal(source.cursor, 0);
});

test("attack exhaustion, malformed state and rejection limits cannot mutate or wrap the source", () => {
  for (const words of [[], Array(ATTACK_RANDOM_MAX_DRAWS).fill(0xffffffff)]) {
    const source = createAttackRandomSequence(words); assert.throws(() => drawOutcome201(source)); assert.equal(source.cursor, 0);
  }
  assert.equal(drawOutcome201(createAttackRandomSequence([...Array(31).fill(0xffffffff), 101])).amount, 101);
  for (const value of [{ ...createAttackRandom(0), cursor: Number.MAX_SAFE_INTEGER },
    { ...createAttackRandom(0), wordState: -1 }, { ...createAttackRandom(0), algorithm: "lcg32-mix-v1" },
    { ...createAttackRandom(0), extra: 1 }, { algorithm: "attack-uint32-sequence-v1", words: [1], cursor: 2 }]) {
    assert.throws(() => drawOutcome201(value));
  }
  const words = [100], source = createAttackRandomSequence(words); words[0] = 200;
  assert.equal(drawOutcome201(source).amount, 100);
});

test("serialized attack state replays exactly, independently of incoming and cosmetic draws", () => {
  let attack = createAttackRandom(123), contact = createContactRandom({ id: "incoming", seed: 456 });
  for (let i = 0; i < 17; i++) attack = drawOutcome201(attack).source;
  let restored = restoreAttackRandom(JSON.parse(JSON.stringify(attack)));
  const untouched = JSON.stringify(attack), contactStart = JSON.stringify(contact);
  for (let i = 1; i <= 20; i++) {
    assert.deepEqual(attackNumberJitter(`1:${i}`, 200), attackNumberJitter(`1:${i}`, 200));
    contact = drawContactAmount(contact).source;
  }
  assert.equal(JSON.stringify(attack), untouched); assert.notEqual(JSON.stringify(contact), contactStart);
  for (let i = 0; i < 300; i++) {
    const a = drawOutcome201(attack), b = drawOutcome201(restored); assert.deepEqual(a, b);
    attack = a.source; restored = b.source;
  }
  assert.equal(attack.cursor, 317); assert.deepEqual(attackNumberJitter("1:1", 0), []);
  assert.equal(attackNumberJitter("1:1", 100).length, 3);
  assert.ok(attackNumberJitter("1:2", 100).every(n => n === 0 || n === 1));
});

test('darkness uses one final 75% MISS table with all 200 amounts, rejection and rollback', () => {
  const words=Array.from({length:800},(_,i)=>i);
  const start=createAttackRandomSequence(words);
  let stream=start;
  for (const i of words) {
    const {amount,source}=drawOutcome201(stream,true);
    assert.equal(amount,i<600 ? 0 : i-599);
    stream=source;
  }
  assert.equal(stream.cursor,800);
  assert.equal(start.cursor,0);
  const replay=createAttackRandomSequence([0xffffffff,600]);
  assert.equal(drawOutcome201(replay,true).source.cursor,2);
  assert.equal(drawOutcome201(replay,true).amount,1);
  assert.equal(drawOutcome201(createAttackRandomSequence([200])).amount,200);
});
