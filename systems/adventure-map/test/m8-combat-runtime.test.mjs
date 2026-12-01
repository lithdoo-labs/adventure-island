import assert from "node:assert/strict";
import test from "node:test";

import { acquireMobTargets } from "../combat-targeting.mjs";
import {
  acceptPlayerHit,
  applyMobContactToPlayer,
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
const BODY = Object.freeze({ left: -20, top: -40, right: 20, bottom: 0 });

function frame(delayMs = 100, bodyRect = BODY) {
  return Object.freeze({
    frame: "0", width: 40, height: 40, origin: Object.freeze([20, 40]), delayMs,
    bodyRect: bodyRect === null ? null : Object.freeze(bodyRect),
    resourceMember: "mob/1/stand/0",
    resource: Object.freeze({ namespace: "resource.MobPack", key: "mob/1", contentVersion: VERSION }),
  });
}

function template(overrides = {}) {
  return Object.freeze({
    mobId: "1", name: "fixture", pushed: 50, bodyAttack: true,
    boss: null, noFlip: null, invincible: null, notAttack: null,
    skillRestrictionStatus: "source-absent", movementClass: "grounded", movementSpeed: 0,
    defaultAction: "stand", timingCompleteActions: Object.freeze(["stand", "attack1", "hit1", "die1"]),
    actions: Object.freeze({
      stand: Object.freeze([frame(100)]),
      attack1: Object.freeze([frame(500)]),
      hit1: Object.freeze([frame(300)]),
      die1: Object.freeze([frame(400)]),
    }),
    ...overrides,
  });
}

function placement(sourceIndex, x = 100, y = 100, overrides = {}) {
  return Object.freeze({
    placementId: `mob:map1:${sourceIndex}`, sourceIndex, mobId: "1", x, y,
    rx0: -1_000, rx1: 1_000, footholdId: 1, layer: 0, platform: 1,
    foothold: Object.freeze({ id: 1, layer: 0, platform: 1, x1: -1_000, y1: 100, x2: 1_000, y2: 100 }),
    sortKey: -100, facing: "right", hidden: false, hiddenSourceStatus: "source-value",
    ...overrides,
  });
}

function plan({ templateOverrides = {}, placements = [placement(0)] } = {}) {
  return Object.freeze({
    formatVersion: 1,
    mapId: "1",
    templates: Object.freeze([template(templateOverrides)]),
    placements: Object.freeze(placements),
  });
}

const player = Object.freeze({ worldX: 0, worldY: 100, facing: "right", locomotion: "stand", layer: 0, zM: 1 });
const movement = Object.freeze({ worldX: 0, worldY: 100, velocityX: 0, velocityY: 0, medium: "land" });

function form(runtime) {
  assert.equal(toggleSuperTransform(runtime, { player }).accepted, true);
}

test("C/X/V consume only non-repeat down edges; one busy-time attack is admitted without RNG", () => {
  const mobs = createMobPool(plan({ placements: [placement(0, 100), placement(1, 400)] }));
  const provider = createTestOutcomeProvider({ scripted: [1, 2, 3, 4, 5, 6, 7] });
  const runtime = createCombatRuntime({ outcomeProvider: provider });
  const context = { mobPool: mobs, player };
  stepCombatRuntime(runtime, 2_000, context);
  assert.equal(handleM8ControlEvent(runtime, { action: "up", button: "west", repeat: false }, context).accepted, false);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "west", repeat: true }, context).accepted, false);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "east", repeat: false }, context).reason, "SUPER_TRANSFORM_CAPABILITY_REQUIRED");
  assert.equal(provider.snapshot().cursor, 0);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "west", repeat: false }, context).accepted, true);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "east", repeat: false }, context).accepted, true);
  const queued = handleM8ControlEvent(runtime, { action: "down", button: "north", repeat: false }, context);
  assert.equal(queued.accepted, true);
  assert.equal(queued.queuedBehindAction, true);
  assert.equal(handleM8ControlEvent(runtime, { action: "down", button: "east", repeat: false }, context).reason, "ACTION_QUEUE_FULL");
  assert.equal(provider.snapshot().cursor, 0, "admission never pre-generates outcomes");
  stepCombatRuntime(runtime, 540, context);
  assert.equal(provider.snapshot().cursor, 4);
  assert.equal(runtime.playerAction.skillId, M8_SKILLS.DRAGON_STRIKE);
  assert.equal(provider.snapshot().cursor, 4, "starting the queued action still does not generate an outcome");
  stepCombatRuntime(runtime, 300, context);
  assert.equal(provider.snapshot().cursor, 7);
});

