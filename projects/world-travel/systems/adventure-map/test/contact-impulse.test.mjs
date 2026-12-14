import test from 'node:test';
import assert from 'node:assert/strict';
import { applyContactOutcomeToMovement, mergeContactImpulse } from '../combat/contact/contact-impulse.mjs';
import { createContactSession } from '../combat/contact/contact-state.mjs';
import { movementIntentFromHeld } from '../../../../../src/simulation/movement/movement-intent.mjs';
import { inputFor, stateWith } from './contact-state-fixture.mjs';
import { movement, outcome, step, ground, empty, idle } from './contact-impulse-fixture.mjs';

test('ground/prone/seat damage clears support and fall accumulation without a second integration', () => {
  for (const mode of ['stand', 'prone', 'sit']) {
    const before = movement({ mode, locomotion: mode, velocityX: 180, velocityY: 100,
      tickIndex: 9, simulationTimeMs: 180, fallTerminalTicks: 40, fallLanding: { damage: 20 },
      seat: mode === 'sit' ? { id: 1, x: 0, y: 0 } : null });
    const after = applyContactOutcomeToMovement(before, outcome());
    assert.equal(after.velocityX, 270); assert.equal(after.velocityY, -270);
    for (const key of ['worldX', 'worldY', 'tickIndex', 'simulationTimeMs', 'medium', 'layer', 'platform', 'spacePlatform', 'facing']) {
      assert.equal(after[key], before[key], key);
    }
    assert.equal(after.contact, null); assert.equal(after.grounded, false); assert.equal(after.seat, null);
    assert.equal(after.fallTerminalTicks, 0); assert.equal(after.fallLanding, null); assert.equal(after.mode, 'jump');
    assert.equal(before.grounded, true); assert.ok(Object.isFrozen(after));
    const next = step(after, idle, ground);
    assert.equal(next.tickIndex, 10); assert.equal(next.simulationTimeMs, 200);
    assert.ok(next.worldY < after.worldY); assert.equal(next.grounded, false);
  }
});

test('air velocities merge each axis: weak/strong same direction, opposed and zero requests', () => {
  for (const [current, request, expected] of [[100, -270, -170], [-400, -270, -400], [-100, -270, -270],
    [-100, 270, 170], [400, 270, 400], [100, 270, 270], [400, -270, 130], [-400, 270, -130], [100, 0, 100]]) {
    const before = movement({ grounded: false, contact: null, velocityX: current, velocityY: current });
    const after = mergeContactImpulse(before, { velocityX: request, velocityY: request });
    assert.equal(after.velocityX, expected); assert.equal(after.velocityY, expected);
    assert.equal(after.mode, expected < 0 ? 'jump' : 'fall');
  }
});

test('water ground clears speed; free swimming retains speed and uses the water solver next tick', () => {
  for (const grounded of [true, false]) {
    const before = movement({ medium: 'water', mode: grounded ? 'stand' : 'swim', grounded,
      contact: grounded ? movement().contact : null, velocityX: -100, velocityY: 100, jumpRepeatMs: 100 });
    const after = applyContactOutcomeToMovement(before, outcome());
    assert.equal(after.medium, 'water'); assert.equal(after.mode, 'swim'); assert.equal(after.locomotion, 'swim');
    assert.equal(after.velocityX, grounded ? 270 : 170); assert.equal(after.velocityY, grounded ? -270 : -170);
    assert.equal(after.jumpRepeatMs, 100); assert.equal(after.worldY, 0);
    const next = step(after); assert.equal(next.medium, 'water'); assert.equal(next.mode, 'swim');
    // Float brake 20 + buoyant force 24, rather than land gravity 40.
    assert.equal(next.velocityY, after.velocityY + 44); assert.equal(next.tickIndex, 1);
    assert.equal(next.worldY, (after.velocityY + next.velocityY) * 0.01);
  }
});

