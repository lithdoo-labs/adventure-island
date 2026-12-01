import assert from "node:assert/strict";
import test from "node:test";

import {
  projectionUpdatesForSameTopology,
  stateWithSceneChildren,
  unifiedWorldChildren,
} from "../world-projection.mjs";

function node(key, sortKey, tieKey, { tag = "ms-world-item", runtime = false, children = [] } = {}) {
  return Object.freeze({
    key,
    tag,
    attrs: Object.freeze({ "stack-rank": "0", visible: "true" }),
    data: Object.freeze({
      ...(runtime ? { m8Runtime: true } : {}),
      provenance: Object.freeze({ sortKey, tieKey }),
    }),
    children: Object.freeze(children),
  });
}

test("static batches, Player, Mob, nameplate, effect and number share one deterministic world order", () => {
  const base = [
    node("static:back", 10, "static:back", { tag: "ms-map-batch" }),
    node("player", 20, "player"),
    node("static:front", 30, "static:front", { tag: "ms-map-batch" }),
  ];
  const dynamic = [
    node("number", 22, "feedback:1", { runtime: true }),
    node("mob", 15, "mob:1", { runtime: true }),
    node("effect", 21, "effect:1", { runtime: true }),
    node("nameplate", 18, "name:1", { runtime: true }),
  ];
  const ordered = unifiedWorldChildren(base, dynamic);
  assert.deepEqual(ordered.map(({ key }) => key), [
    "static:back", "mob", "nameplate", "player", "effect", "number", "static:front",
  ]);
  assert.deepEqual(ordered.map(({ attrs }) => attrs["stack-rank"]), ["1", "2", "3", "4", "5", "6", "7"]);
});
test("equal-depth ties are independent of insertion and JavaScript callback order", () => {
  const values = [
    node("c", 20, "03", { runtime: true }),
    node("a", 20, "01", { runtime: true }),
    node("b", 20, "02", { runtime: true }),
  ];
  assert.deepEqual(unifiedWorldChildren([], values).map(({ key }) => key), ["a", "b", "c"]);
  assert.deepEqual(unifiedWorldChildren([], [...values].reverse()).map(({ key }) => key), ["a", "b", "c"]);
});

test("same topology produces updates while insertion, removal, reorder or tag swap requires replace", () => {
  const child = node("player", 20, "player");
  const scene = Object.freeze({
    key: "scene", tag: "ms-scene-view", attrs: Object.freeze({}), data: Object.freeze({}), children: Object.freeze([child]),
  });
  const state = Object.freeze({ zIndex: 0, roots: Object.freeze([scene]) });
  const changed = stateWithSceneChildren(state, "scene", Object.freeze([
    Object.freeze({ ...child, attrs: Object.freeze({ ...child.attrs, visible: "false" }) }),
  ]));
  const updates = projectionUpdatesForSameTopology(state, changed);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].key, "player");
  assert.equal(updates[0].attrs.set.visible, "false");

  const inserted = stateWithSceneChildren(state, "scene", Object.freeze([child, node("effect", 21, "effect", { runtime: true })]));
  assert.equal(projectionUpdatesForSameTopology(state, inserted), null);
  const swapped = stateWithSceneChildren(state, "scene", Object.freeze([
    Object.freeze({ ...child, tag: "ms-morph" }),
  ]));
  assert.equal(projectionUpdatesForSameTopology(state, swapped), null);
});