test("form exit does not cancel an admitted attack and scene retirement does", () => {
  const mobs = createMobPool(plan({ placements: [placement(0, 100), placement(1, 400)] }));
  const provider = createTestOutcomeProvider({ scripted: [1, 2, 3, 4, 5, 6, 7] });
  const runtime = createCombatRuntime({ outcomeProvider: provider });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
  const queued = requestM8Skill(runtime, M8_SKILLS.DRAGON_STRIKE, { player });
  assert.equal(queued.queuedBehindAction, true);
  assert.equal(toggleSuperTransform(runtime, { player }).accepted, true);
  assert.equal(runtime.form, null);
  stepCombatRuntime(runtime, 840, { mobPool: mobs, player });
  assert.equal(provider.snapshot().cursor, 7, "both already-admitted shots survive form exit");

  const runtime2 = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: [1, 2, 3, 4] }) });
  const mobs2 = createMobPool(plan());
  form(runtime2);
  requestM8Skill(runtime2, M8_SKILLS.GOLD_FINGER, { player });
  requestM8Skill(runtime2, M8_SKILLS.DRAGON_STRIKE, { player });
  retireCombatScene(runtime2, 2);
  mobs2.sceneEpoch = 2;
  stepCombatRuntime(runtime2, 1_000, { mobPool: mobs2, player });
  assert.equal(runtime2.outcomeProvider.snapshot().cursor, 0);
});

test("impact-time targeting sees movement and target death; cancelled casts consume no samples", () => {
  const provider = createTestOutcomeProvider({ scripted: [10, 20, 30, 40] });
  const mobs = createMobPool(plan({ placements: [placement(0, 500)] }));
  const runtime = createCombatRuntime({ outcomeProvider: provider });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
  mobs.mobs[0].worldX = 120;
  stepCombatRuntime(runtime, 180, { mobPool: mobs, player });
  assert.equal(provider.snapshot().cursor, 4);
  assert.equal(mobs.mobs[0].effectiveHitCount, 3);

  const provider2 = createTestOutcomeProvider({ scripted: [1, 2, 3] });
  const mobs2 = createMobPool(plan());
  const runtime2 = createCombatRuntime({ outcomeProvider: provider2 });
  form(runtime2);
  requestM8Skill(runtime2, M8_SKILLS.DRAGON_STRIKE, { player });
  acceptPlayerHit(runtime2, { kind: "damage", amount: 5 }, { movementState: movement, sourceX: 10 });
  stepCombatRuntime(runtime2, 300, { mobPool: mobs2, player });
  assert.equal(provider2.snapshot().cursor, 0);
  assert.equal(runtime2.casts[0].cancellationReason, "PLAYER_HIT");

  const provider3 = createTestOutcomeProvider({ scripted: [1, 2, 3, 4] });
  const mobs3 = createMobPool(plan());
  const runtime3 = createCombatRuntime({ outcomeProvider: provider3 });
  form(runtime3);
  requestM8Skill(runtime3, M8_SKILLS.GOLD_FINGER, { player });
  mobs3.mobs[0].life = "removed";
  stepCombatRuntime(runtime3, 180, { mobPool: mobs3, player });
  assert.equal(provider3.snapshot().cursor, 0, "an ineligible target at impact consumes no sample");
});

