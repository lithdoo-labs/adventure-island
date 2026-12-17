import test from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_PLAN_LIMITS,
  formatSkippedLayers,
  frameDuration,
  frameHolds,
  layoutFrame,
  measureAvatarPlanDataBytes,
  occludedLayers,
  measureCompactJsonBytes,
  mirrorBounds,
  placeAnchoredLayers,
  resolveActionName,
  rotatePoint,
  validateAvatarPlan,
} from "../src/avatar-model.mjs";

const version = `sha256:${"a".repeat(64)}`;
const resource = { namespace: "图", key: "Look/00002000/stand1/0/body", contentVersion: version };

function layer(id, z, origin, anchors = {}) {
  return { id, z, resource: { ...resource, key: `${resource.key}/${id}` }, width: 24, height: 32, origin, anchors };
}

function plan() {
  return {
    formatVersion: 1,
    zOrder: ["hair", "face", "head", "body"],
    locomotionActions: { stand: "stand1", walk: "stand1", jump: "jump" },
    actions: {
      stand1: { loop: true, frames: [{ delay: 500, layers: [
        layer("body", "body", [12, 32], { neck: [-4, -32], navel: [-6, -20] }),
        layer("head", "head", [12, 12], { neck: [-4, -10], brow: [0, -7] }),
        layer("face", "face", [6, 5], { brow: [0, -5] }),
        layer("hair", "hair", [12, 10], { brow: [0, -8] }),
      ] }] },
      jump: { loop: false, frames: [{ delay: 200, move: [0, -4], layers: [layer("body", "body", [12, 32])] }] },
    },
  };
}

test("accepts a renderer-ready AvatarPlanV1", () => {
  assert.equal(validateAvatarPlan(plan()).formatVersion, 1);
});

test("rejects a resource without a SHA-256 content version", () => {
  const candidate = plan();
  candidate.actions.stand1.frames[0].layers[0].resource.contentVersion = "v079";
  assert.throws(() => validateAvatarPlan(candidate), /contentVersion/);
});

test("rejects a layer whose z is absent from the authoritative order", () => {
  const candidate = plan();
  candidate.actions.stand1.frames[0].layers[0].z = "unknown-layer";
  assert.throws(() => validateAvatarPlan(candidate), /z must appear in zOrder/);
});

test("rejects the same resource declared with two different dimensions", () => {
  const candidate = plan();
  const head = candidate.actions.stand1.frames[0].layers[1];
  const duplicate = layer("hairShade", "hair", [12, 10], { brow: [0, -8] });
  duplicate.resource = { ...head.resource };
  duplicate.width = 20;
  duplicate.height = 20;
  candidate.actions.stand1.frames[0].layers.push(duplicate);
  assert.throws(() => validateAvatarPlan(candidate), /declares 20x20 .* but an earlier layer declared 24x32/);
});

test("enforces bounded actions, frames and layers", () => {
  const tooManyActions = plan();
  for (let index = 0; index < AVATAR_PLAN_LIMITS.maxActions + 1; index += 1) {
    tooManyActions.actions[`fill${index}`] = tooManyActions.actions.jump;
  }
  assert.throws(() => validateAvatarPlan(tooManyActions), /at most 32 entries/);

  const tooManyFrames = plan();
  tooManyFrames.actions.filler = {
    loop: false,
    frames: Array.from({ length: AVATAR_PLAN_LIMITS.maxFramesPerAction + 1 }, () => ({
      delay: 100,
      layers: [layer("body", "body", [12, 32])],
    })),
  };
  assert.throws(() => validateAvatarPlan(tooManyFrames), /at most 128 entries/);

  const tooManyLayers = plan();
  const frame = tooManyLayers.actions.stand1.frames[0];
  for (let index = 0; index < AVATAR_PLAN_LIMITS.maxLayersPerFrame; index += 1) {
    frame.layers.push(layer(`extra${index}`, "head", [12, 12], { neck: [-4, -10] }));
  }
  assert.throws(() => validateAvatarPlan(tooManyLayers), /at most 32 entries/);
});

