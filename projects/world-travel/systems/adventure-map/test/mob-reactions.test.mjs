import test from "node:test";
import assert from "node:assert/strict";
import { planInput } from "./mob-plan-fixture.mjs";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot, mobPosition, mobFacing, mobActionFrame } from "../map/map-runtime-state.mjs";
import { stepMobSimulation } from "../combat/mob/mob-simulation.mjs";
import { createMapAttackState, stepMapAttackTick } from "../combat/map-attack-runtime.mjs";
import { beginPlayerAttack } from "../combat/player/player-attack-state.mjs";
import { createAttackRandomSequence } from "../combat/player/player-attack-random.mjs";
import { selectMobContactFrame } from "../combat/contact/contact-frame-selection.mjs";
import { buildCanonicalAdventureSkillContent } from "../../../scripts/pwa/read-adventure-skill-content.mjs";
import { assertPublishedPlayerAttackContent } from "../../../scripts/pwa/validate-player-attack-content.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";

const contentPlan = assertPublishedPlayerAttackContent((await buildCanonicalAdventureSkillContent()).entries);
function fixture({ kind = 2, words = [101], count = 0, swim = 0, noFlip = false, edit = () => {} } = {}) {
  const input = planInput(); input.mapEnvironment.swim = swim;
  input.placements = [input.placements[kind]];
  if (noFlip) input.templateSources[kind].record.info.noFlip = 1;
  for (const source of input.templateSources) for (const frame of source.frames) {
    if (frame.action === "hit1") frame.properties.delay = 300;
    if (frame.action === "die1") frame.properties.delay = 450;
  }
  edit(input);
  const plan = buildMapSimulationPlan(input), runtime = createMapRuntime(plan, createMapInstanceAllocator(), { attackRngState: createAttackRandomSequence(words) });
  runtime.mobs[0].combat.skillHitCount = count;
  const state = createMapAttackState(runtime, { contentPlan, sceneEpoch: 1 });
  return { runtime, state, sequence: 0, results: [] };
}
const mob = w => w.runtime.mobs[0];
function start(w, skillId = "5121005", facing = "left") {
  const activeCast = { sceneEpoch: 1, serial: w.state.lastCastSerial + 1, skillId, facing,
    attackSpeed: 6, startedAtMs: w.state.atMs, elapsedMs: 0 };
  const r = beginPlayerAttack(w.state, activeCast, { ready: true, crossMapPreparing: false });
  assert.equal(r.accepted, true); w.state = r.state;
}
function tick(w, overrides = {}) {
  stepMobSimulation(w.runtime);
  const p = mobPosition(w.runtime.plan, mob(w));
  const result = stepMapAttackTick(w.runtime, w.state, { sceneEpoch: 1, mapGeneration: 1,
    atMs: w.state.atMs + 20, player: { worldX: p.worldX + (w.state.cast?.facing === "right" ? -100 : 100), worldY: p.worldY },
    cancel: null, eventSequence: w.sequence, numberSlots: 8, ...overrides });
  w.state = result.state; w.sequence = result.eventSequence; w.results.push(...result.outcomes);
  return result;
}
function until(w, time) { while (w.state.atMs < time) assert.equal(tick(w).kind, "stepped"); }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("actual DR-02 transaction commits count/pose/RNG together; new hit starts at zero and integrates only next tick", () => {
  const w = fixture(); start(w); until(w, 260);
  const x = mobPosition(w.runtime.plan, mob(w)).worldX;
  tick(w);
  assert.equal(mob(w).action, "hit1"); assert.equal(mob(w).actionElapsedMs, 0);
  assert.equal(mob(w).combat.skillHitCount, 1); assert.equal(w.runtime.attackRngState.cursor, 1);
  assert.equal(mob(w).combat.reactionFacing, "right"); assert.equal(mobPosition(w.runtime.plan, mob(w)).worldX, x);
  tick(w); near(mobPosition(w.runtime.plan, mob(w)).worldX, x - 2.52);
  assert.equal(mob(w).actionElapsedMs, 20);
  const saved = captureSnapshot(w.runtime), state = w.state;
  const stale = stepMapAttackTick(w.runtime, state, { sceneEpoch: 1, mapGeneration: 1, atMs: state.atMs });
  assert.equal(stale.kind, "stale"); assert.deepEqual(captureSnapshot(w.runtime), saved);
});

