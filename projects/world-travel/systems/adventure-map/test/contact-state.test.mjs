import test from 'node:test';
import assert from 'node:assert/strict';
import { createContactRandomSequence } from '../combat/contact/contact-random.mjs';
import { contactFeedback, createContactSession, resetContactContext, setContactAdmission,
  stepContactTick, stepContactTicks } from '../combat/contact/contact-state.mjs';
import { planSchedulerDrain } from '../../../../../src/simulation/movement/simulation-scheduler.mjs';
import { inputFor, stateWith, point, motion } from './contact-state-fixture.mjs';

const feedback = state => contactFeedback(state, { bodyKind: 'avatar', idle: true, skillActive: false });
function advance(state, ticks, input = inputFor) {
  for (let i = 0; i < ticks; i++) state = stepContactTick(state, input(state)).state;
  return state;
}

test('MISS/1/200 commit immutable outcomes and independent digit draws, with no motion mutation', () => {
  for (const amount of [0, 1, 200]) {
    const initial = stateWith([amount]); const input = inputFor(initial), before = structuredClone(input);
    const { state, outcome, reason } = stepContactTick(initial, input);
    assert.equal(reason, 'accepted'); assert.equal(outcome.amount, amount);
    assert.equal(outcome.kind, amount ? 'damage' : 'miss'); assert.equal(outcome.eventId, '0:1');
    assert.equal(outcome.contactAtMs, 0); assert.equal(state.protectionRemainingMs, 1480);
    assert.equal(state.alertRemainingMs, amount ? 4980 : 0); assert.equal(state.numbers[0].ageMs, 20);
    assert.equal(state.resultRandom.cursor, 1); assert.equal(initial.resultRandom.cursor, 0);
    assert.equal(state.jitterRandom.cursor, amount ? String(amount).length : 0);
    assert.deepEqual(outcome.impulseRequest, amount ? { velocityX: 270, velocityY: -270 } : null);
    assert.equal(feedback(state).expression, amount ? 'hit' : 'default');
    assert.deepEqual(input, before);
    input.player.numberAnchor.worldY = -999; assert.equal(outcome.numberAnchor.worldY, -70);
    assert.ok(Object.isFrozen(outcome.numberAnchor)); assert.ok(Object.isFrozen(state.numbers[0]));
    assert.throws(() => { outcome.amount = 99; });
    const left = inputFor(initial); left.player.motion = motion(point(-1));
    assert.equal(stepContactTick(initial, left).outcome.impulseRequest?.velocityX ?? null, amount ? -270 : null);
  }
});

test('continuous damage and MISS accept exactly at 0/1500/3000, never at 1480', () => {
  for (const amount of [0, 1, 200]) {
    let state = stateWith([amount, amount, amount]); const times = [];
    for (let tick = 0; tick <= 150; tick++) {
      const result = stepContactTick(state, inputFor(state)); state = result.state;
      if (result.outcome) times.push(result.outcome.contactAtMs);
      if (tick === 74 || tick === 149) {
        assert.equal(result.reason, 'protected'); assert.equal(state.protectionRemainingMs, 0);
      }
    }
    assert.deepEqual(times, [0, 1500, 3000]); assert.equal(state.eventSequence, 3);
    assert.equal(state.resultRandom.cursor, 3); assert.equal(state.protectionRemainingMs, 1480);
  }
});

