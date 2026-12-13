import assert from "node:assert/strict";
import test from "node:test";
import { createMapSession } from "../map/map-session.mjs";
import { captureSnapshot, mobActionDuration, mobPosition } from "../map/map-runtime-state.mjs";
import { prepareMapAttackCancellation } from "../combat/map-attack-runtime.mjs";
import { beginPlayerAttack } from "../combat/player/player-attack-state.mjs";
import { createAttackRandomSequence } from "../combat/player/player-attack-random.mjs";
import { buildCanonicalAdventureSkillContent } from "../../../scripts/pwa/read-adventure-skill-content.mjs";
import { assertPublishedPlayerAttackContent } from "../../../scripts/pwa/validate-player-attack-content.mjs";
import { applySceneEpochToRenderRoot } from "../presentation/field/portal-scene-epoch.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent as buildMob } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { buildCanonicalAdventureFieldPlanContent as buildField } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import {damageNumberWorldOrderKey} from '../../../../../msc/components/ms-map-adapter/src/world-order.mjs';

const plans = await Promise.all(["230040410", "222010000", "230010000"].map(async (mapId) => {
  const { plan: mobPlan } = await buildMob({ mapId }); return (await buildField({ mapId, mobPlan })).plan;
}));
function prepare(session, plan, now) {
  const epoch = session.nextEpoch();
  return session.prepare(plan, applySceneEpochToRenderRoot(plan.root, epoch), plan.fieldState.player, epoch, now);
}
function arrive(session, plan, now) { const c = prepare(session, plan, now); session.publish(c, () => {}); return c; }

test('staged render ranks and pose caches install only after publication and reject stale commits',()=>{
  const s=createMapSession({maxInactiveMaps:1,inactiveTtlMs:1000});arrive(s,plans[0],0);s.tick();
  const oldRanks=s.active.ranks,oldAttrs=s.active.attrs;
  const numbers=[{key:'damage:0:1',orderKey:damageNumberWorldOrderKey({sceneEpoch:0,eventId:'0:1'})}];
  const pending=s.prepareRender(plans[0].fieldState.player,[],numbers);
  assert.equal(s.active.ranks,oldRanks);assert.equal(s.active.attrs,oldAttrs);
  const accepted=s.prepareRender(plans[0].fieldState.player,[],numbers);accepted.commit();
  assert.equal(s.active.ranks.orderedKeys.at(-1),numbers[0].key);
  assert.throws(()=>pending.commit(),/stale/);assert.throws(()=>accepted.commit(),/stale/);
  const stale=s.prepareRender(plans[0].fieldState.player);s.tick();assert.throws(()=>stale.commit(),/stale/);
  s.close(20);
});

test('number foreground participates in structure and incremental ranks and clears on scene replacement',()=>{
  const s=createMapSession({maxInactiveMaps:1,inactiveTtlMs:1000});const first=arrive(s,plans[0],0);
  const numbers=[{key:'damage:0:1',orderKey:damageNumberWorldOrderKey({sceneEpoch:0,eventId:'0:1'})}];
  const ranks=s.rank(first.renderRoot.children,plans[0].fieldState.player,[],numbers);
  assert.equal(ranks.at(-1).key,numbers[0].key);
  assert.equal(new Set(ranks.map(r=>r.rank)).size,ranks.length);
  s.project(plans[0].fieldState.player,[],numbers);assert.equal(s.active.ranks.orderedKeys.at(-1),numbers[0].key);
  s.project(plans[0].fieldState.player,[],[]);assert.ok(!s.active.ranks.orderedKeys.includes(numbers[0].key));
  arrive(s,plans[1],20);assert.ok(!s.active.ranks.orderedKeys.includes(numbers[0].key));s.close(40);
});

test("atomic A-B-A keeps latest paused business state, allocates fresh visuals and emits only incremental attrs", () => {
  const s = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 });
  const first = arrive(s, plans[0], 0), firstId = s.active.runtime.instanceGeneration;
  for (let i = 0; i < 15; i++) s.tick();
  const before = captureSnapshot(s.active.runtime);
  const patches = s.project(plans[0].fieldState.player);
  assert.ok(patches.length); assert.ok(patches.every((p) => !p.data && !p.children));
  assert.deepEqual(s.project(plans[0].fieldState.player), []);
  arrive(s, plans[1], 100);
  for (let i = 0; i < 30; i++) s.tick();
  assert.equal(s.diagnostics().cached[0].simulationTimeMs, 300, "inactive maps never tick");
  const returned = arrive(s, plans[0], 400);
  assert.equal(returned.cacheResult, "restored"); assert.equal(s.active.runtime.instanceGeneration, firstId);
  assert.deepEqual(captureSnapshot(s.active.runtime), before);
  assert.notDeepEqual(s.active.bindings, first.next.bindings);
  assert.equal(s.diagnostics().cached.length, 1);
  s.close(500); assert.equal(s.diagnostics().activeMapId, null); assert.equal(s.diagnostics().cached.length, 0);
});

