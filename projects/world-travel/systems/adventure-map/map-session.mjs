import { mobPlacement } from "./mob-placement.mjs";
import { hasOrdinaryCombat } from "./mob-skill-content.mjs";
import { deriveSkillSeed } from "./mob-skill-random.mjs";
/** One wire owns one active population and a bounded inactive business cache. */
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot, mobPosition, mobActionFrame, mobFacing, activeMobs, mobOpacity } from "./map-runtime-state.mjs";
import { createMapAttackState, stepMapAttackTick, prepareMapBusinessCandidate } from "./map-attack-runtime.mjs";
import { createMapStateCache, peek, planTransition, pruneMapStateCache, clearMapStateCache } from "./map-state-cache.mjs";
import { createMobVisualAllocator } from "./mob-visual-identity.mjs";
import { buildMobProjection, mobDecimalAttr } from "./mob-render-projection.mjs";
import { bindStaticDepthUnits, playerDynamicOrderKey } from "./world-depth-plan.mjs";
import { mobWorldOrderKey, attachedEffectOrderKey } from "../../../../msc/components/ms-map-adapter/src/world-order.mjs";
import { planWorldRanks, applyWorldRankPlan, worldRankPatches } from "./world-rank-plan.mjs";
import { validateFieldTree } from "../../../../msc/components/ms-field/src/validate.mjs";
import { validateFieldPlan } from "./field-plan-model.mjs";
import { stepMobSimulation } from "./mob-simulation.mjs";
import { effectOwnerOrderKey } from "./mob-ordinary-feedback.mjs";
import { projectCasterEffects } from "./mob-skill-feedback.mjs";
import { createNpcVisualAllocator } from './npc-visual-identity.mjs';
import { advanceNpcRuntime } from './npc-runtime-state.mjs';
import { prepareNpcSession,npcSessionKeys,npcSessionNodes,npcSessionAttributes,stageNpcTicks } from './npc-map-session.mjs';