test('gray/white phase persists across hits and pauses during MISS and unprotected ticks', () => {
  let state = stateWith([1, 1]); const colors = [];
  for (let i = 0; i < 8; i++) { state = advance(state, 1); colors.push(feedback(state).bodyTint); }
  assert.deepEqual(colors, ['#808080','#808080','#ffffff','#ffffff','#ffffff','#808080','#808080','#808080']);
  state = advance(state, 67);
  assert.equal(state.protectionRemainingMs, 0); assert.equal(state.blinkPhase, 1); assert.equal(state.blinkRemainderMs, 10);
  state = advance(state, 1); assert.equal(feedback(state).bodyTint, '#ffffff'); assert.equal(state.blinkPhase, 2);
  let miss = advance(stateWith([1, 0]), 76);
  assert.equal(miss.lastOutcomeKind, 'miss'); assert.equal(miss.blinkPhase, 1); assert.equal(miss.blinkRemainderMs, 10);
  const phase = [miss.blinkPhase, miss.blinkRemainderMs];
  miss = advance(miss, 100, s => inputFor(s, { candidates: [] }));
  assert.deepEqual([miss.blinkPhase, miss.blinkRemainderMs], phase); assert.equal(feedback(miss).bodyTint, '#ffffff');
});

test('hit expires at 1500 independently of 5000 alert; MISS does not renew alert', () => {
  let state = advance(stateWith([1, 0]), 75);
  assert.equal(feedback(state).expression, 'default'); assert.equal(state.alertRemainingMs, 3500);
  assert.equal(feedback(state).idleAction, 'alert'); state = advance(state, 1);
  assert.equal(state.alertRemainingMs, 3480);
  for (const options of [{ bodyKind: 'morph', idle: true, skillActive: false },
    { bodyKind: 'avatar', idle: false, skillActive: false }, { bodyKind: 'avatar', idle: true, skillActive: true }]) {
    assert.equal(contactFeedback(state, options).idleAction, null);
  }
  state = advance(state, 174, s => inputFor(s, { candidates: [] }));
  assert.equal(state.alertRemainingMs, 0); assert.equal(feedback(state).idleAction, null);
  const hit = advance(stateWith(), 1);
  assert.equal(contactFeedback(hit, { bodyKind: 'morph', idle: true, skillActive: true }).expression, 'default');
  assert.equal(contactFeedback(hit, { bodyKind: 'morph', idle: true, skillActive: true }).bodyTint, '#808080');
});

test('number age starts at 20, is independent of protection and retires at exactly 1000', () => {
  let state = advance(stateWith(), 1); const outcome = state.numbers[0].outcome;
  state = advance(state, 19); assert.equal(state.numbers[0].ageMs, 400);
  state = advance(state, 1); assert.equal(state.numbers[0].ageMs, 420);
  state = advance(state, 28); assert.equal(state.numbers[0].ageMs, 980);
  assert.equal(state.numbers[0].outcome, outcome);
  state = advance(state, 1); assert.deepEqual(state.numbers, []); assert.equal(state.protectionRemainingMs, 500);
});

test('admission, empty-body, anchor, inactive/old-scene and ineligible gates consume no randomness', () => {
  const initial = stateWith([]);
  for (const admission of ['closed', 'loading', 'error']) {
    const state = setContactAdmission(initial, admission), result = stepContactTick(state, inputFor(state));
    assert.equal(result.reason, 'admission-closed'); assert.equal(result.state.resultRandom.cursor, 0);
  }
  for (const [mutate, reason] of [
    [i => { i.player.frame.mainRect = null; }, 'empty-player-body'],
    [i => { i.player.numberAnchor = null; }, 'anchor-unavailable'],
    [i => { i.candidates[0].active = false; }, 'no-contact'],
    [i => { i.candidates[0].sceneEpoch = 1; }, 'no-contact'],
    [i => { i.candidates[0].frame.eligible = false; }, 'no-contact'],
    [i => { i.candidates = []; }, 'no-contact']]) {
    const input = inputFor(initial); mutate(input); const result = stepContactTick(initial, input);
    assert.equal(result.reason, reason); assert.equal(result.outcome, null); assert.equal(result.state.resultRandom.cursor, 0);
  }
  const hit = advance(stateWith(), 1);
  for (const admission of ['loading', 'error']) {
    const hidden = setContactAdmission(hit, admission), next = advance(hidden, 1);
    assert.equal(next.protectionRemainingMs, 1460); assert.equal(next.alertRemainingMs, 4960);
    assert.equal(next.numbers[0].ageMs, 40); assert.equal(next.resultRandom.cursor, 1);
  }
});