test("named target policies enforce facing, vertical overlap, body geometry, count and stable ties", () => {
  const placements = [
    placement(2, 120, 100),
    placement(0, 120, 100),
    placement(1, -100, 100),
    placement(3, 100, 500),
  ];
  const pool = createMobPool(plan({ placements }));
  const gold = acquireMobTargets(pool, player, { policyId: "gold-finger-product-v1", skillId: M8_SKILLS.GOLD_FINGER });
  assert.deepEqual(gold.map((mob) => mob.placement.sourceIndex), [0]);
  const leftPlayer = { ...player, facing: "left" };
  assert.deepEqual(acquireMobTargets(pool, leftPlayer, {
    policyId: "gold-finger-product-v1", skillId: M8_SKILLS.GOLD_FINGER,
  }).map((mob) => mob.placement.sourceIndex), [1]);
  pool.mobs.find((mob) => mob.placement.sourceIndex === 1).template = template({
    actions: Object.freeze({
      stand: Object.freeze([frame(100, null)]), hit1: Object.freeze([frame(300)]), die1: Object.freeze([frame(400)]),
    }),
    timingCompleteActions: Object.freeze(["stand", "hit1", "die1"]),
  });
  assert.deepEqual(acquireMobTargets(pool, leftPlayer, {
    policyId: "gold-finger-product-v1", skillId: M8_SKILLS.GOLD_FINGER,
  }), []);
});

test("one generated batch accepts MISS, 37, 100, 1 and dies on the third positive line", () => {
  const mobs = createMobPool(plan());
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: ["miss", 37, 100, 1] }) });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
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
  assert.equal(runtime.feedback.length, 4);
  assert.equal(applyMobHit(mobs, mob.runtimeId, {
    outcomeId: runtime.receipts[1].outcomeId, kind: "damage", amount: 37,
  }).reason, "DUPLICATE_OUTCOME");
});

test("application identities reject stale scene/generation and duplicate delivery independently", () => {
  const mobs = createMobPool(plan(), 7);
  const mob = mobs.mobs[0];
  const base = { outcomeId: "identity", kind: "damage", amount: 1, targetGeneration: 1, sceneEpoch: 7 };
  assert.equal(applyMobHit(mobs, mob.runtimeId, { ...base, targetGeneration: 2 }).reason, "STALE_TARGET_GENERATION");
  assert.equal(applyMobHit(mobs, mob.runtimeId, { ...base, sceneEpoch: 6 }).reason, "STALE_SCENE_EPOCH");
  assert.equal(applyMobHit(mobs, mob.runtimeId, base).accepted, true);
  assert.equal(applyMobHit(mobs, mob.runtimeId, base).reason, "DUPLICATE_OUTCOME");
  assert.equal(mob.effectiveHitCount, 1);
});

test("reaction suppression never rejects damage; attack pose/pending impact survive until lethal", () => {
  const mobs = createMobPool(plan({ templateOverrides: { pushed: 50 } }));
  const mob = mobs.mobs[0];
  mob.action = "attack1";
  mob.pendingAttack = { impactAtMs: 400 };
  const low = applyMobHit(mobs, mob.runtimeId, { outcomeId: "a", kind: "damage", amount: 49 }, { attackerX: 0 });
  assert.equal(low.accepted, true);
  assert.equal(low.reacted, false);
  const high = applyMobHit(mobs, mob.runtimeId, { outcomeId: "b", kind: "damage", amount: 50 }, { attackerX: 0 });
  assert.deepEqual([high.accepted, high.reacted, high.physical, high.attackPreserved], [true, true, true, true]);
  assert.equal(mob.action, "attack1");
  stepMobPool(mobs, 20);
  assert.ok(mob.worldX > 100, "grounded impulse is owned by Mob physics");
  const lethal = applyMobHit(mobs, mob.runtimeId, { outcomeId: "c", kind: "damage", amount: 100 }, { attackerX: 0 });
  assert.equal(lethal.lethal, true);
  assert.equal(mob.pendingAttack, null);
  assert.equal(mob.motion, null);
});

test("flying reaction accepts damage without inheriting grounded physical impulse", () => {
  const mobs = createMobPool(plan({ templateOverrides: { movementClass: "flying", movementSpeed: -20, pushed: 1 } }));
  const result = applyMobHit(mobs, mobs.mobs[0].runtimeId, { outcomeId: "fly", kind: "damage", amount: 1 });
  assert.deepEqual([result.accepted, result.reacted, result.physical], [true, true, false]);
  assert.equal(mobs.mobs[0].motion, null);
});

