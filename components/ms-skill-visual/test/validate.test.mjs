import assert from "node:assert/strict";
import test from "node:test";
import { BodyVisualLease, BODY_DISPLAY_GRACE_MS } from "../src/body-visual-lease.mjs";
import { validateEffectData, validateMorphData } from "../src/validate.mjs";

const version = `sha256:${"ab".repeat(32)}`;

function frame(width = 2, height = 2) {
  return {
    durationMs: 120,
    width,
    height,
    origin: [1, 2],
    resource: { namespace: "resource.Skill", key: "morph/1001/stand/0", contentVersion: version },
  };
}

test("morph data accepts a 1x1 frame and rejects an unknown field", () => {
  const data = {
    actions: {
      stand: { sourceFacing: "left", playback: { mode: "loop" }, frames: [frame(1, 1)] },
    },
  };
  assert.equal(validateMorphData(data), data);
  assert.throws(() => validateMorphData({ ...data, extra: true }), /not allowed/);
});

test("effect data keeps the clip closed", () => {
  assert.equal(validateEffectData({ clip: { sourceFacing: "left", playback: { mode: "hold" }, frames: [frame()] } }).clip.frames.length, 1);
  assert.throws(() => validateEffectData({ clip: { sourceFacing: "left", playback: { mode: "hold" }, frames: [frame()] }, actorKey: "nope" }), /clip/);
});

test("a retired body token cannot restore an old snapshot", () => {
  const lease = new BodyVisualLease();
  const first = lease.acquire("body-a", { sceneEpoch: 1, bodyKey: "body-a" });
  assert.equal(lease.release(first, { canvas: {} }), "held");
  const second = lease.acquire("body-b", { sceneEpoch: 1, bodyKey: "body-b" });
  assert.equal(lease.release(first, { canvas: { stale: true } }), "ignored");
  assert.equal(lease.committed(second), true);
  assert.equal(lease.snapshot, null);
});

test("the display grace becomes an error and stays an error", () => {
  const lease = new BodyVisualLease();
  const token = lease.acquire("body-a", { sceneEpoch: 3, bodyKey: "body-a" });
  assert.equal(lease.noteTime(token, BODY_DISPLAY_GRACE_MS), "error");
  assert.equal(lease.acquire("body-b", { sceneEpoch: 3, bodyKey: "body-b" }), null);
  assert.equal(lease.release(token, { canvas: {} }), "cleared");
});