test('stable source order selects one current active candidate regardless of input array order', () => {
  const initial = stateWith([200]), input = inputFor(initial), first = input.candidates[0];
  const second = { ...first, instanceId: 'mob:2', sourcePlacementId: 'placement:2', sourceOrder: 2 };
  const stale = { ...first, sourceOrder: 0, sceneEpoch: 9 };
  input.candidates = [second, stale, first]; const result = stepContactTick(initial, input);
  assert.equal(result.outcome.sourcePlacementId, 'placement:1'); assert.equal(result.state.resultRandom.cursor, 1);
  input.candidates = [first, second]; assert.deepEqual(stepContactTick(initial, input), result);
  input.candidates = [first, { ...second, sourceOrder: 1 }]; assert.throws(() => stepContactTick(initial, input), /ambiguous/);
});

test('eight actual snapshots equal eight single ticks; discarded wall time and zero ticks do not age state', () => {
  const initial = stateWith(), inputs = Array.from({ length: 8 }, (_, n) => inputFor(initial, { tick: n }));
  assert.deepEqual(stepContactTicks(initial, inputs).state, advance(initial, 8));
  assert.equal(stepContactTicks(initial, []).state, initial);
  const drain = planSchedulerDrain(10000); assert.equal(drain.ticksToRun, 8); assert.equal(drain.discardedTicks, 492);
  const actual = stepContactTicks(initial, inputs.slice(0, drain.ticksToRun)).state;
  assert.equal(actual.protectionRemainingMs, 1340); assert.equal(actual.numbers[0].ageMs, 160);
  assert.throws(() => stepContactTicks(initial, [...inputs, inputFor(initial, { tick: 8 })]));
});

test('body changes retain numbers; successful teleport/scene clears them but preserves player clocks and RNG', () => {
  const hit = advance(stateWith(), 1);
  for (const kind of ['body', 'teleport', 'scene']) {
    const state = resetContactContext(hit, { kind, sceneEpoch: kind === 'scene' ? 1 : 0 });
    for (const key of ['nextTick', 'eventSequence', 'resultRandom', 'jitterRandom', 'protectionRemainingMs',
      'alertRemainingMs', 'blinkPhase', 'blinkRemainderMs', 'lastOutcomeKind']) assert.equal(state[key], hit[key]);
    assert.equal(state.geometryRevision, 1); assert.equal(state.numbers.length, kind === 'body' ? 1 : 0);
    assert.equal(state.admission, kind === 'scene' ? 'loading' : 'ready');
    assert.throws(() => stepContactTick(state, inputFor(hit)), /stale/);
    assert.equal(advance(state, 1).protectionRemainingMs, 1460);
  }
  assert.throws(() => resetContactContext(hit, { kind: 'scene', sceneEpoch: 0 }));
  assert.throws(() => resetContactContext(hit, { kind: 'body', sceneEpoch: 1 }));
});

test('scene epoch and event sequence produce monotonic, nonreused event identities', () => {
  let state = advance(stateWith([1, 200]), 75);
  state = resetContactContext(state, { kind: 'scene', sceneEpoch: 9 }); state = setContactAdmission(state, 'ready');
  const result = stepContactTick(state, inputFor(state));
  assert.equal(result.outcome.eventId, '9:2'); assert.equal(result.outcome.randomTrace.cursorBefore, 1);
});

test('prepare/commit publishes once; retry reuses stored outcome and superseded candidates are stale', () => {
  const initial = stateWith([200]), session = createContactSession(initial);
  const old = session.prepare([inputFor(initial)]), latest = session.prepare([inputFor(initial)]);
  assert.equal(session.snapshot(), initial); assert.equal(session.commit(old).kind, 'stale');
  const committed = session.commit(latest); assert.equal(committed.kind, 'committed');
  assert.equal(committed.outcomes.length, 1); const outcome = committed.outcomes[0];
  assert.equal(session.commit(latest).kind, 'stale'); assert.equal(session.commit({}).kind, 'stale');
  // A renderer failure after commit does not call prepare again or roll back.
  for (let retry = 0; retry < 3; retry++) assert.equal(session.snapshot().numbers[0].outcome, outcome);
  assert.equal(session.snapshot().resultRandom.cursor, 1);
  const protectedTick = session.prepare([inputFor(session.snapshot())]);
  assert.deepEqual(session.commit(protectedTick).outcomes, []);
});