test("player MISS/positive protection, Morph expression suppression and skill-specific interruption stay independent", () => {
  const runtime = createCombatRuntime();
  const mobs = createMobPool(plan());
  const miss = acceptPlayerHit(runtime, { kind: "miss", amount: 0 }, { movementState: movement, sourceX: 100 });
  assert.deepEqual([miss.accepted, miss.positive, runtime.playerHit.tintRemainingMs], [true, false, 0]);
  assert.equal(acceptPlayerHit(runtime, { kind: "damage", amount: 50 }, { movementState: movement }).reason, "PLAYER_PROTECTED");
  stepCombatRuntime(runtime, 1_500, { mobPool: mobs, player });
  form(runtime);
  const hit = acceptPlayerHit(runtime, { kind: "damage", amount: 50 }, { movementState: movement, sourceX: 100 });
  assert.equal(hit.accepted, true);
  assert.equal(runtime.playerHit.expressionRemainingMs, 0);
  assert.deepEqual([hit.movementState.velocityX, hit.movementState.velocityY], [-270, -80]);
});

test("Form expiry does not cancel an accepted shot; feedback samples at activation then stays fixed", () => {
  const mobs = createMobPool(plan({ templateOverrides: { pushed: 999 } }));
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: ["miss", "miss", "miss", "miss"] }) });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
  runtime.form.expiresAtMs = 100;
  stepCombatRuntime(runtime, 180, { mobPool: mobs, player });
  assert.equal(runtime.form, null);
  assert.equal(runtime.casts[0].state, "resolved");
  assert.equal(runtime.feedback[0].activatedAtMs, 180);
  const firstAnchor = runtime.feedback[0].anchor;
  mobs.mobs[0].worldX = 175;
  stepCombatRuntime(runtime, 120, { mobPool: mobs, player });
  assert.deepEqual(runtime.feedback[0].anchor, firstAnchor);
  assert.equal(runtime.feedback[1].anchor.x, 175);
  assert.equal(runtime.feedback[1].activatedAtMs, 300);
});

test("removed target feedback uses the retained same-generation pose and never re-applies damage", () => {
  const actions = Object.freeze({
    stand: Object.freeze([frame(100)]), hit1: Object.freeze([frame(100)]), die1: Object.freeze([frame(50)]),
  });
  const mobs = createMobPool(plan({ templateOverrides: {
    actions, timingCompleteActions: Object.freeze(["stand", "hit1", "die1"]), pushed: 999,
  } }));
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: [10, 20, 30, 40] }) });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
  stepCombatRuntime(runtime, 300, { mobPool: mobs, player });
  assert.equal(mobs.mobs[0].life, "removed");
  assert.equal(runtime.feedback[1].state, "active");
  assert.equal(runtime.feedback[1].anchor.x, 100);
  assert.equal(mobs.mobs[0].effectiveHitCount, 3);
});

test("source-absent body geometry closes contact/targeting and contact protection avoids RNG consumption", () => {
  const actions = Object.freeze({
    stand: Object.freeze([frame(100, null)]), hit1: Object.freeze([frame(300)]), die1: Object.freeze([frame(400)]),
  });
  const mobs = createMobPool(plan({ templateOverrides: {
    actions, timingCompleteActions: Object.freeze(["stand", "hit1", "die1"]),
  } }));
  assert.equal(mobContactAtPlayer(mobs, { worldX: 100, worldY: 100 }), null);
  assert.deepEqual(acquireMobTargets(mobs, player, {
    policyId: "gold-finger-product-v1", skillId: M8_SKILLS.GOLD_FINGER,
  }), []);

  const provider = createTestOutcomeProvider({ scripted: [1, 2] });
  const runtime = createCombatRuntime({ outcomeProvider: provider });
  const contactMob = { worldX: 100 };
  assert.equal(applyMobContactToPlayer(runtime, contactMob, movement).accepted, true);
  assert.equal(provider.snapshot().cursor, 1);
  assert.equal(applyMobContactToPlayer(runtime, contactMob, movement).reason, "PLAYER_PROTECTED");
  assert.equal(provider.snapshot().cursor, 1);
});

