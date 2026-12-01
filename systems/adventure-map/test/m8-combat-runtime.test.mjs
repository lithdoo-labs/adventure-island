import assert from "node:assert/strict";
import test from "node:test";

import {
  acceptPlayerHit,
  createCombatRuntime,
  createTestOutcomeProvider,
  handleM8ControlEvent,
  requestM8Skill,
  retireCombatScene,
  stepCombatRuntime,
  toggleSuperTransform,
  M8_SKILLS,
} from "../combat-runtime.mjs";
import {
  applyMobHit,
  createMobPool,
  mobContactAtPlayer,
  stepMobPool,
} from "../mob-runtime.mjs";

const VERSION = `sha256:${"1".repeat(64)}`;

function frame(delayMs = 100, bodyRect = { left: -20, top: -40, right: 20, bottom: 0 }) {
  return Object.freeze({
    frame: "0", width: 40, height: 40, origin: Object.freeze([20, 40]), delayMs,
    bodyRect: bodyRect === null ? null : Object.freeze(bodyRect),
    resourceMember: "mob/1/stand/0",
    resource: Object.freeze({ namespace: "resource.MobPack", key: "mob/1", contentVersion: VERSION }),
  });
}

function plan({ pushed = 50, bodyRect = undefined } = {}) {
  const body = bodyRect === undefined ? { left: -20, top: -40, right: 20, bottom: 0 } : bodyRect;
  return Object.freeze({
    formatVersion: 1,
    mapId: "1",
    templates: Object.freeze([Object.freeze({
      mobId: "1", name: "fixture", pushed, bodyAttack: true, defaultAction: "stand",
      timingCompleteActions: Object.freeze(["stand", "hit1", "die1"]),
      actions: Object.freeze({
        stand: Object.freeze([frame(100, body)]),
        attack1: Object.freeze([frame(500, body)]),
        hit1: Object.freeze([frame(300, body)]),
        die1: Object.freeze([frame(400, body)]),
      }),
    })]),
    placements: Object.freeze([Object.freeze({
      placementId: "mob:map1:0", sourceIndex: 0, mobId: "1", x: 100, y: 100,
      footholdId: 1, layer: 0, platform: 1, sortKey: -100, facing: "right", hidden: false,
    })]),
  });
}

const player = Object.freeze({ worldX: 0, worldY: 100, facing: "right", locomotion: "stand", layer: 0, zM: 1 });
const movement = Object.freeze({ worldX: 0, worldY: 100, velocityX: 0, velocityY: 0, medium: "land" });

test("C/X/V only consume non-repeat down edges and form gates both attacks", () => {
  const mobs = createMobPool(plan());
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: [1, 2, 3, 4] }) });
  assert.equal(handleM8ControlEvent(runtime, { action: "up", button: "west", repeat: false }, { mobPool: mobs, player }).accepted, false);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "west", repeat: true }, { mobPool: mobs, player }).accepted, false);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "east", repeat: false }, { mobPool: mobs, player }).accepted, false);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "west", repeat: false }, { mobPool: mobs, player }).accepted, true);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "east", repeat: false }, { mobPool: mobs, player }).accepted, true);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "north", repeat: false }, { mobPool: mobs, player }).accepted, true);
});

test("one multi-line cast accepts MISS, 37, 100, 1 and dies exactly on the third positive line", () => {
  const mobs = createMobPool(plan());
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: ["miss", 37, 100, 1] }) });
  toggleSuperTransform(runtime);
  const request = requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { mobPool: mobs, player });
  assert.equal(request.accepted, true);
  stepCombatRuntime(runtime, 180, { mobPool: mobs, player });
  const mob = mobs.mobs[0];
  assert.equal(mob.effectiveHitCount, 3);
  assert.equal(mob.life, "dying");
  assert.deepEqual(runtime.receipts.map((receipt) => [receipt.accepted, receipt.positive, receipt.lethal, receipt.count]), [
    [true, false, false, 0],
    [true, true, false, 1],
    [true, true, false, 2],
    [true, true, true, 3],
  ]);
  assert.equal(runtime.feedback.length, 4, "the generated batch keeps all feedback lines");
  const duplicate = applyMobHit(mobs, mob.runtimeId, {
    outcomeId: runtime.receipts[1].outcomeId, kind: "damage", amount: 37,
  });
  assert.equal(duplicate.accepted, false);
  assert.equal(mob.effectiveHitCount, 3);
  const postDeath = applyMobHit(mobs, mob.runtimeId, { outcomeId: "new", kind: "damage", amount: 99 });
  assert.equal(postDeath.accepted, false);
});