test("publication failure preserves active and cached states; elapsed TTL is checked at final preparation", () => {
  const s = createMapSession({ maxInactiveMaps: 1, inactiveTtlMs: 100 });
  arrive(s, plans[0], 0); s.tick(); arrive(s, plans[1], 10);
  const before = s.diagnostics(), candidate = prepare(s, plans[0], 50);
  assert.throws(() => s.publish(candidate, () => { throw new Error("replace failed"); }), /replace failed/);
  assert.deepEqual(s.diagnostics(), before);
  for (let i = 0; i < 10; i++) s.tick();
  const next = arrive(s, plans[0], 110);
  assert.equal(next.cacheResult, "expired"); assert.equal(s.active.runtime.simulationTimeMs, 0);
  assert.notEqual(s.active.runtime.instanceGeneration, before.cached[0].generation);
  assert.equal(s.diagnostics().cached[0].simulationTimeMs, 200);
  s.cleanup(2000); assert.deepEqual(s.diagnostics().cached, []);
});

test("disabled caching recreates only the arrived map and stale staged candidates cannot publish", () => {
  const s = createMapSession({ maxInactiveMaps: 0, inactiveTtlMs: 1000 });
  arrive(s, plans[0], 0); const original = s.active.runtime.instanceGeneration;
  const stale = prepare(s, plans[1], 1); s.tick();
  assert.throws(() => s.publish(stale, () => assert.fail("must not publish")), /stale/);
  arrive(s, plans[1], 2); arrive(s, plans[0], 3);
  assert.ok(s.active.runtime.instanceGeneration > original); assert.deepEqual(s.diagnostics().cached, []);
  assert.equal(s.diagnostics().population, plans[0].mobPlan.placements.length);
});

function reaction(mob, pose, age, recoil = null) {
  const dying = pose === "die";
  mob.combat = { life: dying ? "dying" : "alive", skillHitCount: dying ? 3 : 1,
    pose, reactionFacing: "right", recoil };
  mob.action = dying ? "die1" : "hit1"; mob.actionElapsedMs = age;
  if (mob.motion.kind === "free") mob.motion.velocityX = mob.motion.velocityY = 0;
}

test("death invalidates visual ownership immediately; removal/ranks are retryable and retired records never return in projections", () => {
  const s = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 }); arrive(s, plans[2], 0);
  const target = s.active.runtime.mobs[0], binding = s.active.bindings[target.instanceId], scene = s.active.scene;
  const template = plans[2].mobPlan.templates.find(t => t.templateId === target.templateId);
  reaction(target, "die", mobActionDuration(template.actions.die1) - 20);
  s.tick(); assert.equal(target.combat.life, "retired");
  assert.equal(scene.isCurrent(target.instanceId, binding), false); assert.equal(s.active.bindings[target.instanceId], undefined);
  const count = s.active.runtime.mobs.length, saved = captureSnapshot(s.active.runtime);
  const failed = s.prepareRender(plans[2].fieldState.player);
  assert.deepEqual(failed.removeKeys, [binding.hostKey]);
  assert.ok(!failed.nodes.some(n => n.key === binding.bodyKey || n.key === binding.hostKey));
  assert.ok(!failed.ranks.orderedKeys.includes(binding.hostKey));
  assert.throws(() => s.project(plans[2].fieldState.player), /removeKeys/);
  const retry = s.prepareRender(plans[2].fieldState.player);
  assert.deepEqual(retry.removeKeys, failed.removeKeys); retry.commit();
  assert.throws(() => failed.commit(), /stale/);
  assert.equal(s.active.attrs.has(binding.bodyKey), false); assert.equal(s.active.attrs.has(binding.hostKey), false);
  assert.deepEqual(s.prepareRender(plans[2].fieldState.player).removeKeys, []);
  arrive(s, plans[1], 100); const returned = arrive(s, plans[2], 500);
  assert.deepEqual(captureSnapshot(s.active.runtime), saved); assert.equal(s.active.runtime.mobs.length, count);
  assert.equal(returned.renderRoot.children.filter(n => n.children?.[0]?.tag === "ms-mob").length, count - 1);
  assert.equal(s.active.bindings[target.instanceId], undefined); assert.equal(scene.isCurrent(target.instanceId, binding), false);
});

