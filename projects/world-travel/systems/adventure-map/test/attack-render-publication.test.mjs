import test from "node:test";
import assert from "node:assert/strict";
import { content } from "../../../test/m84-feedback-fixture.mjs";
import { createMapSession } from "../map/map-session.mjs";
import { createAttackRenderPublisher, createAttackFeedbackProjection } from "../presentation/combat/attack-feedback-projection.mjs";
import { createAttackFeedback, advanceAttackFeedback, commitAttackFeedback, clearAttackFeedback } from "../combat/player/attack-feedback.mjs";
import { createAttackRandomSequence } from "../combat/player/player-attack-random.mjs";
import { beginPlayerAttack } from "../combat/player/player-attack-state.mjs";
import { mobPosition, captureSnapshot } from "../map/map-runtime-state.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";

const { plan: mobPlan } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "230010000" });
const { plan } = await buildCanonicalAdventureFieldPlanContent({ mapId: mobPlan.mapId, mobPlan });
function setup() {
  const session = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 });
  const c = session.prepare(plan, plan.root, plan.fieldState.player, session.nextEpoch(), 0); session.publish(c, () => {});
  const runtime = session.active.runtime; runtime.attackRngState = createAttackRandomSequence(Array(8).fill(1));
  runtime.mobs.forEach(m => m.combat.skillHitCount = 2);
  let attack = session.createAttackState({ contentPlan: content, sceneEpoch: 0 });
  attack = beginPlayerAttack(attack, { serial: 1, skillId: "5121004", sceneEpoch: 0, attackSpeed: 6, facing: "left", startedAtMs: 0, elapsedMs: 0 },
    { ready: true, crossMapPreparing: false }).state;
  return { session, root: c.renderRoot, attack, feedback: createAttackFeedback({ runtime, contentPlan: content, sceneEpoch: 0 }),
    publisher: createAttackRenderPublisher(content) };
}
function until(w, time) {
  while (w.attack.atMs < time) {
    w.session.tick(); const runtime = w.session.active.runtime;
    w.feedback = advanceAttackFeedback(w.feedback, runtime, w.feedback.atMs + 20);
    const p = mobPosition(runtime.plan, runtime.mobs[0]);
    const r = w.session.settleAttack(w.attack, { sceneEpoch: 0, mapGeneration: runtime.instanceGeneration,
      atMs: w.attack.atMs + 20, player: { worldX: p.worldX + 100, worldY: p.worldY }, cancel: null,
      eventSequence: w.attack.eventSequenceFloor, numberSlots: 8 - w.feedback.numbers.length });
    assert.equal(r.kind, "stepped"); w.attack = r.state; w.feedback = commitAttackFeedback(w.feedback, runtime, r);
  }
}
const prepare = w => w.publisher.prepare({ session: w.session, root: w.root, player: plan.fieldState.player, feedback: w.feedback });
const publish = w => { const c = prepare(w); c.publish(root => { w.root = root; }); return c; };

test("one scene candidate merges target attachments, foreground numbers and death/retirement; failed publication is retryable", () => {
  const w = setup(); until(w, 540);
  const targetId = w.feedback.hits[0].targetInstanceId, binding = w.session.active.bindings[targetId];
  const oldRoot = w.root, oldAttrs = w.session.active.attrs, failed = prepare(w);
  assert.throws(() => failed.publish(() => { throw new Error("publication failed"); }), /publication failed/);
  assert.equal(w.root, oldRoot); assert.equal(w.session.active.attrs, oldAttrs);
  const accepted = publish(w); const byKey = new Map(w.root.children.map(n => [n.key, n]));
  const host = byKey.get(binding.hostKey), hit = byKey.get(w.feedback.hits[0].key), marker = byKey.get(w.feedback.markers[0].key);
  assert.equal(host.children[0].attrs.action, "hit1"); assert.ok(Number(host.attrs["stack-rank"]) < Number(hit.attrs["stack-rank"]));
  assert.ok(Number(hit.attrs["stack-rank"]) < Number(marker.attrs["stack-rank"]));
  assert.equal(w.session.active.ranks.orderedKeys.at(-1), w.root.children.find(n => n.tag === "ms-damage-number").key);
  assert.throws(() => accepted.publish(() => assert.fail("old publication must not run")), /stale/);
  until(w, 1800); const death = publish(w);
  assert.ok(death.removeKeys.includes(hit.key)); assert.ok(death.removeKeys.includes(marker.key));
  assert.ok(!w.root.children.some(n => n.tag === "ms-effect"));
  assert.equal(w.root.children.find(n => n.key === binding.hostKey).children[0].attrs.action, "die1");
  const target = w.session.active.runtime.mobs.find(m => m.instanceId === targetId);
  while (target.combat.life !== "retired") until(w, w.attack.atMs + 20);
  const before = captureSnapshot(w.session.active.runtime), retirement = prepare(w);
  assert.ok(retirement.removeKeys.includes(binding.hostKey));
  assert.throws(() => retirement.publish(() => { throw new Error("retirement failure"); }), /retirement failure/);
  assert.deepEqual(captureSnapshot(w.session.active.runtime), before);
  const retry = publish(w); assert.ok(retry.removeKeys.includes(binding.hostKey));
  assert.ok(!w.root.children.some(n => n.key === binding.hostKey));
  assert.equal(w.session.active.scene.isCurrent(targetId, binding), false);
});

test("stale render candidate is rejected BEFORE external publication and projection never advances business/RNG", () => {
  const w = setup(); until(w, 540); const before = captureSnapshot(w.session.active.runtime);
  prepare(w); prepare(w); assert.deepEqual(captureSnapshot(w.session.active.runtime), before);
  const pending = prepare(w); until(w, 560);
  assert.throws(() => pending.publish(() => assert.fail("must reject before publish")), /stale/);
  publish(w); assert.equal(w.feedback.hits[0].ageMs, 20);
  until(w, 580); const attrs = prepare(w);
  assert.equal(attrs.structural, false); assert.ok(attrs.patches.some(p => p.attrs.set["elapsed-ms"]));
  attrs.publish((root, update) => { assert.equal(update.structural, false); w.root = root; });
  w.feedback = clearAttackFeedback(w.feedback, { numbers: true }); w.publisher.clear();
  publish(w); assert.ok(!w.root.children.some(n => ["ms-effect", "ms-damage-number"].includes(n.tag)));
});

test('a monster casting on the same serial as a player hit keeps all attached layers on retry', () => {
  const w = setup();
  until(w, 540);
  const {runtime, bindings} = w.session.active;
  const hit = w.feedback.hits[0];
  const attack = createAttackFeedbackProjection(content).project(w.feedback, runtime);
  const effects = ['effect', 'ball', 'hit', 'caster', 'buff'].map((key, componentIndex) => ({
    key, componentIndex, orderSerial: hit.castSerial, relation: 'after',
    owner: {kind: 'mob', instanceId: hit.targetInstanceId},
  }));
  const prepare = () => w.session.prepareRender(plan.fieldState.player, effects, attack.dynamics);
  const pending = prepare(), retry = prepare();
  assert.deepEqual(pending.ranks.orderedKeys, retry.ranks.orderedKeys);
  const host = bindings[hit.targetInstanceId].hostKey;
  const ranks = retry.ranks.ranks;
  for (const {key} of effects) {
    assert.ok(Number(ranks[host]) < Number(ranks[key]));
    assert.ok(Number(ranks[key]) < Number(ranks[hit.key]));
  }
  retry.commit();
  assert.throws(() => pending.commit(), /stale/);
  w.session.close(540);
});
