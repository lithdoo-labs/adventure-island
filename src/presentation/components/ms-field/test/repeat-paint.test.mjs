import assert from "node:assert/strict";
import test from "node:test";
import { MsMapObject, MsSceneView } from "../src/elements.mjs";
import { createFieldFrames } from "../src/field-frames.mjs";
import { MsMob } from "../../ms-mob/src/ms-mob.mjs";

function fixture() {
  const scene = new MsSceneView();
  const view = { state: "loading", width: 720, height: 480 };
  scene.parentElement = {
    getScenePreparationStatus: () => view,
    getAttribute: name => name.endsWith("width") ? view.width : view.height,
  };
  scene._camera = { x: 80, y: 80 };
  return { scene, view };
}

test("deferred mob poses use both mirrored and previous bounds, resume on host movement, and cancel on removal", () => {
  const { scene, view } = fixture();
  const mob = new MsMob();
  const host = { parentElement: scene, _box: {worldX: 100, worldY: 120} };
  const frame = {width: 50, height: 50, origin: [10, 40]};
  let resumed = 0;
  Object.assign(mob, {
    parentElement: host, isConnected: true, _connected: true,
    _canvas: {style: {}}, getAttribute: () => "ready",
    _painted: { frame, mirror: false, left: -10, top: -40 },
    _selection: () => ({ frame, mirror: true, attrs: {opacity: 128} }),
    _schedule: () => { resumed++; },
  });
  mob._paint(1);
  assert.equal(scene._deferred.size, 1);
  assert.equal(mob._paints, 0);
  scene.refreshPaints();
  assert.equal(resumed, 0);
  view.state = "ready";
  host._box.worldX = 900;
  scene.refreshPaints();
  assert.equal(resumed, 0);
  host._box.worldX = 865;
  scene.refreshPaint(mob);
  assert.equal(resumed, 1, "mirrored left edge enters the guard band");
  host._box.worldX = -100;
  mob._paint(2);
  host._box.worldX = 10;
  scene.refreshPaints();
  assert.equal(resumed, 2, "old right edge could still be on screen");
  host._box.worldX = -100;
  mob._paint(3);
  mob.disconnectedCallback();
  assert.equal(scene._deferred.size, 0);
});

test("deferred object renders the latest phase on camera or viewport change without waiting for a new tick", () => {
  const { scene, view } = fixture();
  view.state = "ready";
  const painted = [], object = new MsMapObject();
  Object.assign(object, {
    isConnected: true, parentElement: scene,
    _box: { worldX: 900, worldY: 100, w: 24, h: 24 },
    _validated: { frames: [0, 1, 2] },
    _fitUnlaidFrameCanvas() {},
    _redrawFrame() { painted.push(this._displayFrame); },
  });
  for (const i of [1, 2]) { object._displayFrame = i; object._paintAnimation(); }
  assert.deepEqual(painted, []);
  view.width = 850;
  scene.refreshPaints();
  scene.refreshPaints();
  assert.deepEqual(painted, [2]);
  view.width = 720;
  object._displayFrame = 0;
  object._paintAnimation();
  scene._camera.x = 500;
  scene.refreshPaints();
  assert.deepEqual(painted, [2, 0]);
  scene._camera.x = 0;
  object._paintAnimation();
  object._stopAnim();
  assert.equal(scene._deferred.size, 0);
});

test("object placement waits for paint and clears a stale larger pose on camera re-entry", () => {
  const { scene, view } = fixture();
  view.state = "ready";
  const object = new MsMapObject();
  const prior = { worldX: 900, worldY: 100, w: 160, h: 36 };
  const latest = { worldX: 990, worldY: 112, w: 12, h: 10 };
  const commits = [];
  Object.assign(object, {
    isConnected: true, parentElement: scene, _validated: { frames: [0] },
    _fitUnlaidFrameCanvas() {},
    _redrawFrame() { commits.push(this._placedBox); },
  });
  object._writeHost(true, prior);
  object._box = latest;
  object._paintAnimation();
  assert.equal(object._placedBox, prior);
  assert.deepEqual(commits, []);
  scene._camera.x = 200; // Only the prior left edge enters the view.
  scene.refreshPaints();
  assert.deepEqual(commits, [latest]);
  assert.equal(scene._deferred.size, 0);
});

test("field clock batches callbacks, supports cancellation during dispatch and releases the last frame", () => {
  const queue = new Map(), seen = [];
  let id = 0;
  const clock = createFieldFrames({
    requestAnimationFrame(fn) { queue.set(++id, fn); return id; },
    cancelAnimationFrame(key) { queue.delete(key); },
  });
  clock.request(time => {
    seen.push(time);
    clock.cancel(later);
    clock.request(next => seen.push(next));
  });
  const later = clock.request(() => assert.fail("cancelled tick"));
  clock.request(time => seen.push(time));
  assert.equal(queue.size, 1);
  const deliver = (key, time) => { const run = queue.get(key); queue.delete(key); run(time); };
  deliver(1, 10);
  assert.deepEqual(seen, [10, 10]);
  deliver(2, 24);
  assert.deepEqual(seen, [10, 10, 24]);
  clock.cancel(clock.request(() => assert.fail("no consumers")));
  assert.equal(queue.size, 0);
});
