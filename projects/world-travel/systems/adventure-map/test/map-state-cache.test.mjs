import assert from "node:assert/strict";
import test from "node:test";
import { fixturePlan } from "./mob-plan-fixture.mjs";
import { createMapInstanceAllocator, createMapRuntime, captureSnapshot, restoreSnapshot } from "../map/map-runtime-state.mjs";
import { createMapStateCache, peek, planTransition, pruneMapStateCache, clearMapStateCache } from "../map/map-state-cache.mjs";

const config = { maxInactiveMaps: 2, inactiveTtlMs: 100 };
const allocator = createMapInstanceAllocator();
const active = (mapId) => createMapRuntime(fixturePlan(mapId), allocator);
const leave = (cache, source, targetMapId, now) => planTransition(cache,
  { sourcePlan: source.plan, sourceSnapshot: captureSnapshot(source), targetMapId }, now);

test("cache requires bounded explicit startup configuration; either zero disables", () => {
  for (const bad of [undefined, {}, { ...config, maxInactiveMaps: -1 }, { ...config, maxInactiveMaps: 17 },
    { ...config, maxInactiveMaps: 1.5 }, { ...config, inactiveTtlMs: Infinity }, { ...config, inactiveTtlMs: 3600001 },
    { ...config, idleTtlMs: 20 }]) assert.throws(() => createMapStateCache(bad));
  for (const settings of [{ ...config, maxInactiveMaps: 0 }, { ...config, inactiveTtlMs: 0 }]) {
    const a = active("222000000"), cache = leave(createMapStateCache(settings), a, "222000001", 1);
    assert.equal(cache.entries.length, 0); assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 2).reason, "disabled");
  }
});

test("planning is atomic and reads do not consume, mutate, renew TTL or LRU", () => {
  const a = active("222000000"), initial = createMapStateCache(config);
  const candidate = leave(initial, a, "222000001", 10);
  assert.equal(initial.entries.length, 0); // A rejected publication can discard candidate.
  assert.equal(candidate.entries.length, 1); assert.equal(candidate.entries[0].plan, a.plan);
  const serialized = JSON.stringify(candidate);
  for (const now of [10, 50, 109]) assert.equal(peek(candidate, a.plan.mapId, a.plan.compatibilityStamp, now).kind, "hit");
  assert.equal(JSON.stringify(candidate), serialized);
  assert.equal(peek(candidate, a.plan.mapId, a.plan.compatibilityStamp, 110).reason, "expired");
  assert.equal(candidate.entries.length, 1); assert.equal(pruneMapStateCache(candidate, 110).entries.length, 0);
  assert.equal(candidate.entries.length, 1);
  assert.throws(() => candidate.entries.pop());
});

test("A to B to A pauses business state, removes active target and starts a new departure TTL", () => {
  const a = active("222000000"), b = active("222000001");
  a.simulationTimeMs = 500; a.mobs[1].motion.rngState = 345; a.mobs[1].actionElapsedMs = 700;
  let cache = leave(createMapStateCache(config), a, b.plan.mapId, 10);
  const hit = peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 50);
  const restored = restoreSnapshot(a.plan, hit.entry.snapshot).runtime;
  assert.equal(restored.simulationTimeMs, 500); assert.equal(restored.mobs[1].motion.rngState, 345);
  assert.equal(restored.mobs[1].actionElapsedMs, 700);
  cache = leave(cache, b, a.plan.mapId, 50);
  assert.deepEqual(cache.entries.map((e) => e.mapId), [b.plan.mapId]);
  cache = leave(cache, restored, b.plan.mapId, 60);
  assert.equal(cache.entries[0].leftAtMs, 60); assert.ok(cache.entries[0].entryRevision > hit.entryRevision);
  assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 159).kind, "hit");
  assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 160).reason, "expired");
});

test("capacity uses last departure ordering with a stable serial, and cleanup releases entry references", () => {
  const a = active("222000000"), b = active("222000001"), c = active("222000002");
  let cache = leave(createMapStateCache(config), a, b.plan.mapId, 10);
  cache = leave(cache, b, c.plan.mapId, 10);
  assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 10).kind, "hit");
  cache = leave(cache, c, "222000003", 10);
  assert.deepEqual(cache.entries.map((e) => e.mapId), [b.plan.mapId, c.plan.mapId]);
  assert.equal(cache.entries[1].lruSerial, 3);
  const cleared = clearMapStateCache(cache, 11);
  assert.deepEqual(cleared.entries, []); assert.equal(cleared.serial, 3);
  assert.equal(leave(cleared, a, b.plan.mapId, 12).entries[0].entryRevision, 4);
});

test("final commit lookup rechecks expiration/version and invalid source leaves old cache untouched", () => {
  const a = active("222000000"), b = active("222000001");
  const cache = leave(createMapStateCache(config), a, b.plan.mapId, 0);
  assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 99).kind, "hit");
  assert.equal(peek(cache, a.plan.mapId, a.plan.compatibilityStamp, 100).reason, "expired");
  assert.equal(peek(cache, a.plan.mapId, `sha256:${"2".repeat(64)}`, 99).reason, "incompatible");
  const next = leave(cache, b, "222000002", 100);
  assert.deepEqual(next.entries.map((e) => e.mapId), [b.plan.mapId]);
  const snapshot = structuredClone(captureSnapshot(b)); snapshot.mobs[0].motion.distancePx = -1;
  assert.throws(() => planTransition(cache, { sourcePlan: b.plan, sourceSnapshot: snapshot, targetMapId: a.plan.mapId }, 50));
  assert.equal(cache.entries.length, 1);
  assert.throws(() => peek(next, a.plan.mapId, a.plan.compatibilityStamp, 99));
});

test("same-map travel does not create an inactive copy or change revisions", () => {
  const a = active("222000000"), b = active("222000001");
  const cache = leave(createMapStateCache(config), b, a.plan.mapId, 10);
  const next = leave(cache, a, a.plan.mapId, 20);
  assert.deepEqual(next.entries, cache.entries); assert.equal(next.serial, cache.serial);
});


test('sidecar capture is lazy and cannot commit a partial logical cache transition',()=>{
  const a=active('222000000'),cache=createMapStateCache(config);let calls=0;
  const input={sourcePlan:a.plan,sourceSnapshot:captureSnapshot(a),targetMapId:a.plan.mapId,
    captureSidecars(){calls++;throw Error('sidecar capture');}};
  planTransition(cache,input,1);assert.equal(calls,0,'same map does not capture sidecars');
  planTransition(createMapStateCache({...config,maxInactiveMaps:0}),{...input,targetMapId:'222000001'},1);
  assert.equal(calls,0,'disabled cache does not capture sidecars');
  assert.throws(()=>planTransition(cache,{...input,targetMapId:'222000001'},1),/sidecar capture/);
  assert.equal(calls,1);assert.equal(cache.entries.length,0);assert.equal(cache.serial,0);
  const sidecar={formatVersion:1,phase:7};
  const next=planTransition(cache,{...input,targetMapId:'222000001',captureSidecars:()=>({presentationSidecar:sidecar})},1);
  assert.equal(next.entries[0].presentationSidecar,sidecar);assert.ok(Object.isFrozen(sidecar));
  assert.deepEqual(next.entries[0].snapshot,captureSnapshot(a));
});