test("A-B-A keeps hit/die phase, recoil, RNG and complete casualties frozen; failed publication keeps latest source and same-map never resets", () => {
  const s = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 }); arrive(s, plans[2], 0);
  assert.ok(s.active.runtime.mobs.length >= 3);
  reaction(s.active.runtime.mobs[0], "hit", 120, { direction: 1, elapsedMs: 40 });
  reaction(s.active.runtime.mobs[1], "die", 200, { direction: -1, elapsedMs: 160 });
  reaction(s.active.runtime.mobs[2], "die", 0);
  s.active.runtime.attackRngState = createAttackRandomSequence([100, 200, 1]);
  const oldBindings = s.active.bindings;
  s.tick(); const before = captureSnapshot(s.active.runtime);
  const failed = prepare(s, plans[1], 30);
  assert.throws(() => s.publish(failed, () => { throw new Error("publication failure"); }), /publication failure/);
  assert.deepEqual(captureSnapshot(s.active.runtime), before); assert.equal(s.diagnostics().cached.length, 0);
  s.tick(); const latest = captureSnapshot(s.active.runtime);
  arrive(s, plans[1], 50); for (let i = 0; i < 20; i++) s.tick();
  const returned = arrive(s, plans[2], 600);
  assert.equal(returned.cacheResult, "restored"); assert.deepEqual(captureSnapshot(s.active.runtime), latest);
  assert.notDeepEqual(s.active.bindings, oldBindings);
  const sameMap = arrive(s, plans[2], 650);
  assert.equal(sameMap.cacheResult, "same-map"); assert.deepEqual(captureSnapshot(s.active.runtime), latest);
  assert.equal(s.diagnostics().cached.length, 1);
});

test("TTL, eviction and disabled cache reset casualty counts only with a new generation", () => {
  for (const mode of ["ttl", "eviction", "disabled"]) {
    const s = createMapSession({ maxInactiveMaps: mode === "disabled" ? 0 : 1, inactiveTtlMs: 100 });
    arrive(s, plans[2], 0); const generation = s.active.runtime.instanceGeneration;
    reaction(s.active.runtime.mobs[0], "die", 0); arrive(s, plans[1], 10);
    if (mode === "eviction") arrive(s, plans[0], 20);
    arrive(s, plans[2], mode === "ttl" ? 110 : 30);
    assert.ok(s.active.runtime.instanceGeneration > generation);
    assert.ok(s.active.runtime.mobs.every(m => m.combat.life === "alive" && m.combat.skillHitCount === 0 && m.combat.pose === "patrol"));
    assert.equal(s.active.runtime.attackRngState.cursor, 0);
  }
});

test("MapSession explicit attack adapter settles after motion and rejects a retired scene without rewinding the cached map", async () => {
  const s = createMapSession({ maxInactiveMaps: 2, inactiveTtlMs: 1000 }); arrive(s, plans[2], 0);
  s.active.runtime.attackRngState = createAttackRandomSequence(Array(20).fill(200));
  const contentPlan = assertPublishedPlayerAttackContent((await buildCanonicalAdventureSkillContent()).entries);
  let state = s.createAttackState({ contentPlan, sceneEpoch: s.active.scene.sceneEpoch });
  const epoch = state.sceneEpoch, generation = s.active.runtime.instanceGeneration;
  state = beginPlayerAttack(state, { sceneEpoch: epoch, serial: 1, skillId: "5121005", facing: "left",
    attackSpeed: 6, startedAtMs: 0, elapsedMs: 0 }, { ready: true, crossMapPreparing: false }).state;
  let result;
  for (let i = 0; i < 14; i++) {
    s.tick(); const p = mobPosition(s.active.runtime.plan, s.active.runtime.mobs[0]);
    result = s.settleAttack(state, { sceneEpoch: epoch, mapGeneration: generation, atMs: state.atMs + 20,
      player: { worldX: p.worldX + 100, worldY: p.worldY }, cancel: null, eventSequence: state.eventSequenceFloor, numberSlots: 8 });
    assert.equal(result.kind, "stepped"); state = result.state;
  }
  assert.ok(result.outcomes.length > 0); assert.equal(s.active.runtime.mobs[0].actionElapsedMs, 0);
  assert.equal(s.active.runtime.mobs[0].combat.pose, "hit");
  arrive(s, plans[1], 400); arrive(s, plans[2], 500); const saved = captureSnapshot(s.active.runtime);
  const stale = s.settleAttack(state, { sceneEpoch: epoch, mapGeneration: generation, atMs: state.atMs + 20 });
  assert.equal(stale.kind, "stale"); assert.deepEqual(captureSnapshot(s.active.runtime), saved);
  const fresh = s.createAttackState({ contentPlan, sceneEpoch: s.active.scene.sceneEpoch });
  assert.equal(fresh.cast, null); assert.equal(fresh.mapGeneration, generation);
});


