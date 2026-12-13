import assert from "node:assert/strict";
import test from "node:test";
import { createMobVisualAllocator } from "../presentation/field/mob-visual-identity.mjs";

test("visual identities remain separate from business IDs and survive same-scene replacements", () => {
  const owner = createMobVisualAllocator(), scene = owner.createScene();
  const first = scene.prepareBindings(["business-a", "business-b"]);
  const binding = first.bindings["business-a"];
  assert.equal(binding.sceneEpoch, 0); assert.notEqual(binding.actorVisualId, "business-a");
  assert.equal(scene.isCurrent("business-a", binding), false);
  scene.commitBindings(first);
  const effectReplace = scene.prepareBindings(["business-b", "business-a"]);
  assert.equal(effectReplace.bindings["business-a"], binding);
  scene.commitBindings(effectReplace);
  assert.equal(scene.isCurrent("business-a", binding), true);
  assert.equal(scene.isCurrent("constructor", {}), false);
  assert.throws(() => { scene.getBindings()["business-a"].bodyKey = "modified"; });
});

test("cancelled allocations and competing stale candidates cannot reuse or install reserved keys", () => {
  const scene = createMobVisualAllocator().createScene();
  const a = scene.prepareBindings(["a"]), b = scene.prepareBindings(["a"]);
  assert.notEqual(a.bindings.a.bodyKey, b.bindings.a.bodyKey);
  scene.cancelBindings(a); assert.throws(() => scene.commitBindings(a), /cancelled/);
  scene.commitBindings(b);
  const c = scene.prepareBindings(["a", "b"]), d = scene.prepareBindings(["a", "b"]);
  scene.commitBindings(d);
  assert.throws(() => scene.commitBindings(c), /stale/);
  assert.equal(scene.isCurrent("b", c.bindings.b), false);
  assert.equal(scene.isCurrent("b", d.bindings.b), true);
  assert.throws(() => scene.commitBindings(structuredClone(d)), /stale/);
});

test("retired bodies and scenes cannot be revived by old callbacks or old binding candidates", () => {
  const owner = createMobVisualAllocator(), a = owner.createScene(5);
  const before = a.prepareBindings(["same-business"]); a.commitBindings(before);
  a.commitBindings(a.prepareBindings([]));
  const regenerated = a.prepareBindings(["same-business"]);
  assert.notEqual(regenerated.bindings["same-business"].bodyKey, before.bindings["same-business"].bodyKey);
  a.commitBindings(regenerated); a.retire();
  assert.deepEqual(a.getBindings(), {});
  assert.equal(a.isCurrent("same-business", regenerated.bindings["same-business"]), false);
  assert.throws(() => a.prepareBindings(["same-business"]), /retired/);
  const b = owner.createScene(), restoredA = owner.createScene();
  const next = restoredA.prepareBindings(["same-business"]);
  assert.ok(next.sceneEpoch > b.sceneEpoch);
  assert.notEqual(next.bindings["same-business"].bodyKey, regenerated.bindings["same-business"].bodyKey);
});

test("duplicate IDs, epoch rewind and serial/epoch overflow fail before publication", () => {
  const owner = createMobVisualAllocator(), scene = owner.createScene();
  assert.throws(() => owner.createScene(0), /increase/);
  assert.throws(() => scene.prepareBindings(["a", "a"]), /duplicate/);
  assert.throws(() => scene.prepareBindings(["__proto__"]));
  assert.throws(() => scene.prepareBindings(Array.from({ length: 129 }, (_, i) => `m${i}`)));
  const last = createMobVisualAllocator({ lastVisualSerial: Number.MAX_SAFE_INTEGER - 1 }).createScene();
  assert.throws(() => last.prepareBindings(["a", "b"]), /exhausted/);
  const reserved = last.prepareBindings(["a"]); last.commitBindings(reserved);
  assert.equal(last.prepareBindings(["a"]).bindings.a.bodyKey, reserved.bindings.a.bodyKey);
  assert.throws(() => last.prepareBindings(["a", "b"]), /exhausted/);
  assert.throws(() => createMobVisualAllocator({ lastSceneEpoch: Number.MAX_SAFE_INTEGER }).createScene());
});