test("stationary recoil integrates final 5ms to exactly 21.125px, persists after hit and never springs back", () => {
  const w = fixture(); start(w); until(w, 280); const x = mobPosition(w.runtime.plan, mob(w)).worldX;
  until(w, 600); assert.equal(mob(w).combat.recoil.elapsedMs, 320);
  until(w, 620); near(mobPosition(w.runtime.plan, mob(w)).worldX, x - 21.125);
  assert.equal(mob(w).combat.recoil, null);
  until(w, 880); assert.equal(mob(w).action, "stand"); assert.equal(mob(w).actionElapsedMs, 0);
  until(w, 1000); near(mob(w).motion.offsetX, -21.125);
});

test("MISS preserves a running hit/recoil; low positive restarts hit but preserves recoil age; high replaces it", () => {
  const miss = fixture({ words: [101, 0] }); start(miss); until(miss, 280); start(miss); until(miss, 560);
  assert.equal(mob(miss).actionElapsedMs, 280); assert.equal(mob(miss).combat.recoil.elapsedMs, 280);
  assert.equal(mob(miss).combat.skillHitCount, 1);
  const low = fixture({ words: [101, 100] }); start(low); until(low, 280); start(low); until(low, 560);
  assert.equal(mob(low).actionElapsedMs, 0); assert.equal(mob(low).combat.recoil.elapsedMs, 280);
  const high = fixture({ words: [101, 101] }); start(high); until(high, 280); start(high, "5121005", "right"); until(high, 560);
  assert.deepEqual(mob(high).combat.recoil, { direction: 1, elapsedMs: 0 });
  assert.equal(mob(high).combat.reactionFacing, "left");
});

test("third skill settlement freezes the final hit facing, clears low-damage recoil, excludes contact and retires once at die end", () => {
  const w = fixture({ words: [101, 100], count: 1 }); start(w); until(w, 280);
  start(w, "5121005", "right"); until(w, 560);
  assert.equal(mob(w).combat.life, "dying"); assert.equal(mob(w).action, "die1"); assert.equal(mob(w).actionElapsedMs, 0);
  assert.equal(mob(w).combat.reactionFacing, "left"); assert.equal(mob(w).combat.recoil, null);
  assert.equal(selectMobContactFrame(w.runtime.plan, mob(w)).eligible, false);
  assert.equal(w.results.at(-1).lethal, undefined);
  until(w, 1440); assert.equal(mob(w).combat.life, "dying"); assert.equal(mobActionFrame(w.runtime.plan, mob(w)).frameIndex, 1);
  until(w, 1460); assert.deepEqual(mob(w).combat, { life: "retired", skillHitCount: 3, pose: "none", reactionFacing: null, recoil: null });
  assert.equal(mob(w).action, null); assert.equal(mob(w).actionElapsedMs, 0); assert.equal(mobActionFrame(w.runtime.plan, mob(w)), null);
  const saved = structuredClone(mob(w)); start(w, "5121004"); until(w, 3260);
  assert.deepEqual(mob(w), saved); assert.equal(w.runtime.attackRngState.cursor, 2); assert.equal(w.runtime.mobs.length, 1);
});

test("terminal high damage starts recoil during die and never resumes patrol; noFlip freezes source-facing", () => {
  for (const noFlip of [false, true]) {
    const w = fixture({ words: [200], count: 2, noFlip }); start(w); until(w, 280);
    assert.equal(mob(w).combat.life, "dying"); assert.deepEqual(mob(w).combat.recoil, { direction: -1, elapsedMs: 0 });
    assert.equal(mobFacing(w.runtime.plan, mob(w)), noFlip ? "left" : "right");
    const x = mobPosition(w.runtime.plan, mob(w)).worldX; until(w, 620);
    near(mobPosition(w.runtime.plan, mob(w)).worldX, x - 21.125); assert.equal(mob(w).action, "die1");
    until(w, 1180); assert.equal(mob(w).combat.life, "retired");
  }
});