test("Portal publishes the settled v3 source snapshot atomically; failed replace leaves the active cast unchanged", async () => {
  const s=createMapSession({maxInactiveMaps:2,inactiveTtlMs:1000});arrive(s,plans[2],0);
  const runtime=s.active.runtime;runtime.attackRngState=createAttackRandomSequence([101]);
  runtime.mobs[0].combat.skillHitCount=2;
  const contentPlan=assertPublishedPlayerAttackContent((await buildCanonicalAdventureSkillContent()).entries);
  let state=s.createAttackState({contentPlan,sceneEpoch:s.active.scene.sceneEpoch});
  state=beginPlayerAttack(state,{sceneEpoch:state.sceneEpoch,serial:1,skillId:"5121004",facing:"left",
    attackSpeed:6,startedAtMs:0,elapsedMs:0},{ready:true,crossMapPreparing:false}).state;
  while(state.atMs<540) {
    s.tick();const p=mobPosition(runtime.plan,runtime.mobs[0]);
    state=s.settleAttack(state,{sceneEpoch:state.sceneEpoch,mapGeneration:runtime.instanceGeneration,atMs:state.atMs+20,
      player:{worldX:p.worldX+100,worldY:p.worldY},cancel:null,eventSequence:state.eventSequenceFloor,numberSlots:8}).state;
  }
  assert.equal(state.cast.targetSummaries.length,1);const before=captureSnapshot(runtime);
  const pending=prepareMapAttackCancellation(runtime,state);
  const target=()=>{const epoch=s.nextEpoch();return s.prepare(plans[1],applySceneEpochToRenderRoot(plans[1].root,epoch),
    plans[1].fieldState.player,epoch,600,pending.runtime);};
  const failed=target();assert.throws(()=>s.publish(failed,()=>{throw new Error("replace failure");}),/replace failure/);
  assert.deepEqual(captureSnapshot(runtime),before);assert.equal(state.cast.targetSummaries.length,1);
  const accepted=target();pending.assertCurrent();s.publish(accepted,()=>{});pending.commit();
  arrive(s,plans[2],700);const saved=captureSnapshot(s.active.runtime);
  assert.equal(saved.formatVersion,3);assert.equal(saved.mobs[0].combat.skillHitCount,3);
  assert.equal(saved.mobs[0].combat.life,"dying");assert.equal(saved.mobs[0].actionElapsedMs,0);
  assert.equal(saved.attackRngState.cursor,1);s.close(800);
});


test('Handler currentMap exposes committed fixed Slots without duplicating population or treating dying as vacant',async()=>{
  const {Handler}=await import('../../../../../lrss/index.mjs');
  const {stepMobSimulation}=await import('../combat/mob/mob-simulation.mjs');
  const s=createMapSession({maxInactiveMaps:2,inactiveTtlMs:1000}),h=new Handler({avatarId:'player:adventure'});h.maps=s;
  const first=prepare(s,plans[2],0);assert.equal(h.currentMap,null);s.publish(first,()=>{});
  const map=h.currentMap,runtime=s.active.runtime,mob=runtime.mobs[0];
  assert.equal(map.runtime,runtime);assert.equal(h.map,runtime);
  assert.equal(map.slots.length,runtime.plan.placements.length);
  const slot=()=>map.slots.find(slot=>slot.id===mob.placementId);
  assert.equal(slot().occupantId,mob.instanceId);assert.ok(Object.isFrozen(slot()));assert.ok(Object.isFrozen(map.slots));
  const template=runtime.plan.templates.find(t=>t.templateId===mob.templateId);
  reaction(mob,'die',mobActionDuration(template.actions.die1)-20);
  const pending=s.prepareBusiness(draft=>stepMobSimulation(draft));
  assert.equal(slot().occupantId,mob.instanceId,'a private retirement cannot release the committed Slot');
  assert.throws(()=>pending.publish(()=>{throw Error('rejected');}),/rejected/);
  assert.equal(slot().occupantId,mob.instanceId);
  pending.commit();assert.equal(slot().occupantId,null);
  assert.ok(runtime.mobs.some(m=>m.instanceId===mob.instanceId),'original retired record remains in the population');
  const same=arrive(s,plans[2],100);assert.equal(same.cacheResult,'same-map');assert.equal(h.currentMap,map);
  arrive(s,plans[0],200);assert.notEqual(h.currentMap,map);
  const back=arrive(s,plans[2],300);assert.equal(back.cacheResult,'restored');
  assert.equal(h.currentMap.slots.find(slot=>slot.id===mob.placementId).occupantId,null);
  assert.equal(s.active.runtime.mobs.find(m=>m.instanceId===mob.instanceId).combat.life,'retired');
  h.close(400);assert.equal(h.currentMap,null);
});