test("reaction suppression never rejects damage; attack pose/pending impact survive knockback until death", () => {
  const mobs = createMobPool(plan({ pushed: 50 }));
  const mob = mobs.mobs[0];
  mob.action = "attack1";
  mob.pendingAttack = { impactAtMs: 400 };
  const low = applyMobHit(mobs, mob.runtimeId, { outcomeId: "a", kind: "damage", amount: 49 }, { attackerX: 0 });
  assert.equal(low.accepted, true);
  assert.equal(low.reacted, false);
  const high = applyMobHit(mobs, mob.runtimeId, { outcomeId: "b", kind: "damage", amount: 50 }, { attackerX: 0 });
  assert.equal(high.accepted, true);
  assert.equal(high.reacted, true);
  assert.equal(high.attackPreserved, true);
  assert.equal(mob.action, "attack1");
  assert.notEqual(mob.knockbackVelocityX, 0);
  const duringReaction = applyMobHit(mobs, mob.runtimeId, { outcomeId: "c", kind: "damage", amount: 100 }, { attackerX: 0 });
  assert.equal(duringReaction.accepted, true);
  assert.equal(duringReaction.lethal, true);
  assert.equal(mob.pendingAttack, null);
  assert.equal(mob.knockbackVelocityX, 0);
});

test("player MISS establishes protection; positive hit reacts separately and Morph suppresses ordinary face expression", () => {
  const runtime = createCombatRuntime();
  const miss = acceptPlayerHit(runtime, { kind: "miss", amount: 0 }, { movementState: movement, sourceX: 100 });
  assert.equal(miss.accepted, true);
  assert.equal(runtime.playerHit.protectionKind, "non-positive");
  assert.equal(runtime.playerHit.tintRemainingMs, 0);
  assert.equal(acceptPlayerHit(runtime, { kind: "damage", amount: 50 }, { movementState: movement }).accepted, false);
  const mobs = createMobPool(plan());
  stepCombatRuntime(runtime, 1_500, { mobPool: mobs, player });
  toggleSuperTransform(runtime);
  const hit = acceptPlayerHit(runtime, { kind: "damage", amount: 50 }, { movementState: movement, sourceX: 100 });
  assert.equal(hit.accepted, true);
  assert.equal(runtime.playerHit.protectionKind, "positive");
  assert.equal(runtime.playerHit.expressionRemainingMs, 0);
  assert.notEqual(hit.movementState.velocityX, 0);
});

test("queued attack survives form exit; delayed lines sample target position at activation then stay fixed", () => {
  const mobs = createMobPool(plan({ pushed: 999 }));
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: [10, 20, 30, 40] }) });
  toggleSuperTransform(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { mobPool: mobs, player });
  toggleSuperTransform(runtime);
  assert.equal(runtime.form, null);
  stepCombatRuntime(runtime, 180, { mobPool: mobs, player });
  assert.equal(mobs.mobs[0].effectiveHitCount, 3);
  assert.equal(runtime.feedback[0].activatedAtMs, 180);
  const firstAnchor = runtime.feedback[0].anchor;
  mobs.mobs[0].worldX = 175;
  stepCombatRuntime(runtime, 120, { mobPool: mobs, player });
  assert.deepEqual(runtime.feedback[0].anchor, firstAnchor);
  assert.equal(runtime.feedback[1].anchor.x, 175);
});

test("source-absent body rectangle keeps contact damage closed and scene retirement clears only map-local work", () => {
  const mobs = createMobPool(plan({ bodyRect: null }));
  assert.equal(mobContactAtPlayer(mobs, { worldX: 100, worldY: 100 }), null);
  const runtime = createCombatRuntime();
  toggleSuperTransform(runtime);
  runtime.feedback.push({ feedbackId: "x" });
  runtime.effects.push({ effectId: "x" });
  runtime.playerAction = { action: "attack1" };
  retireCombatScene(runtime, 3);
  assert.notEqual(runtime.form, null, "player FormState survives cross-map retirement");
  assert.equal(runtime.sceneEpoch, 3);
  assert.deepEqual(runtime.feedback, []);
  assert.deepEqual(runtime.effects, []);
  assert.equal(runtime.playerAction, null);
});

test("dying removal uses authoritative complete die timing, never Canvas completion", () => {
  const mobs = createMobPool(plan());
  const mob = mobs.mobs[0];
  for (const [index, amount] of [1, 2, 3].entries()) applyMobHit(mobs, mob.runtimeId, { outcomeId: `x${index}`, kind: "damage", amount: 100 });
  assert.equal(mob.life, "dying");
  stepMobPool(mobs, 399);
  assert.equal(mob.life, "dying");
  stepMobPool(mobs, 1);
  assert.equal(mob.life, "removed");
});