test("ground recoil uses horizontal slope distance, clamps without bouncing, and restores inward patrol only next tick", () => {
  const w = fixture({ kind: 0 }); start(w); until(w, 280);
  mob(w).motion.distancePx = 50; mob(w).motion.direction = -1;
  const startPosition = mobPosition(w.runtime.plan, mob(w)); tick(w);
  near(mobPosition(w.runtime.plan, mob(w)).worldX, startPosition.worldX - 2.52);
  near(mobPosition(w.runtime.plan, mob(w)).worldY, startPosition.worldY - 2.52);
  mob(w).motion.distancePx = 0.1; tick(w);
  assert.equal(mob(w).motion.distancePx, 0); assert.equal(mob(w).motion.direction, 1); assert.equal(mob(w).combat.recoil, null);
  until(w, 880); assert.equal(mob(w).motion.distancePx, 0); assert.equal(mob(w).actionElapsedMs, 0);
  tick(w); assert.ok(mob(w).motion.distancePx > 0);
  const right = fixture({ kind: 0, count: 2 }); start(right, "5121005", "right"); until(right, 280);
  mob(right).motion.distancePx = right.runtime.plan.routes[0].lengthPx - 0.1; tick(right);
  assert.equal(mob(right).motion.direction, -1); assert.equal(mob(right).combat.recoil, null); assert.equal(mob(right).combat.life, "dying");
});

test("air and water hit zero patrol velocity, pause goal/RNG/lease, recoil only X, then resume from zero without a new goal", () => {
  for (const swim of [0, 1]) {
    const w = fixture({ kind: 1, swim }); start(w); until(w, 280);
    const m = mob(w).motion, saved = { ...m };
    assert.equal(m.velocityX, 0); assert.equal(m.velocityY, 0);
    until(w, 880);
    const after = mob(w).motion;
    for (const key of ["worldY", "goalX", "goalY", "goalRemainingMs", "rngState", "velocityX", "velocityY"]) assert.equal(after[key], saved[key], key);
    near(after.worldX, saved.worldX - 21.125); assert.equal(mob(w).action, "fly"); assert.equal(mob(w).actionElapsedMs, 0);
    tick(w); assert.equal(after.rngState, saved.rngState); assert.equal(after.goalRemainingMs, saved.goalRemainingMs - 20);
    assert.ok(Math.hypot(after.velocityX, after.velocityY) > 0);
    captureSnapshot(w.runtime);
  }
});

test("free and stationary clamps stop recoil; authored stationary spawns outside VR are preserved", () => {
  const free = fixture({ kind: 1 }); start(free); until(free, 280);
  mob(free).motion.worldX = free.runtime.plan.placements[0].roamingBounds.left + 0.1;
  const y = mob(free).motion.worldY; tick(free);
  assert.equal(mob(free).motion.worldX, free.runtime.plan.placements[0].roamingBounds.left);
  assert.equal(mob(free).motion.worldY, y); assert.equal(mob(free).combat.recoil, null);
  const fixed = fixture({ edit(input) { input.placements[0].x = -150; input.placements[0].fh = 0; } });
  start(fixed); until(fixed, 300);
  assert.equal(mobPosition(fixed.runtime.plan, mob(fixed)).worldX, -150); assert.equal(mob(fixed).combat.recoil, null);
  captureSnapshot(fixed.runtime);
});

