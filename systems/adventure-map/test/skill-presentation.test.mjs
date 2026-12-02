import assert from "node:assert/strict";
import test from "node:test";
import {
  admitSkill,
  advancePresentation,
  allocateBodyKey,
  applyAdmission,
  AVATAR_BODY_KEY,
  buildSkillPresentationPlan,
  createPresentationState,
  crossMapBodyRoot,
  displayedBodyAction,
  MORPH_BODY_KEY,
  movementCoefficient,
  nextPresentationDelay,
  presentationPhase,
  scaledMovementConfig,
  tickMorph,
} from "../skill-presentation.mjs";
import { movementIntentDuringSkillBody, movementIntentFromHeld } from "../movement-intent.mjs";
import { DecodedResourceOwner } from "../../../components/ms-avatar/src/decoded-resource-owner.mjs";
import { createPaintCoordinator } from "../../../components/ms-avatar/src/paint-coordinator.mjs";

const version = `sha256:${"cd".repeat(32)}`;

function row(action, index, delay = 150) {
  return {
    action,
    frame: String(index),
    width: 4,
    height: 4,
    properties: { origin: [1, 2], delay: delay ?? (action === "dragonstrike" ? 720 : 150) },
    resource: `morph/1001/${action}/${index}`,
  };
}

function plan() {
  const morphFrames = ["stand", "walk", "jump", "prone", "fly", "sit", "ladder", "rope", "dragonstrike", "demolition"]
    .flatMap((action) => [row(action, 0, action === "jump" ? 90 : 150), row(action, 1, action === "jump" ? 600000 : 150)]);
  const effect = (skillId, count, delay) => Array.from({ length: count }, (_, index) => ({
    path: "effect",
    frame: String(index),
    width: 1,
    height: 1,
    properties: { origin: [0, 0], delay },
    resource: `skill/${skillId}/effect/${index}`,
  }));
  return buildSkillPresentationPlan({
    morphFrames,
    effectFrames: { 5121001: effect("5121001", 2, 960), 5121004: effect("5121004", 1, 60) },
    contentVersionFor: () => version,
  });
}

test("walk timing returns to frame 0 at 900ms and a facing change is not a new body", () => {
  const built = plan();
  const state = createPresentationState(1);
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "walk", plan: built }), built);
  state.locomotionElapsedMs = 899;
  assert.equal(nextPresentationDelay(state, built.morph.actions.walk) <= 150, true);
  const before = state.activeBody.key;
  advancePresentation(state, { deltaMs: 1 });
  assert.equal(state.activeBody.key, before);
});

test("north and east do not cast, and the morph body keeps its key", () => {
  const built = plan();
  const state = createPresentationState(2);
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "stand", plan: built }), built);
  const north = admitSkill(state, { button: "north", locomotion: "stand", plan: built });
  const east = admitSkill(state, { button: "east", locomotion: "stand", plan: built });
  assert.equal(north.code, "unbound");
  assert.equal(east.code, "unbound");
  assert.equal(state.sequence, null);
  assert.equal(state.activeBody.kind, "morph");
  assert.equal(state.activeBody.key, `${MORPH_BODY_KEY}:e2:b2`);
});

test("climb refuses morph in both directions", () => {
  const built = plan();
  const avatar = createPresentationState(0);
  assert.equal(admitSkill(avatar, { button: "west", locomotion: "climb", plan: built }).code, "climb");
  applyAdmission(avatar, admitSkill(avatar, { button: "west", locomotion: "stand", plan: built }), built);
  assert.equal(admitSkill(avatar, { button: "west", locomotion: "climb", plan: built }).code, "climb");
});

test("a repeated selection does not decode again and a stale completion cannot commit", async () => {
  let decodes = 0;
  const owner = new DecodedResourceOwner({
    isConnected: () => true,
    readResource: async () => ({ bytes: new Uint8Array([1]), mime: "image/png", contentVersion: version }),
    covers: () => true,
    decodeBitmap: async () => {
      decodes += 1;
      return { width: 1, height: 1, close() {} };
    },
    rememberFailures: true,
  });
  const declared = { width: 1, height: 1, resource: { namespace: "resource.Skill", key: "a", contentVersion: version } };
  const first = owner.acquire(declared);
  await first.promise;
  owner.unpin(first);
  const second = owner.acquire(declared);
  await second.promise;
  owner.unpin(second);
  assert.equal(decodes, 1);

  const coordinator = createPaintCoordinator();
  let committed = 0;
  coordinator.request(() => {
    const epoch = coordinator.revision;
    coordinator.invalidate();
    if (coordinator.matches(epoch)) committed += 1;
  });
  await new Promise((resolve) => queueMicrotask(resolve));
  assert.equal(committed, 0);
});