test("accepts equipped plans above 256 KiB and enforces the 512 KiB AvatarPlanV1 cap", () => {
  assert.equal(AVATAR_PLAN_LIMITS.maxDataBytes, 512 * 1024);
  const wide = {
    formatVersion: 1,
    zOrder: ["body"],
    actions: {
      bulk: { loop: true, frames: [] },
    },
  };
  for (let index = 0; index < 100; index += 1) {
    wide.actions.bulk.frames.push({
      delay: 100,
      layers: Array.from({ length: 24 }, (_, layerIndex) => ({
        id: layerIndex === 0 ? "body" : `body${layerIndex}`,
        z: "body",
        resource: { namespace: "resource.图", key: `Look/00002000/bulk/${index}/${layerIndex}`, contentVersion: version },
        width: 24,
        height: 32,
        origin: [12, 32],
        anchors: { navel: [-6, -20] },
      })),
    });
  }
  const bulk = wide.actions.bulk;
  const equipped = { ...wide, actions: { bulk: { ...bulk, frames: bulk.frames.slice(0, 50) } } };
  assert.ok(measureAvatarPlanDataBytes(equipped) > 256 * 1024);
  assert.equal(validateAvatarPlan(equipped), equipped);
  assert.throws(() => measureAvatarPlanDataBytes(wide), RangeError, "bounded measurer aborts at the budget");
  assert.throws(() => validateAvatarPlan(wide), /exceeds the AvatarPlanV1 application-level cap of 524288/);
});

test("accepts a sprite and frame whose estimated pixels exceed the obsolete 12 MiB limit", () => {
  const candidate = plan();
  const frame = candidate.actions.stand1.frames[0];
  for (const layer of frame.layers) {
    if (layer.id === "body") continue;
    layer.width = 1_800;
    layer.height = 1_800;
  }
  assert.equal(validateAvatarPlan(candidate), candidate);
});

test("compact measurement counts UTF-8 bytes, not UTF-16 code units", () => {
  assert.equal(measureCompactJsonBytes("冒险岛"), 11); // 3×3 UTF-8 bytes + 2 quotes
  assert.equal(measureCompactJsonBytes({ a: [1, 2], b: null, c: true }), 29);
  assert.equal(measureAvatarPlanDataBytes(plan()), 15 + measureCompactJsonBytes(plan()));
});

test("compact measurement aborts at the budget without building a giant string", () => {
  const big = "x".repeat(1024);
  assert.throws(() => measureCompactJsonBytes({ nested: { deep: [big, big, big] } }, 2048), RangeError);
});

test("maps body, head, face and hair by shared WZ anchors", () => {
  const candidate = plan();
  const frame = candidate.actions.stand1.frames[0];
  const result = layoutFrame(frame, candidate.zOrder);
  const byId = new Map(result.positioned.map((item) => [item.layer.id, item]));
  assert.deepEqual([byId.get("body").originX, byId.get("body").originY], [0, 0]);
  assert.deepEqual([byId.get("head").originX, byId.get("head").originY], [0, -22]);
  assert.deepEqual([byId.get("face").originX, byId.get("face").originY], [0, -24]);
  assert.deepEqual([byId.get("hair").originX, byId.get("hair").originY], [0, -21]);
  assert.equal(result.skipped.length, 0);
});

test("paints back-to-front while keeping z-order separate from anchor order", () => {
  const candidate = plan();
  const result = layoutFrame(candidate.actions.stand1.frames[0], candidate.zOrder);
  assert.deepEqual(result.drawOrder.map((item) => item.layer.id), ["body", "head", "face", "hair"]);
});

test("applies frame move to this frame only and does not mutate source data", () => {
  const candidate = plan();
  const frame = candidate.actions.jump.frames[0];
  const before = structuredClone(frame);
  const result = layoutFrame(frame, candidate.zOrder, 100, 80);
  assert.deepEqual([result.positioned[0].originX, result.positioned[0].originY], [100, 76]);
  assert.deepEqual(frame, before);
});

test("uses non-negative frame delays and resolves adapter-selected locomotion actions", () => {
  const candidate = plan();
  assert.equal(frameDuration({ delay: 200 }), 200);
  assert.equal(frameDuration({}), 0);
  assert.equal(frameDuration({ delay: 0 }), 0);
  assert.equal(frameHolds({}), true);
  assert.equal(frameHolds({ delay: 0 }), false);
  const negativeAction = plan();
  negativeAction.actions.jump.frames[0].delay = -1;
  assert.throws(() => validateAvatarPlan(negativeAction), /delay must be non-negative/);
  const negativeExpression = plan();
  negativeExpression.expression = { name: "blink", frames: [{ delay: -1, layers: [layer("expression", "face", [0, 0])] }] };
  assert.throws(() => validateAvatarPlan(negativeExpression), /delay must be non-negative/);
  assert.equal(resolveActionName(candidate, "stand"), "stand1");
  assert.equal(resolveActionName(candidate, "walk"), "stand1");
  assert.equal(resolveActionName(candidate, "jump"), "jump");
  candidate.actions.stand2 = candidate.actions.stand1;
  candidate.locomotionActions.stand = "stand2";
  assert.equal(resolveActionName(candidate, "stand"), "stand2");
});