test('rope/ladder damage detaches while MISS leaves movement and timers untouched', () => {
  for (const l of [0, 1]) {
    const before = movement({ grounded: false, contact: null, mode: 'climb', locomotion: 'climb',
      ropeContact: { id: 1, l }, velocityX: 100, velocityY: 150, fallTerminalTicks: 7 });
    assert.equal(applyContactOutcomeToMovement(before, outcome(0)), before);
    const after = applyContactOutcomeToMovement(before, outcome());
    assert.equal(after.ropeContact, null); assert.equal(after.velocityX, 270); assert.equal(after.velocityY, -120);
    assert.equal(after.mode, 'jump'); assert.equal(after.fallTerminalTicks, 0);
  }
});

test('regrabbing uses existing ascent/descent rules without a new immunity timer', () => {
  const ropes = { segments: [{ stableId: 'rope:1', sourceOrder: 0, id: 1, x: 0, y1: -100, y2: 100, page: 2, l: 0, uf: 0 }] };
  const after = applyContactOutcomeToMovement(movement({ grounded: false, contact: null, mode: 'climb', ropeContact: { id: 1 } }), outcome());
  const up = movementIntentFromHeld(['up']);
  assert.equal(step(after, up, empty, ropes).ropeContact, null);
  const falling = Object.freeze({ ...after, worldX: 0, worldY: 0, velocityX: 0, velocityY: 10, mode: 'fall' });
  assert.equal(step(falling, up, empty, ropes).mode, 'climb');
});

test('existing drop-through ignore survives the hit and clears only on later landing', () => {
  const after = applyContactOutcomeToMovement(movement({ grounded: false, contact: null,
    worldY: -1, velocityY: 100, ignoredFootholdId: 1 }), outcome());
  assert.equal(after.ignoredFootholdId, 1);
  const footholds = { segments: [...ground.segments, { ...ground.segments[0], id: 2, y1: 100, y2: 100 }] };
  let state = after;
  for (let i = 0; i < 100 && !state.grounded; i++) state = step(state, idle, footholds);
  assert.equal(state.contact?.footholdId, 2); assert.equal(state.ignoredFootholdId, null);
  assert.equal(state.fallLanding, null);
});

test('MISS and absent event are exact no-ops even for seat/prone/water states', () => {
  for (const before of [movement({ mode: 'prone' }), movement({ seat: { id: 1 }, mode: 'sit' }),
    movement({ medium: 'water', jumpRepeatMs: 200 })]) {
    assert.equal(applyContactOutcomeToMovement(before, null), before);
    assert.equal(applyContactOutcomeToMovement(before, outcome(0)), before);
  }
});

test('only newly committed outcomes feed the impulse; renderer retry has no motion side effect', () => {
  const initial = stateWith([200]), session = createContactSession(initial), ticket = session.prepare([inputFor(initial)]);
  let state = movement(), count = 0;
  for (const event of session.commit(ticket).outcomes) { state = applyContactOutcomeToMovement(state, event); count++; }
  const applied = state;
  for (const event of session.commit(ticket).outcomes) { state = applyContactOutcomeToMovement(state, event); count++; }
  assert.equal(count, 1); assert.equal(state, applied);
  assert.equal(session.snapshot().numbers[0].outcome.amount, 200); assert.equal(state.tickIndex, 0);
});

test('bad outcome or movement fails without mutation', () => {
  const before = movement(), event = outcome();
  for (const bad of [{ ...event, amount: 201 }, { ...event, rulesVersion: 'old' },
    { ...event, impulseRequest: { velocityX: 100, velocityY: -270 } },
    { ...outcome(0), impulseRequest: event.impulseRequest }]) assert.throws(() => applyContactOutcomeToMovement(before, bad));
  for (const invalid of [{ velocityX: NaN }, { worldX: Infinity }, { medium: 'vacuum' }]) {
    assert.throws(() => applyContactOutcomeToMovement({ ...before, ...invalid }, event));
  }
  assert.equal(before.velocityX, 0); assert.equal(before.grounded, true);
});
