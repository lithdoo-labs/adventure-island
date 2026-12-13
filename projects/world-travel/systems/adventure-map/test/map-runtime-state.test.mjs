import assert from "node:assert/strict";
import test from "node:test";
import { fixturePlan, planInput } from "./mob-plan-fixture.mjs";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { captureSnapshot, restoreSnapshot, createMapRuntime, createMapInstanceAllocator, mobPosition, mobActionFrame } from "../map/map-runtime-state.mjs";

test("snapshots own mutable state; restoring preserves identity, free goals/RNG/velocity and phase", () => {
  const plan = fixturePlan(), allocator = createMapInstanceAllocator(), active = createMapRuntime(plan, allocator);
  active.simulationTimeMs = 400;
  active.mobs[0].motion.distancePx = 65; active.mobs[0].actionElapsedMs = 120;
  Object.assign(active.mobs[1].motion, { worldX: 60, worldY: 35, velocityX: 12, velocityY: -8,
    goalX: 70, goalY: 80, goalRemainingMs: 1234, rngState: 98765, facing: "right" });
  active.mobs[1].actionElapsedMs = 317;
  const snapshot = captureSnapshot(active), original = structuredClone(snapshot);
  active.mobs[1].motion.worldX++;
  assert.deepEqual(snapshot, original); assert.ok(Object.isFrozen(snapshot.mobs[1].motion));
  const restored = restoreSnapshot(plan, JSON.parse(JSON.stringify(snapshot)));
  assert.equal(restored.kind, "restored"); assert.equal(restored.runtime.plan, plan);
  assert.notEqual(restored.runtime.mobs, snapshot.mobs);
  assert.deepEqual(captureSnapshot(restored.runtime), snapshot);
  assert.deepEqual(mobPosition(plan, restored.runtime.mobs[0]), { worldX: 75, worldY: 75, supportId: 2 });
  assert.deepEqual(mobActionFrame(plan, restored.runtime.mobs[0]), { frameIndex: 1, elapsedMs: 120 });
  restored.runtime.mobs[1].motion.rngState = 123;
  assert.equal(snapshot.mobs[1].motion.rngState, 98765);
  assert.equal(createMapRuntime(plan, allocator).instanceGeneration, 2);
});

test("invalid persisted state becomes a typed miss; bad plans and unknown exceptions still throw", () => {
  const plan = fixturePlan(), active = createMapRuntime(plan, createMapInstanceAllocator());
  const snapshot = captureSnapshot(active);
  const corruptions = [
    (s) => { s.mobs[0] = null; }, (s) => { s.mobs[0] = {}; },
    (s) => { s.mobs.pop(); }, (s) => { s.mobs[1].placementId = s.mobs[0].placementId; },
    (s) => { s.mobs[1].motion.rngState = 0; }, (s) => { s.mobs[1].motion.velocityX = 101; },
    (s) => { s.mobs[1].motion.goalRemainingMs = 5001; }, (s) => { s.mobs[1].motion.goalX = 201; },
    (s) => { s.mobs[1].motion.worldY = NaN; }, (s) => { s.mobs[0].motion.distancePx = 81; },
    (s) => { s.mobs[0].motion.routeId = "other"; }, (s) => { s.mobs[2].action = "fly"; },
    (s) => { s.mobs[1].motion.kind = "swim"; }, (s) => { s.instanceGeneration++; },
    (s) => { s.mobs[0].motion.distancePx = 0; s.mobs[0].motion.direction = -1; },
    (s) => { s.mobs[1].bodyKey = "retired"; }, (s) => { s.player = {}; },
    (s) => { s.simulationTimeMs = Infinity; }, (s) => { s.compatibilityStamp = "bad"; },
  ];
  for (const corrupt of corruptions) {
    const copy = structuredClone(snapshot); corrupt(copy);
    assert.equal(restoreSnapshot(plan, copy).kind, "invalid-snapshot");
  }
  assert.equal(restoreSnapshot(plan, null).kind, "invalid-snapshot");
  assert.throws(() => restoreSnapshot({ ...plan, formatVersion: 1 }, snapshot));
  const exceptional = { ...snapshot, get mobs() { throw new Error("unexpected bug"); } };
  assert.throws(() => restoreSnapshot(plan, exceptional), /unexpected bug/);
});

test("free-water speed cap uses the plan environment and restore consumes no random values", () => {
  const input = planInput(); input.mapEnvironment.swim = 1; const plan = buildMapSimulationPlan(input);
  const active = createMapRuntime(plan, createMapInstanceAllocator()), mob = active.mobs[1];
  assert.equal(mob.motion.rngState, plan.placements[1].seed32);
  mob.motion.velocityX = 71; assert.throws(() => captureSnapshot(active), /velocity/);
  mob.motion.velocityX = 70; const snap = captureSnapshot(active);
  for (let i = 0; i < 3; i++) assert.deepEqual(captureSnapshot(restoreSnapshot(plan, snap).runtime), snap);
});

test("freeze-first phase is zero and frame boundaries remain deterministic", () => {
  const input = planInput(); delete input.templateSources[0].frames[0].properties.delay;
  const plan = buildMapSimulationPlan(input), active = createMapRuntime(plan, createMapInstanceAllocator());
  const ground = active.mobs[0]; ground.action = "stand";
  assert.deepEqual(mobActionFrame(plan, ground), { frameIndex: 0, elapsedMs: 0 });
  ground.actionElapsedMs = 1; assert.throws(() => captureSnapshot(active), /zero phase/);
  ground.action = "move";
  for (const [elapsed, frameIndex] of [[0, 0], [99, 0], [100, 1], [199, 1], [200, 0]]) {
    ground.actionElapsedMs = elapsed; assert.equal(mobActionFrame(plan, ground).frameIndex, frameIndex);
  }
});

test("generation allocator survives cancellation and restore never reinitializes instances", () => {
  const allocator = createMapInstanceAllocator(), plan = fixturePlan();
  const a = createMapRuntime(plan, allocator); allocator.allocate();
  const b = createMapRuntime(plan, allocator);
  assert.equal(b.instanceGeneration, 3); assert.notEqual(a.mobs[0].instanceId, b.mobs[0].instanceId);
  assert.equal(restoreSnapshot(plan, captureSnapshot(a)).runtime.instanceGeneration, 1);
  assert.equal(allocator.allocate(), 4);
});