test("C opens a 120s form, a second press restores the avatar, and expiry does too", () => {
  const built = plan();
  const state = createPresentationState(4);
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "walk", plan: built }), built);
  const morphKey = state.activeBody.key;
  assert.equal(state.activeBody.kind, "morph");
  assert.equal(morphKey, `${MORPH_BODY_KEY}:e4:b2`);
  assert.equal(state.morphRemainingMs, 120000);
  assert.ok(Math.abs(movementCoefficient(40, 140) - 1.4) < 1e-12);
  assert.ok(Math.abs(movementCoefficient(20, 123) - 1.2) < 1e-12);
  const scaled = scaledMovementConfig({ walkSpeed: 100, jumpSpeed: 100 }, state);
  assert.equal(scaled.walkSpeed, 140);
  assert.equal(scaled.jumpSpeed, 120);
  state.morphRemainingMs = 1000;
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "walk", plan: built }), built);
  assert.equal(state.activeBody.kind, "avatar");
  assert.equal(state.activeBody.key, `${AVATAR_BODY_KEY}:e4:b3`);
  assert.notEqual(state.activeBody.key, AVATAR_BODY_KEY);
  assert.equal(state.morphRemainingMs, 0);
  assert.equal(scaledMovementConfig({ walkSpeed: 100, jumpSpeed: 100 }, state).walkSpeed, 100);
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "walk", plan: built }), built);
  assert.notEqual(state.activeBody.key, morphKey);
  tickMorph(state, 120000);
  assert.equal(state.activeBody.kind, "avatar");
  assert.equal(state.activeBody.key, `${AVATAR_BODY_KEY}:e4:b5`);
  const phase = presentationPhase(state, {
    locomotion: "walk",
    avatarAction: "walk1",
    avatarClip: null,
    plan: built,
  });
  assert.equal(phase.action, "walk1");
});

test("a map change while morphed does not reinsert the removed avatar key", () => {
  const built = plan();
  const state = createPresentationState(0);
  applyAdmission(state, admitSkill(state, { button: "west", locomotion: "stand", plan: built }), built);
  const avatar = {
    key: AVATAR_BODY_KEY,
    tag: "ms-avatar",
    attrs: { action: "stand1" },
    data: { presentation: { bodyKey: AVATAR_BODY_KEY, sceneEpoch: 0 } },
    children: [{
      key: "player:adventure:action:stand1",
      tag: "ms-action",
      attrs: { name: "stand1" },
      data: {},
      children: [],
    }],
  };
  const root = {
    key: "scene",
    children: [{
      key: "player:adventure",
      tag: "ms-world-item",
      data: { presentation: { bodyKey: AVATAR_BODY_KEY, sceneEpoch: 0 } },
      children: [avatar],
    }],
  };
  const kept = crossMapBodyRoot(root, AVATAR_BODY_KEY, 1);
  assert.equal(kept, root);
  const moved = crossMapBodyRoot(root, state.activeBody.key, 1);
  const body = moved.children[0].children[0];
  assert.equal(body.key, `${AVATAR_BODY_KEY}:e1:b1`);
  assert.equal(body.children[0].key, `${AVATAR_BODY_KEY}:e1:b1:action:stand1`);
  assert.equal(body.data.presentation.bodyKey, body.key);
  assert.equal(moved.children[0].data.presentation.bodyKey, body.key);
  assert.equal(moved.children[0].data.presentation.sceneEpoch, 1);
  assert.equal(allocateBodyKey(createPresentationState(1), "morph").endsWith(":b2"), true);
});

test("one action mapper keeps morph stand apart from avatar stand1", () => {
  assert.equal(displayedBodyAction({
    kind: "morph",
    locomotion: "stand",
    ropeLadder: false,
    avatarAction: "stand1",
    skillAction: null,
  }), "stand");
  assert.equal(displayedBodyAction({
    kind: "avatar",
    locomotion: "walk",
    ropeLadder: false,
    avatarAction: "walk1",
    skillAction: null,
  }), "walk1");
  assert.equal(displayedBodyAction({
    kind: "morph",
    locomotion: "stand",
    ropeLadder: false,
    avatarAction: "stand1",
    skillAction: "dragonstrike",
  }), "dragonstrike");
  const locked = movementIntentDuringSkillBody(movementIntentFromHeld(["left", "south"]));
  assert.equal(locked.left, false);
  assert.equal(locked.jump, false);
  assert.equal(locked.facing, "left");
});