test("MobPlan rejects invented placement facts and source eligibility fails closed without conflating reaction", () => {
  const missingFoothold = structuredClone(plan());
  delete missingFoothold.placements[0].foothold;
  assert.throws(() => createMobPool(missingFoothold), /foothold must be an object/u);
  const reversed = structuredClone(plan());
  reversed.placements[0].rx0 = 10;
  reversed.placements[0].rx1 = -10;
  assert.throws(() => createMobPool(reversed), /patrol range is reversed/u);

  const unsupported = createMobPool(plan({ templateOverrides: {
    movementClass: "unsupported", movementSpeed: null, invincible: true,
  } }));
  assert.ok(unsupported.diagnostics.some(({ code }) => code === "MOB_MOVEMENT_CLASS_UNSUPPORTED"));
  assert.equal(applyMobHit(unsupported, unsupported.mobs[0].runtimeId, {
    outcomeId: "blocked", kind: "damage", amount: 100,
  }).reason, "SOURCE_INVINCIBLE");

  const restricted = createMobPool(plan({ templateOverrides: { skillRestrictionStatus: "unsupported-null" } }));
  assert.equal(applyMobHit(restricted, restricted.mobs[0].runtimeId, {
    outcomeId: "restricted", skillId: M8_SKILLS.GOLD_FINGER, kind: "damage", amount: 100,
  }).reason, "SOURCE_SKILL_RESTRICTION_UNSUPPORTED");
});

test("complete death timing removes authoritatively; incomplete die timing removes fail-closed with diagnostic", () => {
  const mobs = createMobPool(plan());
  const mob = mobs.mobs[0];
  for (const [index, amount] of [1, 2, 3].entries()) applyMobHit(mobs, mob.runtimeId, { outcomeId: `x${index}`, kind: "damage", amount });
  stepMobPool(mobs, 399);
  assert.equal(mob.life, "dying");
  stepMobPool(mobs, 1);
  assert.equal(mob.life, "removed");

  const incompleteActions = Object.freeze({
    stand: Object.freeze([frame(100)]), hit1: Object.freeze([frame(300)]), die1: Object.freeze([frame(null)]),
  });
  const pool2 = createMobPool(plan({ templateOverrides: {
    actions: incompleteActions, timingCompleteActions: Object.freeze(["stand", "hit1"]),
  } }));
  for (const index of [0, 1, 2]) applyMobHit(pool2, pool2.mobs[0].runtimeId, { outcomeId: `i${index}`, kind: "damage", amount: 10 });
  assert.equal(pool2.mobs[0].life, "removed");
  assert.ok(pool2.diagnostics.some(({ code }) => code === "MOB_DEATH_PRESENTATION_UNSUPPORTED_REMOVED"));
});

test("large elapsed time processes exact impact/feedback deadlines and scene retirement preserves only Form/player state", () => {
  const mobs = createMobPool(plan());
  const runtime = createCombatRuntime({ outcomeProvider: createTestOutcomeProvider({ scripted: ["miss", "miss", "miss", "miss"] }) });
  form(runtime);
  requestM8Skill(runtime, M8_SKILLS.GOLD_FINGER, { player });
  stepCombatRuntime(runtime, 1_000, { mobPool: mobs, player });
  assert.deepEqual(runtime.feedback.map(({ activatedAtMs }) => activatedAtMs), [180, 300, 420, 540]);
  const expiresAt = runtime.form.expiresAtMs;
  retireCombatScene(runtime, 3);
  assert.equal(runtime.sceneEpoch, 3);
  assert.equal(runtime.form.expiresAtMs, expiresAt);
  assert.deepEqual(runtime.feedback, []);
  assert.deepEqual(runtime.effects, []);
  assert.equal(runtime.playerAction, null);
});