test("snapshot v3 preserves reaction ages, independent RNG and offsets; v1 and inconsistent combat combinations explicitly miss", () => {
  const w = fixture(); start(w); until(w, 400); const saved = captureSnapshot(w.runtime);
  assert.equal(saved.formatVersion, 3); assert.equal(saved.attackRngState.cursor, 1);
  const restored = restoreSnapshot(w.runtime.plan, JSON.parse(JSON.stringify(saved))).runtime;
  assert.deepEqual(captureSnapshot(restored), saved);
  for (let i = 0; i < 40; i++) { stepMobSimulation(w.runtime); stepMobSimulation(restored); }
  assert.deepEqual(captureSnapshot(restored), captureSnapshot(w.runtime));
  const corruptions = [s => { s.formatVersion = 2; },s => { s.formatVersion = 1; delete s.attackRngState; }, s => { s.mobs[0].combat.skillHitCount = 3; },
    s => { s.mobs[0].combat.pose = "none"; }, s => { s.mobs[0].combat.reactionFacing = null; },
    s => { s.mobs[0].combat.recoil.elapsedMs = 325; }, s => { s.mobs[0].combat.recoil.direction = 0; },
    s => { s.mobs[0].actionElapsedMs = 600; }, s => { s.mobs[0].action = "stand"; },
    s => { s.attackRngState.cursor = 10; }, s => { s.mobs[0].motion.offsetX = -1000; }, s => { s.mobs.pop(); }];
  for (const corrupt of corruptions) { const s = structuredClone(saved); corrupt(s); assert.equal(restoreSnapshot(w.runtime.plan, s).kind, "invalid-snapshot"); }
  const free = fixture({ kind: 1 }); start(free); until(free, 280);
  const bad = structuredClone(captureSnapshot(free.runtime)); bad.mobs[0].motion.velocityX = 1;
  assert.equal(restoreSnapshot(free.runtime.plan, bad).kind, "invalid-snapshot");
});

test("failed multi-target node leaves all motion/poses/counts/RNG intact and cancels attack; stale scene cannot replay", () => {
  const w = fixture({ words: [101], edit(input) {
    input.placements.push({ ...input.placements[0], sourceIndex: 3 });
  } }); start(w); until(w, 260);
  stepMobSimulation(w.runtime); const saved = captureSnapshot(w.runtime);
  const input = { sceneEpoch: 1, mapGeneration: 1, atMs: 280, player: { worldX: 110, worldY: 50 }, cancel: null, eventSequence: 0, numberSlots: 8 };
  const failed = stepMapAttackTick(w.runtime, w.state, input);
  assert.equal(failed.kind, "error"); assert.equal(failed.state.cast, null); assert.deepEqual(captureSnapshot(w.runtime), saved);
  const stale = stepMapAttackTick(w.runtime, w.state, input); assert.equal(stale.kind, "stale");
  assert.deepEqual(captureSnapshot(w.runtime), saved);
});

test("real hit 8220001 lasts 700ms and real overridden die 3210450 retires at 900ms without wrapping", async () => {
  // These map choices come from the published content audit, not fabricated source durations.
  for (const [mapId, templateId, action, duration, life, pose, count] of [
    ["211040101", "8220001", "hit1", 700, "alive", "hit", 1],
    ["230010000", "3210450", "die1", 900, "dying", "die", 3],
  ]) {
    const { plan } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId });
    const runtime = createMapRuntime(plan, createMapInstanceAllocator()), target = runtime.mobs.find(m => m.templateId === templateId);
    assert.ok(target, `${templateId} must be admitted on ${mapId}`);
    target.action = action; target.actionElapsedMs = 0;
    target.combat = { life, pose, skillHitCount: count, reactionFacing: "left", recoil: null };
    for (let i = 0; i < duration / 20 - 1; i++) stepMobSimulation(runtime);
    assert.equal(target.action, action); assert.equal(target.actionElapsedMs, duration - 20);
    stepMobSimulation(runtime); assert.equal(target.actionElapsedMs, 0);
    assert.equal(target.combat.pose, life === "dying" ? "none" : "patrol"); captureSnapshot(runtime);
  }
});


test("third X ending in MISS preserves only residual recoil, never restarts a finished impulse", () => {
  for (const recent of [false,true]) {
    const words=recent?[0,0,0,0,0,0,200,0]:[200,0,0,0,0,0,0,0];
    const w=fixture({words,count:2});start(w,"5121004");until(w,1780);
    assert.equal(mob(w).combat.life,"alive");until(w,1800);
    assert.equal(mob(w).combat.life,"dying");assert.equal(mob(w).combat.skillHitCount,3);
    assert.equal(mob(w).combat.recoil?.elapsedMs ?? null,recent?180:null);
    assert.equal(w.runtime.attackRngState.cursor,8);
    const saved=captureSnapshot(w.runtime);assert.equal(saved.formatVersion,3);
    assert.deepEqual(captureSnapshot(restoreSnapshot(w.runtime.plan,saved).runtime),saved);
  }
});