test("skips a layer whose required anchor cannot be resolved, with a locatable diagnostic", () => {
  const candidate = plan();
  const frame = candidate.actions.stand1.frames[0];
  frame.layers.push(layer("detached", "head", [12, 12], { missing: [0, 0], gone: [1, 1] }));
  const result = layoutFrame(frame, candidate.zOrder);
  assert.deepEqual(result.skipped, [{ id: "detached", anchors: ["missing", "gone"] }]);
  assert.equal(formatSkippedLayers(result.skipped), "detached[needs=missing+gone]");
});

test("allows many sprite sizes on one atlas page and rejects a source that disagrees with width", () => {
  const candidate = plan();
  const body = candidate.actions.stand1.frames[0].layers[0];
  body.resource = { namespace: "resource.Avatar", key: "part/body/00002000/0", contentVersion: version };
  body.source = { x: 295, y: 198, w: 24, h: 32 };
  const arm = layer("arm", "body", [8, 8]);
  arm.resource = { ...body.resource };
  arm.width = 8;
  arm.height = 14;
  arm.source = { x: 1, y: 2, w: 8, h: 14 };
  candidate.actions.stand1.frames[0].layers.push(arm);
  assert.equal(validateAvatarPlan(candidate).formatVersion, 1);

  arm.source.w = 9;
  assert.throws(() => validateAvatarPlan(candidate), /source\.w\/h must equal width\/height/);
});

test("places an expression layer on the body frame's anchors", () => {
  const candidate = plan();
  const layout = layoutFrame(candidate.actions.stand1.frames[0], candidate.zOrder);
  const face = layer("face", "face", [6, 5], { brow: [0, -5] });
  const placed = placeAnchoredLayers([face], layout.anchors, { x: 0, y: 0 });
  assert.equal(placed.skipped.length, 0);
  assert.deepEqual([placed.positioned[0].originX, placed.positioned[0].originY], [0, -24]);
});

test("rotates a point clockwise around the body origin", () => {
  assert.deepEqual(rotatePoint(10, 0, 0, 0, 90), [0, 10]);
  assert.deepEqual(rotatePoint(10, 0, 0, 0, 180), [-10, 0]);
  assert.deepEqual(rotatePoint(10, 0, 0, 0, 270), [0, -10]);
});

test("mirrors a layer around the frame body origin, including frame move", () => {
  const rect = { left: 8, top: -20, width: 10, height: 12 };
  assert.deepEqual(mirrorBounds(rect, 3), { left: -12, right: -2, top: -20, bottom: -8 });
});

function slotted(id, z, priority, tag, index) {
  return { index, layer: { id, z, priority, tag } };
}

function hiddenIds(items, zOrder) {
  return [...occludedLayers(items, zOrder)].map((layer) => layer.id).sort();
}

test("slot occlusion keeps equal priorities and hides a whole canvas on one lost token", () => {
  const zOrder = ["hairOverHead", "cap", "hair", "body"];
  const hair = slotted("hair", "hair", -10, ["H2"], 0);
  const cap = slotted("cap", "cap", -3, ["Cp", "H1", "H5"], 1);
  const over = slotted("over", "hairOverHead", -10, ["H1"], 2);
  assert.deepEqual(hiddenIds([hair, cap, over], zOrder), ["over"]);

  const coat = slotted("coat", "mail", -5, ["Ma"], 0);
  const robe = slotted("robe", "mail", -5, ["Ma"], 1);
  const pants = slotted("pants", "pants", -8, ["Pn"], 2);
  assert.deepEqual(hiddenIds([coat, robe, pants], ["mail", "pants"]), []);

  const weapon = slotted("weapon", "weapon", -7, ["Wp"], 0);
  const shield = slotted("shield", "shield", -6, ["Si"], 1);
  assert.deepEqual(hiddenIds([weapon, shield], ["weapon", "shield"]), []);
});

test("a hidden canvas keeps slots it claimed before the token it lost", () => {
  const zOrder = ["front", "mid", "back"];
  const holder = slotted("holder", "back", 1, ["H1", "H2"], 0);
  const winner = slotted("winner", "mid", 5, ["H2"], 1);
  const late = slotted("late", "front", 0, ["H1"], 2);
  assert.deepEqual(hiddenIds([holder, winner, late], zOrder), ["holder", "late"]);

  const face = slotted("face", "face", 0, ["Fc"], 0);
  const other = slotted("other", "body", -5, ["Fc"], 1);
  assert.deepEqual(hiddenIds([face, other], ["face", "body"]), []);

  const plain = { index: 0, layer: { id: "plain", z: "body" } };
  const tagged = slotted("tagged", "mail", 1, ["Ma"], 1);
  assert.deepEqual(hiddenIds([plain, tagged], ["mail", "body"]), []);
});
