import assert from "node:assert/strict";
import test from "node:test";
import { createMapSession } from "../map-session.mjs";
import { captureSnapshot } from "../map-runtime-state.mjs";
import { applySceneEpochToRenderRoot } from "../portal-scene-epoch.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent as buildMob } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { buildCanonicalAdventureFieldPlanContent as buildField } from "../../../scripts/pwa/read-adventure-field-plan.mjs";

const plans = await Promise.all(["230040410", "222010000", "230010000"].map(async (mapId) => {
  const { plan: mobPlan } = await buildMob({ mapId }); return (await buildField({ mapId, mobPlan })).plan;
}));
function prepare(session, plan, now) {
  const epoch = session.nextEpoch();
  return session.prepare(plan, applySceneEpochToRenderRoot(plan.root, epoch), plan.fieldState.player, epoch, now);
}
function arrive(session, plan, now) { const c = prepare(session, plan, now); session.publish(c, () => {}); return c; }

test("atomic A-B-A keeps latest paused business state, allocates fresh visuals and emits only incremental attrs", () => {
  const s = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 });
  const first = arrive(s, plans[0], 0), firstId = s.active.runtime.instanceGeneration;
  for (let i = 0; i < 15; i++) s.tick();
  const before = captureSnapshot(s.active.runtime);
  const patches = s.project(plans[0].fieldState.player);
  assert.ok(patches.length); assert.ok(patches.every((p) => !p.data && !p.children));
  assert.deepEqual(s.project(plans[0].fieldState.player), []);
  arrive(s, plans[1], 100);
  for (let i = 0; i < 30; i++) s.tick();
  assert.equal(s.diagnostics().cached[0].simulationTimeMs, 300, "inactive maps never tick");
  const returned = arrive(s, plans[0], 400);
  assert.equal(returned.cacheResult, "restored"); assert.equal(s.active.runtime.instanceGeneration, firstId);
  assert.deepEqual(captureSnapshot(s.active.runtime), before);
  assert.notDeepEqual(s.active.bindings, first.next.bindings);
  assert.equal(s.diagnostics().cached.length, 1);
  s.close(500); assert.equal(s.diagnostics().activeMapId, null); assert.equal(s.diagnostics().cached.length, 0);
});

test("publication failure preserves active and cached states; elapsed TTL is checked at final preparation", () => {
  const s = createMapSession({ maxInactiveMaps: 1, inactiveTtlMs: 100 });
  arrive(s, plans[0], 0); s.tick(); arrive(s, plans[1], 10);
  const before = s.diagnostics(), candidate = prepare(s, plans[0], 50);
  assert.throws(() => s.publish(candidate, () => { throw new Error("replace failed"); }), /replace failed/);
  assert.deepEqual(s.diagnostics(), before);
  for (let i = 0; i < 10; i++) s.tick();
  const next = arrive(s, plans[0], 110);
  assert.equal(next.cacheResult, "expired"); assert.equal(s.active.runtime.simulationTimeMs, 0);
  assert.notEqual(s.active.runtime.instanceGeneration, before.cached[0].generation);
  assert.equal(s.diagnostics().cached[0].simulationTimeMs, 200);
  s.cleanup(2000); assert.deepEqual(s.diagnostics().cached, []);
});

test("disabled caching recreates only the arrived map and stale staged candidates cannot publish", () => {
  const s = createMapSession({ maxInactiveMaps: 0, inactiveTtlMs: 1000 });
  arrive(s, plans[0], 0); const original = s.active.runtime.instanceGeneration;
  const stale = prepare(s, plans[1], 1); s.tick();
  assert.throws(() => s.publish(stale, () => assert.fail("must not publish")), /stale/);
  arrive(s, plans[1], 2); arrive(s, plans[0], 3);
  assert.ok(s.active.runtime.instanceGeneration > original); assert.deepEqual(s.diagnostics().cached, []);
  assert.equal(s.diagnostics().population, plans[0].mobPlan.placements.length);
});