test('admission changes, successful transitions and close invalidate pending candidates', () => {
  for (const change of [s => { s.setAdmission('loading'); s.setAdmission('ready'); },
    s => s.transition({ kind: 'body' }), s => s.transition({ kind: 'teleport' }),
    s => s.transition({ kind: 'scene', sceneEpoch: 1 })]) {
    const initial = stateWith(), session = createContactSession(initial), ticket = session.prepare([inputFor(initial)]);
    change(session); assert.equal(session.commit(ticket).kind, 'stale'); assert.equal(session.snapshot().resultRandom.cursor, 0);
  }
  const initial = stateWith(), session = createContactSession(initial), ticket = session.prepare([inputFor(initial)]);
  session.close(); assert.equal(session.snapshot(), null); assert.throws(() => session.commit(ticket), /closed/);
  assert.throws(() => session.prepare([]), /closed/);
});

test('RNG/jitter exhaustion and a bad later tick never half-commit a batch', () => {
  const emptyJitter = createContactRandomSequence({ id: 'jitter', words: [] });
  for (const initial of [stateWith([]), stateWith([200], { jitterRandom: emptyJitter })]) {
    const session = createContactSession(initial);
    assert.throws(() => session.prepare([inputFor(initial)]), /EXHAUSTED/);
    assert.equal(session.snapshot(), initial); assert.equal(session.snapshot().resultRandom.cursor, 0);
    assert.equal(initial.eventSequence, 0); assert.deepEqual(initial.numbers, []);
  }
  const initial = stateWith(), session = createContactSession(initial);
  assert.throws(() => session.prepare([inputFor(initial), inputFor(initial, { tick: 2 })]), /stale/);
  assert.equal(session.snapshot(), initial);
  assert.equal(session.commit(session.prepare([inputFor(initial)])).outcomes[0].amount, 1);
});

test('invalid identities, counters, stale ticks and unbounded candidate lists fail before draw', () => {
  const initial = stateWith([]);
  for (const mutate of [i => { i.tick = 1; }, i => { i.sceneEpoch = 1; }, i => { i.geometryRevision = 1; },
    i => { i.player.targetId = 'another-player'; }, i => { i.candidates = Array(129).fill(i.candidates[0]); },
    i => { i.player.numberAnchor.worldY = NaN; }]) {
    const input = inputFor(initial); mutate(input); assert.throws(() => stepContactTick(initial, input));
    assert.equal(initial.resultRandom.cursor, 0);
  }
  for (const options of [{ eventSequence: Number.MAX_SAFE_INTEGER }, { nextTick: Math.floor(Number.MAX_SAFE_INTEGER / 20) }]) {
    const state = stateWith([], options); assert.throws(() => stepContactTick(state, inputFor(state)), /exhausted/);
  }
});

test('many events keep only live numbers and never accumulate a deduplication/history collection', () => {
  let state = stateWith(Array(30).fill(1)); let maxNumbers = 0;
  for (let tick = 0; tick < 2250; tick++) { state = advance(state, 1); maxNumbers = Math.max(maxNumbers, state.numbers.length); }
  assert.equal(state.eventSequence, 30); assert.equal(maxNumbers, 1); assert.deepEqual(state.numbers, []);
  assert.deepEqual(Object.keys(state).sort(), ['sceneEpoch','targetId','admission','nextTick','eventSequence','geometryRevision',
    'resultRandom','jitterRandom','protectionRemainingMs','lastOutcomeKind','alertRemainingMs','blinkPhase','blinkRemainderMs','numbers'].sort());
});
