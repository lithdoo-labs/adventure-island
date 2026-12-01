import assert from "node:assert/strict";
import test from "node:test";
import { createFieldRenderPublisher } from "../field-render-publisher.mjs";

function node(key, tag, attrs = {}, data = {}, children = []) {
  return Object.freeze({
    key,
    tag,
    attrs: Object.freeze({ ...attrs }),
    data: Object.freeze({ ...data }),
    children: Object.freeze(children),
  });
}

function initialState() {
  const avatar = node(
    "player:avatar",
    "ms-avatar",
    { action: "stand", facing: "right", "frame-index": "0", "elapsed-ms": "0", legacy: "pose" },
  );
  const player = node(
    "player:world",
    "ms-world-item",
    { "world-x": "0", "world-y": "0", "stack-rank": "3" },
    { provenance: { sortKey: 1, layer: 0, zM: 0 } },
    [avatar],
  );
  const back = node("back:0", "ms-map-back", { "view-x": "0" }, { layout: { viewportWidth: 800 } });
  const object = node("obj:0", "ms-map-object", { "world-x": "10" }, { layout: { viewportWidth: 800 } });
  const portal = node("portal:0", "ms-portal-visual", { visible: "false" });
  const scene = node(
    "scene:0",
    "ms-scene-view",
    { "camera-x": "0", "camera-y": "0", "legacy-camera": "yes" },
    { viewport: { width: 800, height: 600 }, legacyViewport: true },
    [back, player, object, portal],
  );
  return Object.freeze({ zIndex: 0, roots: Object.freeze([node("viewport", "ms-viewport-frame", {}, {}, [scene])]) });
}

function findNode(state, key) {
  const stack = [...state.roots];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current.key === key) return current;
    stack.push(...current.children);
  }
  return null;
}

function withSceneChild(state, child) {
  const viewport = state.roots[0];
  const scene = viewport.children[0];
  const nextScene = Object.freeze({ ...scene, children: Object.freeze([...scene.children, child]) });
  return Object.freeze({
    zIndex: state.zIndex,
    roots: Object.freeze([
      Object.freeze({ ...viewport, children: Object.freeze([nextScene]) }),
    ]),
  });
}

function domainHarness() {
  const calls = [];
  let failUpdate = false;
  let failReplace = false;
  return {
    calls,
    failNextUpdate() { failUpdate = true; },
    failNextReplace() { failReplace = true; },
    domain: {
      update(update) {
        calls.push({ type: "update", update });
        if (failUpdate) {
          failUpdate = false;
          throw new Error("injected update failure");
        }
      },
      replace(state) {
        calls.push({ type: "replace", state });
        if (failReplace) {
          failReplace = false;
          throw new Error("injected replace failure");
        }
      },
    },
  };
}

test("A1-1 successful scalar and nested Avatar updates survive a same-map structural replace", () => {
  const harness = domainHarness();
  const publisher = createFieldRenderPublisher({
    domain: harness.domain,
    initialState: initialState(),
    initialPublished: { pose: "stand", rank: "3" },
  });

  publisher.update({ nodes: [{
    key: "player:world",
    attrs: { set: { "world-x": "42", "world-y": "17", "stack-rank": "9" } },
    data: { set: { provenance: { sortKey: 99, layer: 3, zM: 4 } } },
  }] }, { pose: "stand", rank: "9" });
  publisher.update({ nodes: [{
    key: "player:avatar",
    attrs: { set: { action: "walk", facing: "left", "frame-index": "2", "elapsed-ms": "135" } },
  }] }, { pose: "walk", rank: "9" });

  const effect = node("effect:test", "ms-effect", { visible: "true" });
  publisher.replace(withSceneChild(publisher.state(), effect), publisher.published());

  const player = findNode(publisher.state(), "player:world");
  const avatar = findNode(publisher.state(), "player:avatar");
  assert.deepEqual(
    { x: player.attrs["world-x"], y: player.attrs["world-y"], rank: player.attrs["stack-rank"] },
    { x: "42", y: "17", rank: "9" },
  );
  assert.deepEqual(player.data.provenance, { sortKey: 99, layer: 3, zM: 4 });
  assert.deepEqual(
    { action: avatar.attrs.action, facing: avatar.attrs.facing, frame: avatar.attrs["frame-index"], elapsed: avatar.attrs["elapsed-ms"] },
    { action: "walk", facing: "left", frame: "2", elapsed: "135" },
  );
  assert.equal(findNode(publisher.state(), "effect:test").tag, "ms-effect");
  assert.deepEqual(harness.calls.map(({ type }) => type), ["update", "update", "replace"]);
});

