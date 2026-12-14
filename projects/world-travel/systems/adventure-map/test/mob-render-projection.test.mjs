import assert from "node:assert/strict";
import test from "node:test";
import { buildMobProjection, prepareMobSceneBase } from "../presentation/field/mob-render-projection.mjs";
import { createMobVisualAllocator } from "../presentation/field/mob-visual-identity.mjs";
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot } from "../map/map-runtime-state.mjs";
import { fixturePlan, planInput } from "./mob-plan-fixture.mjs";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { validateFieldTree } from "../../../../../src/presentation/components/ms-field/src/validate.mjs";
import { MOB_RENDER_LIMITS } from "../../../../../src/presentation/components/ms-mob/src/limits.mjs";
import { applySceneEpochToRenderRoot } from "../presentation/field/portal-scene-epoch.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent as buildContent } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { PUBLISHED_FIELD_PLAN_MAP_IDS, buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";

const sceneTree = (projection, mapId = "222000000") => ({ key: "scene", tag: "ms-scene-view",
  attrs: { "camera-x": "0", "camera-y": "0", visible: "true" }, data: { mapId, pixelSnap: "round" }, children: projection.nodes });
function project(active, scene, offset = 0) {
  const snapshot = captureSnapshot(active), candidate = scene.prepareBindings(snapshot.mobs.map((m) => m.instanceId));
  const ranks = Object.fromEntries(snapshot.mobs.map((m, i) => [m.instanceId, offset + i + 1]));
  return { candidate, projection: buildMobProjection({ plan: active.plan, snapshot, sceneEpoch: scene.sceneEpoch, bindings: candidate.bindings, ranks }) };
}

test("projection emits only visual state, matches both presentation bindings, and owns its output", () => {
  const active = createMapRuntime(fixturePlan(), createMapInstanceAllocator()), before = captureSnapshot(active);
  const scene = createMobVisualAllocator().createScene();
  const { candidate, projection } = project(active, scene);
  assert.deepEqual(captureSnapshot(active), before);
  assert.equal(validateFieldTree(sceneTree(projection)).ok, true);
  scene.commitBindings(candidate);
  for (const host of projection.nodes) {
    const body = host.children[0]; assert.equal(body.tag, "ms-mob"); assert.equal(host.data.anchor, "origin");
    assert.deepEqual(host.data.presentation, body.data.presentation); assert.equal(body.data.presentation.bodyKey, body.key);
    assert.deepEqual(Object.keys(body.data).sort(), ["actions", "mirroring", "presentation"]);
    assert.equal(body.children.length, 0); assert.equal(host.attrs.visible, "true");
    for (const forbidden of ["instanceId", "fh", "velocityX", "rngState", "swim", "routeId", "speed", "templateId"]) {
      assert.equal(forbidden in body.data, false); assert.equal(forbidden in host.data, false);
    }
    assert.ok(Object.isFrozen(body.data.actions));
  }
  assert.equal(projection.nodes[0].attrs["world-y"], "50");
  active.mobs[0].motion.distancePx = 65; active.mobs[0].motion.direction = -1; active.mobs[0].actionElapsedMs = 120;
  const updated = project(active, scene).projection;
  assert.equal(updated.nodes[0].key, projection.nodes[0].key);
  assert.equal(updated.nodes[0].attrs["world-x"], "75"); assert.equal(updated.nodes[0].children[0].attrs.facing, "left");
  assert.equal(updated.nodes[0].children[0].attrs["frame-index"], "1");
  assert.equal(projection.nodes[0].attrs["world-x"], "25");
});

test("A-B-A snapshot restore keeps business IDs and resources but allocates fresh visuals", () => {
  const plan = fixturePlan(), business = createMapInstanceAllocator(), visuals = createMobVisualAllocator();
  const active = createMapRuntime(plan, business), snapshot = captureSnapshot(active), a = visuals.createScene();
  const first = project(active, a); a.commitBindings(first.candidate); a.retire();
  visuals.createScene().retire();
  const restored = restoreSnapshot(plan, snapshot).runtime, returned = visuals.createScene(), second = project(restored, returned);
  assert.deepEqual(restored.mobs.map((m) => m.instanceId), active.mobs.map((m) => m.instanceId));
  for (let i = 0; i < first.projection.nodes.length; i++) {
    const old = first.projection.nodes[i], next = second.projection.nodes[i];
    assert.notEqual(old.key, next.key); assert.notEqual(old.children[0].key, next.children[0].key);
    assert.notEqual(old.data.actorVisualId, next.data.actorVisualId);
    assert.deepEqual(old.children[0].data.actions, next.children[0].data.actions);
  }
  const fresh = createMapRuntime(plan, business);
  assert.notEqual(fresh.mobs[0].instanceId, active.mobs[0].instanceId);
});