export const MAP_SESSION_DEFAULT_CONFIG = Object.freeze({ maxInactiveMaps: 3, inactiveTtlMs: 300000 });
export function mapSessionDynamicKeys(active, player, effects, numbers = []) {
  const plan = active.runtime.plan, owner = playerDynamicOrderKey(player, active.depth);
  return [{ key: "player:adventure", orderKey: owner }, ...activeMobs(active.runtime).map((mob) => {
    const placement = mobPlacement(plan,mob);
    const anchor = mob.motion.kind === "ground" ? active.supports.get(mobPosition(plan, mob).supportId) : placement.depthAnchor;
    return { key: active.bindings[mob.instanceId].hostKey, orderKey: mobWorldOrderKey(placement, anchor) };
  }), ...npcSessionKeys(active.npc), ...effects.map((e) => ({ key: e.key, orderKey: attachedEffectOrderKey(
    effectOwnerOrderKey(active.runtime, e.owner, owner),
    { relation: e.relation, castSerial: e.orderSerial, componentIndex: e.componentIndex ?? 0 }) })), ...numbers];
}
function ranksFor(active, player, effects = [], numbers = []) {
  return planWorldRanks({ staticUnits: active.staticUnits, dynamics: mapSessionDynamicKeys(active, player, effects, numbers), previous: active.ranks });
}
export function createMapSession(config) {
  let cache = createMapStateCache(config), active = null, closed = false, revision = 0, lastCleanup = 0, lastEpoch = -1;
  const instances = createMapInstanceAllocator(), visuals = createMobVisualAllocator(), candidates = new WeakMap();
  const npcVisuals=createNpcVisualAllocator();let npcPendingBatch=null;
  let sessionSkillSeed;
  function prepareRender(player, effects = [], numbers = [], runtime = active.runtime, retired = active.retiredBindings, bindings=active.bindings,npcState=active.npc?.state) {
    const owner = active, stamp = revision, baseRanks = active.ranks, baseAttrs = active.attrs, attrsCache = new Map(active.attrs);
    const nodes = [], plan = runtime.plan;
    function changed(key, attrs) {
      const previous = attrsCache.get(key) ?? {}, set = Object.fromEntries(Object.entries(attrs).filter(([k, v]) => previous[k] !== v));
      if (Object.keys(set).length) nodes.push({ key, attrs: { set } });
      attrsCache.set(key, { ...previous, ...attrs });
    }
    for (const mob of activeMobs(runtime)) {
      const binding = bindings[mob.instanceId], position = mobPosition(plan, mob), timing = mobActionFrame(plan, mob);
      changed(binding.hostKey, { "world-x": mobDecimalAttr(position.worldX), "world-y": mobDecimalAttr(position.worldY) });
      const facing = mobFacing(plan, mob);
      changed(binding.bodyKey, { action: mob.action, facing, "frame-index": String(timing.frameIndex), "elapsed-ms": mobDecimalAttr(timing.elapsedMs), opacity: String(mobOpacity(plan, mob)) });
    }
    const npcSequence=active.npc?active.npc.sequence+1:null;
    if(active.npc)for(const patch of npcSessionAttributes(active.npc,npcState,npcSequence))changed(patch.key,patch.attrs);
    const ranks = ranksFor({ ...active, runtime, bindings }, player, effects, numbers);
    let births=[];
    if (Object.keys(bindings).some(id=>!active.bindings[id])) {
      const byId=Object.fromEntries(Object.entries(bindings).map(([id,b])=>[id,Number(ranks.ranks[b.hostKey])]));
      const tree=buildMobProjection({plan,runtime,sceneEpoch:active.scene.sceneEpoch,bindings,ranks:byId});
      births=tree.nodes.filter(n=>!baseAttrs.has(n.key));
    }
    nodes.push(...worldRankPatches(active.ranks.ranks, ranks));
    const removeKeys = Object.freeze(retired.map(b => b.hostKey));
    for (const b of retired) { attrsCache.delete(b.hostKey); attrsCache.delete(b.bodyKey); }
    function assertCurrent() {
      if (closed || active !== owner || revision !== stamp || owner.ranks !== baseRanks || owner.attrs !== baseAttrs) throw new Error("stale render candidate");
    }
    return {nodes,ranks,births,removeKeys,assertCurrent,commit() {
      assertCurrent();
      owner.ranks=ranks;owner.attrs=attrsCache;owner.retiredBindings=[];
      if(owner.npc)owner.npc.sequence=npcSequence;
    }};
  }
  return {
    get active() { return active; },
    replaceNpcDisplayBatch(batch){
      if(closed||!active?.npc)throw new TypeError('NPC Frame owner unavailable');
      const n=active.npc,next=advanceNpcRuntime(n.plan,n.state,{ticks:1,batch,contextRevision:n.contextRevision});
      if(next.displayRevision===n.state.displayRevision)return {kind:'idempotent',revision:n.state.displayRevision};
      if(npcPendingBatch){const prior=advanceNpcRuntime(n.plan,n.state,{ticks:1,batch:npcPendingBatch,contextRevision:n.contextRevision});
        if(prior.lastBatch.key!==next.lastBatch.key)throw new TypeError('conflicting pending NPC batch');
        return {kind:'pending',revision:batch.revision};}
      npcPendingBatch=structuredClone(batch);return {kind:'pending',revision:batch.revision};
    },
    nextEpoch() { return ++lastEpoch; },
    async prepareSkillSeed(plan) {
      sessionSkillSeed ??= crypto.getRandomValues(new Uint32Array(1))[0];
      const generation = instances.nextGeneration;
      return { plan, generation, seed: await deriveSkillSeed(sessionSkillSeed, plan, generation) };
    },
    prepare(fieldPlan, baseRoot, player, sceneEpoch, now, sourceRuntime = active?.runtime, combatContext, skillSeed, carriedEffects = []) {
      if (closed) throw new Error("map session is closed");
      lastEpoch = Math.max(lastEpoch, sceneEpoch);
      validateFieldPlan(fieldPlan);
      const plan = fieldPlan.mobPlan;
      if (!plan || !fieldPlan.worldDepthPlan) throw new TypeError("target is missing Mob/depth plans");
      const hit = peek(cache, plan.mapId, plan.compatibilityStamp, now);
      const restored = hit.kind === "hit" ? restoreSnapshot(plan, hit.entry.snapshot, {combatContext}) : null;
      const sameMap = active?.runtime.plan.mapId === plan.mapId && active.runtime.plan.compatibilityStamp === plan.compatibilityStamp;
      if (plan.formatVersion === 5 && !sameMap && restored?.kind !== "restored"
        && (skillSeed?.plan !== plan || skillSeed.generation !== instances.nextGeneration)) throw new TypeError('missing or stale map skill seed');
      const runtime = sameMap ? active.runtime : restored?.kind === "restored" ? restored.runtime : createMapRuntime(plan, instances, {combatContext, skillSeed:skillSeed?.seed});
      const nextCache = active ? planTransition(cache, { sourcePlan: active.runtime.plan,
        sourceSnapshot: captureSnapshot(sourceRuntime), targetMapId: plan.mapId,sourceNpc:active.npc }, now) : cache;
      const scene = visuals.createScene(sceneEpoch), reservation = scene.prepareBindings(activeMobs(runtime).map((m) => m.instanceId));
      // This binding owner is private until publication; no live owner is mutated.
      scene.commitBindings(reservation);
      const depth = fieldPlan.worldDepthPlan;
      const staticUnits = bindStaticDepthUnits(depth, Object.fromEntries(depth.staticUnits.map((u) => [u.planKey, sceneEpoch ? `${u.planKey}:e${sceneEpoch}` : u.planKey])));
      const next = { runtime, scene, bindings: reservation.bindings, retiredBindings: [], depth, staticUnits, ranks: null, attrs: new Map(),
        supports: new Map(plan.footholdCollisionPlan.segments.map((s) => [s.id, s])) };
      next.npc=prepareNpcSession(fieldPlan.npcPlan,fieldPlan.npcPlan?npcVisuals.createScene(sceneEpoch):null,null,hit.kind==='hit'?hit.entry:null,
        sameMap&&active?.npc?.plan.compatibilityStamp===fieldPlan.npcPlan?.compatibilityStamp?active.npc:null);
      const entryEffects = [...carriedEffects, ...projectCasterEffects(runtime)];
      next.ranks = ranksFor(next, player, entryEffects.map(entry=>entry.effect));
      const ranks = Object.fromEntries(activeMobs(runtime).map((m) => [m.instanceId, Number(next.ranks.ranks[next.bindings[m.instanceId].hostKey])]));
      const projected = buildMobProjection({ plan, ...(hasOrdinaryCombat(plan) ? {runtime} : {snapshot:captureSnapshot(runtime)}), sceneEpoch, bindings: next.bindings, ranks });
      const baseChildren = baseRoot.children.map((n) => {
        if (n.key !== "player:adventure") return n;
        const body = n.children[0], presentation = { sceneEpoch, bodyKey: body.key };
        return { ...n, data: { ...n.data, presentation }, children: [{ ...body, data: { ...body.data, presentation } }] };
      });
      const npcNodes=npcSessionNodes(next.npc,next.ranks);
      const renderRoot = { ...baseRoot,data:{...baseRoot.data,...(next.npc?{npcSource:{planStamp:next.npc.plan.compatibilityStamp,sceneEpoch}}:{})}, children: applyWorldRankPlan([...baseChildren, ...projected.nodes,...npcNodes, ...entryEffects.map(entry=>entry.node)], next.ranks) };
      const validation = validateFieldTree(renderRoot);
      if (!validation.ok) { scene.retire();next.npc?.scene.retire(); throw new TypeError(`invalid target scene: ${validation.path}: ${validation.detail}`); }
      for (const node of [...projected.nodes,...npcNodes]) { next.attrs.set(node.key, node.attrs); next.attrs.set(node.children[0].key, node.children[0].attrs); }
      const candidate = { renderRoot, next, nextCache, cacheResult: sameMap ? "same-map" : restored?.kind === "restored" ? "restored" : hit.kind === "miss" ? hit.reason : "invalid-snapshot" };
      candidates.set(candidate, revision); return candidate;
    },
    publish(candidate, publish) {
      if (closed || candidates.get(candidate) !== revision) {
        if (candidates.has(candidate)) { candidate.next.scene.retire();candidate.next.npc?.scene.retire(); candidates.delete(candidate); }
        throw new Error("stale map candidate");
      }
      try { publish(candidate.renderRoot); }
      catch (error) { candidate.next.scene.retire();candidate.next.npc?.scene.retire(); candidates.delete(candidate); throw error; }
      // No allocation, parsing, validation or await after the local publication.
      active?.scene.retire();active?.npc?.scene.retire(); active = candidate.next; cache = candidate.nextCache;npcPendingBatch=null; revision++; candidates.delete(candidate);
    },
    tick() { if (!closed && active) {
      const nextNpc=stageNpcTicks(active.npc,1,npcPendingBatch);
      stepMobSimulation(active.runtime);
      if(active.npc){active.npc.state=nextNpc;npcPendingBatch=null;}
      const live = activeMobs(active.runtime).map(m => m.instanceId), liveIds = new Set(live);
      const retired = Object.entries(active.bindings).filter(([id]) => !liveIds.has(id)).map(([, binding]) => binding);
      if (retired.length) {
        const reservation = active.scene.prepareBindings(live);
        active.scene.commitBindings(reservation); // Reject late ready/error immediately, even before the next render commit.
        active.bindings = reservation.bindings; active.retiredBindings = [...active.retiredBindings, ...retired];
      }
      revision++;
    } },
    /** Motion, outgoing, AI/ordinary/incoming and feedback preflight share one private candidate. */
    prepareBusiness(work) {
      if(closed || !active)throw new Error('map session is not active');
      const owner=active,stamp=revision,ticket=prepareMapBusinessCandidate(active.runtime,work);
      const npcTicks=(ticket.runtime.simulationTimeMs-active.runtime.simulationTimeMs)/20;
      const npcBatch=npcPendingBatch,npcState=stageNpcTicks(active.npc,npcTicks,npcBatch);
      const live=activeMobs(ticket.runtime).map(m=>m.instanceId),ids=new Set(live);
      const retired=Object.entries(active.bindings).filter(([id])=>!ids.has(id)).map(([,b])=>b);
      const reservation=retired.length || live.some(id=>!active.bindings[id]) ? active.scene.prepareBindings(live):null;
      const retiredBindings=[...active.retiredBindings,...retired];
      const assertCurrent=()=>{if(closed||active!==owner||revision!==stamp)throw new Error('stale session business candidate');ticket.assertCurrent();};
      let render=null;
      const publish=callback=>{
        assertCurrent();
        render?.assertCurrent();
        if(reservation)owner.scene.assertCandidate(reservation);
        ticket.publish(callback);
        render?.commit();
        if(reservation)owner.scene.commitBindings(reservation);
        if(owner.npc){owner.npc.state=npcState;if(npcTicks&&npcPendingBatch===npcBatch)npcPendingBatch=null;}
        owner.bindings=reservation?.bindings ?? owner.bindings;
        owner.retiredBindings=render ? [] : retiredBindings;
        revision++;
      };
      return {runtime:ticket.runtime,result:ticket.result,assertCurrent,publish,commit:()=>publish(()=>{}),
        prepareRender(player,effects,numbers){
          assertCurrent();render=prepareRender(player,effects,numbers,ticket.runtime,retiredBindings,reservation?.bindings ?? owner.bindings,npcState);
          return {nodes:render.nodes,births:render.births,ranks:render.ranks,removeKeys:render.removeKeys};
        }};
    },
    createAttackState(options) {
      if (closed || !active) throw new Error("map session is not active");
      if (options.sceneEpoch !== active.scene.sceneEpoch) throw new Error("foreign attack scene");
      return createMapAttackState(active.runtime, options);
    },
    settleAttack(state, input, prepareFeedback) {
      if (closed || !active) throw new Error("map session is not active");
      if (input.sceneEpoch !== active.scene.sceneEpoch) return Object.freeze({ kind: "stale", state,
        eventSequence: state.eventSequenceFloor, outcomes: Object.freeze([]), reactions: Object.freeze([]) });
      const result = stepMapAttackTick(active.runtime, state, input, prepareFeedback);
      if (result.kind !== "stale") revision++;
      return result;
    },
    cleanup(now) { if (!closed && now - lastCleanup >= 1000) { cache = pruneMapStateCache(cache, now); lastCleanup = now; revision++; } },
    rank(children, player, effects, numbers = []) {
      active.ranks = ranksFor(active, player, effects, numbers);
      return Object.assign(active.ranks.orderedKeys.map((key) => ({ key, rank: active.ranks.ranks[key] })), { capacity: active.ranks.capacity });
    },
    prepareRender,
    project(player, effects = [], numbers = []) {
      const candidate=this.prepareRender(player,effects,numbers);
      if (candidate.removeKeys.length) throw new Error("retirement requires prepareRender removeKeys publication");
      candidate.commit();return candidate.nodes;
    },
    diagnostics() { return { activeMapId: active?.runtime.plan.mapId ?? null, population: active?.runtime.mobs.length ?? 0,
      generation: active?.runtime.instanceGeneration ?? null, simulationTimeMs: active?.runtime.simulationTimeMs ?? null,
      npc:active?.npc?{planStamp:active.npc.plan.compatibilityStamp,contextRevision:active.npc.contextRevision,state:active.npc.state,cacheResult:active.npc.cacheResult,pending:Boolean(npcPendingBatch)}:null,
      cached: cache.entries.map((e) => ({ mapId: e.mapId, leftAtMs: e.leftAtMs, generation: e.snapshot.instanceGeneration, simulationTimeMs: e.snapshot.simulationTimeMs,...(e.npcSidecar?{npc:e.npcSidecar.snapshot}: {}) })), config: cache.config }; },
    close(now) { active?.scene.retire();active?.npc?.scene.retire();npcPendingBatch=null; active = null; cache = clearMapStateCache(cache, now); closed = true; revision++; },
  };
}