test("A1-2 interleaved root, viewport, Back/Obj, Portal, Avatar and remove updates survive replace", () => {
  const harness = domainHarness();
  const publisher = createFieldRenderPublisher({
    domain: harness.domain,
    initialState: initialState(),
    initialPublished: { camera: "0", viewport: 800, portal: "false" },
  });

  publisher.update({ nodes: [
    {
      key: "scene:0",
      attrs: { set: { "camera-x": "25", "camera-y": "30" }, remove: ["legacy-camera"] },
      data: { set: { viewport: { width: 1024, height: 768 } }, remove: ["legacyViewport"] },
    },
    { key: "back:0", attrs: { set: { "view-x": "-5" } }, data: { set: { layout: { viewportWidth: 1024 } } } },
  ] }, { camera: "25", viewport: 1024, portal: "false" });
  publisher.update({ nodes: [
    { key: "obj:0", attrs: { set: { "world-x": "18" } }, data: { set: { layout: { viewportWidth: 1024 } } } },
    { key: "portal:0", attrs: { set: { visible: "true" } } },
    { key: "player:avatar", attrs: { set: { action: "jump", "elapsed-ms": "60" }, remove: ["legacy"] } },
  ] }, { camera: "25", viewport: 1024, portal: "true" });
  publisher.replace(
    withSceneChild(publisher.state(), node("nameplate:test", "ms-nameplate", { visible: "true" })),
    publisher.published(),
  );

  const scene = findNode(publisher.state(), "scene:0");
  assert.equal(scene.attrs["camera-x"], "25");
  assert.equal(scene.attrs["legacy-camera"], undefined);
  assert.deepEqual(scene.data.viewport, { width: 1024, height: 768 });
  assert.equal(scene.data.legacyViewport, undefined);
  assert.equal(findNode(publisher.state(), "back:0").attrs["view-x"], "-5");
  assert.equal(findNode(publisher.state(), "obj:0").attrs["world-x"], "18");
  assert.equal(findNode(publisher.state(), "portal:0").attrs.visible, "true");
  assert.equal(findNode(publisher.state(), "player:avatar").attrs.action, "jump");
  assert.equal(findNode(publisher.state(), "player:avatar").attrs.legacy, undefined);
  assert.ok(findNode(publisher.state(), "nameplate:test"));
});

test("A1-3 update/replace failures and invalid candidates do not advance last-successful state or de-duplication", () => {
  const harness = domainHarness();
  const publisher = createFieldRenderPublisher({
    domain: harness.domain,
    initialState: initialState(),
    initialPublished: { camera: "0", pose: "stand" },
  });
  const baseline = publisher.state();
  const published = publisher.published();

  harness.failNextUpdate();
  assert.throws(() => publisher.update(
    { nodes: [{ key: "scene:0", attrs: { set: { "camera-x": "5" } } }] },
    { camera: "5", pose: "stand" },
  ), /injected update failure/u);
  assert.equal(publisher.state(), baseline);
  assert.equal(publisher.published(), published);

  harness.failNextReplace();
  assert.throws(() => publisher.replace(
    withSceneChild(baseline, node("effect:failed", "ms-effect")),
    { camera: "5", pose: "stand" },
  ), /injected replace failure/u);
  assert.equal(publisher.state(), baseline);
  assert.equal(publisher.published(), published);

  const callsBeforeInvalid = harness.calls.length;
  assert.throws(() => publisher.update({
    nodes: [{ key: "missing", attrs: { set: { visible: "true" } } }],
  }), /Updated Render node is missing/u);
  assert.throws(() => publisher.update({
    nodes: [{ key: "scene:0", attrs: { remove: ["not-present"] } }],
  }), /Delta removes missing member/u);
  assert.throws(() => publisher.update({ nodes: [
    { key: "scene:0", attrs: { set: { visible: "true" } } },
    { key: "scene:0", attrs: { set: { visible: "false" } } },
  ] }), /Duplicate RenderNodeUpdate key/u);
  assert.throws(() => publisher.update({
    nodes: [{ key: "scene:0", attrs: { set: { "camera-x": "1" }, remove: ["camera-x"] } }],
  }), /set\/remove overlap/u);
  assert.throws(() => publisher.update({
    nodes: [{ key: "scene:0", data: { set: {} } }],
  }), /data delta is empty/u);
  assert.equal(harness.calls.length, callsBeforeInvalid, "invalid candidates fail before Domain submission");
  assert.equal(publisher.state(), baseline);
  assert.equal(publisher.published(), published);
});