test("fixed mirror/frozen actions and tiny fractional coordinates preserve business semantics", () => {
  const input = planInput(); input.templateSources[1].record.info.noFlip = 1;
  delete input.templateSources[1].frames[0].properties.delay;
  const active = createMapRuntime(buildMapSimulationPlan(input), createMapInstanceAllocator());
  const free = active.mobs[1]; free.motion.worldX = -1e-7; free.motion.worldY = 1e-9; free.motion.facing = "right";
  const projection = project(active, createMobVisualAllocator().createScene()).projection, host = projection.nodes[1];
  assert.equal(host.attrs["world-x"], "-0.0000001"); assert.equal(host.attrs["world-y"], "0.000000001");
  assert.equal(host.children[0].data.mirroring, "fixed"); assert.equal(host.children[0].attrs.facing, "left");
  assert.equal(host.children[0].attrs["frame-index"], "0"); assert.equal(host.children[0].attrs["elapsed-ms"], "0");
  assert.equal(validateFieldTree(sceneTree(projection)).ok, true);
});

test("broken or foreign bindings/ranks are rejected before producing a tree", () => {
  const active = createMapRuntime(fixturePlan(), createMapInstanceAllocator()), snapshot = captureSnapshot(active);
  const scene = createMobVisualAllocator().createScene(), candidate = scene.prepareBindings(snapshot.mobs.map((m) => m.instanceId));
  const ids = snapshot.mobs.map((m) => m.instanceId), ranks = Object.fromEntries(ids.map((key, i) => [key, i + 1]));
  for (const change of [
    (b, r) => { delete b[ids[0]]; }, (b) => { b[ids[0]].sceneEpoch++; },
    (b) => { b[ids[0]].bodyKey = b[ids[1]].bodyKey; }, (b) => { b[ids[0]].actorVisualId = b[ids[1]].actorVisualId; },
    (b, r) => { r[ids[0]] = 0; }, (b, r) => { r[ids[0]] = 2147483647; },
    (b, r) => { r[ids[0]] = r[ids[1]]; }, (b, r) => { delete r[ids[0]]; },
  ]) {
    const b = structuredClone(candidate.bindings), r = { ...ranks }; change(b, r);
    assert.throws(() => buildMobProjection({ plan: active.plan, snapshot, sceneEpoch: scene.sceneEpoch, bindings: b, ranks: r }));
  }
});

test("base epoch/player fix precedes Mob injection, including a retained player body", async () => {
  const source = (await buildCanonicalAdventureFieldPlanContent({ mapId: "222000000" })).plan.root;
  const original = structuredClone(source);
  for (const livePlayerBodyKey of ["player:adventure:avatar", "player:adventure:morph:e0:b2"]) {
    const base = prepareMobSceneBase(source, { sceneEpoch: 8, livePlayerBodyKey });
    const player = base.children.find((c) => c.key === "player:adventure");
    assert.equal(player.data.anchor, "feet"); assert.equal(player.data.presentation.sceneEpoch, 8);
    assert.deepEqual(player.data.presentation, player.children[0].data.presentation);
    assert.equal(player.data.presentation.bodyKey, player.children[0].key);
    assert.equal(validateFieldTree(base).ok, true);
    const active = createMapRuntime(fixturePlan(), createMapInstanceAllocator());
    const projection = project(active, createMobVisualAllocator().createScene(8), base.children.length).projection;
    const combined = { ...base, children: [...base.children, ...projection.nodes] };
    assert.equal(validateFieldTree(combined).ok, true);
    assert.throws(() => applySceneEpochToRenderRoot(combined, 9), /Mob identities/);
    assert.throws(() => prepareMobSceneBase(combined, { sceneEpoch: 9, livePlayerBodyKey }), /retired Mob/);
  }
  assert.deepEqual(source, original);
});

test("same-scene structure reprojection uses latest values and no new visual identities", () => {
  const active = createMapRuntime(fixturePlan(), createMapInstanceAllocator()), scene = createMobVisualAllocator().createScene();
  const first = project(active, scene); scene.commitBindings(first.candidate);
  active.mobs[1].motion.worldX = 123; active.mobs[1].actionElapsedMs = 333;
  const replace = project(active, scene); scene.commitBindings(replace.candidate);
  assert.deepEqual(first.projection.nodes.map((n) => n.key), replace.projection.nodes.map((n) => n.key));
  assert.equal(replace.projection.nodes[1].attrs["world-x"], "123");
  assert.equal(replace.projection.nodes[1].children[0].attrs["elapsed-ms"], "333");
  // Renderer Retry does not call a key allocator; the same business projection is reusable.
  assert.deepEqual(project(active, scene).projection, replace.projection);
});

test("all 122 maps project 2133 validated Mob hosts within the measured data budget", async () => {
  const business = createMapInstanceAllocator(), visuals = createMobVisualAllocator(); let count = 0;
  for (const mapId of PUBLISHED_FIELD_PLAN_MAP_IDS) {
    const { plan } = await buildContent({ mapId }), active = createMapRuntime(plan, business), scene = visuals.createScene();
    const { projection } = project(active, scene);
    const result = validateFieldTree(sceneTree(projection, mapId)); assert.equal(result.ok, true, JSON.stringify(result));
    for (const node of projection.nodes) {
      assert.ok(Buffer.byteLength(JSON.stringify(node.children[0].data)) <= MOB_RENDER_LIMITS.maxDataBytes);
      count++;
    }
    scene.retire();
  }
  assert.equal(count, 2133);
});
