import assert from "node:assert/strict";
import test from "node:test";
import { fixturePlan } from "./mob-plan-fixture.mjs";
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot } from "../map/map-runtime-state.mjs";
import { stepMobSimulation } from "../combat/mob/mob-simulation.mjs";
import { mobSpeed } from "../map/map-simulation-plan.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent as build } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { PUBLISHED_FIELD_PLAN_MAP_IDS } from "../../../scripts/pwa/read-adventure-field-plan.mjs";

test("fixed patrol ticks reflect ground endpoints and restore free RNG/velocity/phase exactly", () => {
  const plan = fixturePlan(), runtime = createMapRuntime(plan, createMapInstanceAllocator());
  const ground = runtime.mobs[0], route = plan.routes[0];
  ground.motion.distancePx = route.lengthPx - 0.1; ground.motion.direction = 1;
  stepMobSimulation(runtime);
  assert.equal(ground.motion.direction, -1); assert.ok(ground.motion.distancePx < route.lengthPx);
  assert.notEqual(runtime.mobs[1].motion.rngState, plan.placements[1].seed32);
  assert.deepEqual(runtime.mobs[2].motion, { kind: "stationary", offsetX: 0 });
  const saved = captureSnapshot(runtime), restored = restoreSnapshot(plan, saved).runtime;
  for (let i = 0; i < 500; i++) { stepMobSimulation(runtime); stepMobSimulation(restored); }
  assert.deepEqual(captureSnapshot(restored), captureSnapshot(runtime));
  assert.equal(saved.simulationTimeMs, 20); assert.throws(() => stepMobSimulation(runtime, 21), /20ms/);
});

test("all admitted real-map populations remain valid after deterministic ground/air/water patrol", async () => {
  const allocator = createMapInstanceAllocator(); let count = 0, airMoved = false, waterMoved = false;
  for (const mapId of PUBLISHED_FIELD_PLAN_MAP_IDS) {
    const { plan } = await build({ mapId }), runtime = createMapRuntime(plan, allocator), before = captureSnapshot(runtime);
    for (let i = 0; i < 300; i++) stepMobSimulation(runtime);
    const after = captureSnapshot(runtime); count += after.mobs.length;
    for (let i = 0; i < runtime.mobs.length; i++) {
      const mob = runtime.mobs[i];
      if (mob.motion.kind !== "free") continue;
      const speed = mobSpeed(plan, plan.templates.find((t) => t.templateId === mob.templateId));
      assert.ok(Math.hypot(mob.motion.velocityX, mob.motion.velocityY) <= speed + 1e-9);
      const moved = mob.motion.worldX !== before.mobs[i].motion.worldX && mob.motion.worldY !== before.mobs[i].motion.worldY;
      if (plan.mapEnvironment.swim) waterMoved ||= moved; else airMoved ||= moved;
    }
  }
  assert.equal(count, 2133); assert.ok(airMoved && waterMoved);
});
