/** One wire owns one active population and a bounded inactive business cache. */
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot, mobPosition, mobActionFrame } from "./map-runtime-state.mjs";
import { createMapStateCache, peek, planTransition, pruneMapStateCache, clearMapStateCache } from "./map-state-cache.mjs";
import { createMobVisualAllocator } from "./mob-visual-identity.mjs";
import { buildMobProjection, mobDecimalAttr } from "./mob-render-projection.mjs";
import { bindStaticDepthUnits, playerDynamicOrderKey } from "./world-depth-plan.mjs";
import { mobWorldOrderKey, attachedEffectOrderKey } from "../../components/ms-map-adapter/src/world-order.mjs";
import { planWorldRanks, applyWorldRankPlan, worldRankPatches } from "./world-rank-plan.mjs";
import { validateFieldTree } from "../../components/ms-field/src/validate.mjs";
import { validateFieldPlan } from "./field-plan-model.mjs";
import { stepMobSimulation } from "./mob-simulation.mjs";

export const MAP_SESSION_DEFAULT_CONFIG = Object.freeze({ maxInactiveMaps: 3, inactiveTtlMs: 300000 });
function dynamicKeys(active, player, effects, numbers = []) {
  const plan = active.runtime.plan, owner = playerDynamicOrderKey(player, active.depth);
  return [{ key: "player:adventure", orderKey: owner }, ...active.runtime.mobs.map((mob) => {
    const placement = active.placements.get(mob.placementId);
    const anchor = mob.motion.kind === "ground" ? active.supports.get(mobPosition(plan, mob).supportId) : placement.depthAnchor;
    return { key: active.bindings[mob.instanceId].hostKey, orderKey: mobWorldOrderKey(placement, anchor) };
  }), ...effects.map((e) => ({ key: e.key, orderKey: attachedEffectOrderKey(owner, { relation: e.relation, castSerial: e.orderSerial }) })), ...numbers];
}
function ranksFor(active, player, effects = [], numbers = []) {
  return planWorldRanks({ staticUnits: active.staticUnits, dynamics: dynamicKeys(active, player, effects, numbers), previous: active.ranks });
}
export function createMapSession(config) {
  let cache = createMapStateCache(config), active = null, closed = false, revision = 0, lastCleanup = 0, lastEpoch = -1;
  const instances = createMapInstanceAllocator(), visuals = createMobVisualAllocator(), candidates = new WeakMap();
  return {
    get active() { return active; },
    nextEpoch() { return ++lastEpoch; },
    prepare(fieldPlan, baseRoot, player, sceneEpoch, now) {
      if (closed) throw new Error("map session is closed");
      lastEpoch = Math.max(lastEpoch, sceneEpoch);
      validateFieldPlan(fieldPlan);
      const plan = fieldPlan.mobPlan;
      if (!plan || !fieldPlan.worldDepthPlan) throw new TypeError("target is missing Mob/depth plans");
      const hit = peek(cache, plan.mapId, plan.compatibilityStamp, now);
      const restored = hit.kind === "hit" ? restoreSnapshot(plan, hit.entry.snapshot) : null;
      const runtime = restored?.kind === "restored" ? restored.runtime : createMapRuntime(plan, instances);
      const nextCache = active ? planTransition(cache, { sourcePlan: active.runtime.plan,
        sourceSnapshot: captureSnapshot(active.runtime), targetMapId: plan.mapId }, now) : cache;
      const scene = visuals.createScene(sceneEpoch), reservation = scene.prepareBindings(runtime.mobs.map((m) => m.instanceId));
      // This binding owner is private until publication; no live owner is mutated.
      scene.commitBindings(reservation);
      const depth = fieldPlan.worldDepthPlan;
      const staticUnits = bindStaticDepthUnits(depth, Object.fromEntries(depth.staticUnits.map((u) => [u.planKey, sceneEpoch ? `${u.planKey}:e${sceneEpoch}` : u.planKey])));
      const next = { runtime, scene, bindings: reservation.bindings, depth, staticUnits, ranks: null, attrs: new Map(),
        placements: new Map(plan.placements.map((p) => [p.placementId, p])), supports: new Map(plan.footholdCollisionPlan.segments.map((s) => [s.id, s])) };
      next.ranks = ranksFor(next, player);
      const ranks = Object.fromEntries(runtime.mobs.map((m) => [m.instanceId, Number(next.ranks.ranks[next.bindings[m.instanceId].hostKey])]));
      const projected = buildMobProjection({ plan, snapshot: captureSnapshot(runtime), sceneEpoch, bindings: next.bindings, ranks });
      const baseChildren = baseRoot.children.map((n) => {
        if (n.key !== "player:adventure") return n;
        const body = n.children[0], presentation = { sceneEpoch, bodyKey: body.key };
        return { ...n, data: { ...n.data, presentation }, children: [{ ...body, data: { ...body.data, presentation } }] };
      });
      const renderRoot = { ...baseRoot, children: applyWorldRankPlan([...baseChildren, ...projected.nodes], next.ranks) };
      const validation = validateFieldTree(renderRoot);
      if (!validation.ok) { scene.retire(); throw new TypeError(`invalid target scene: ${validation.path}: ${validation.detail}`); }
      for (const node of projected.nodes) { next.attrs.set(node.key, node.attrs); next.attrs.set(node.children[0].key, node.children[0].attrs); }
      const candidate = { renderRoot, next, nextCache, cacheResult: restored?.kind === "restored" ? "restored" : hit.kind === "miss" ? hit.reason : "invalid-snapshot" };
      candidates.set(candidate, revision); return candidate;
    },
    publish(candidate, publish) {
      if (closed || candidates.get(candidate) !== revision) {
        if (candidates.has(candidate)) { candidate.next.scene.retire(); candidates.delete(candidate); }
        throw new Error("stale map candidate");
      }
      try { publish(candidate.renderRoot); }
      catch (error) { candidate.next.scene.retire(); candidates.delete(candidate); throw error; }
      // No allocation, parsing, validation or await after the local publication.
      active?.scene.retire(); active = candidate.next; cache = candidate.nextCache; revision++; candidates.delete(candidate);
    },
    tick() { if (!closed && active) { stepMobSimulation(active.runtime); revision++; } },
    cleanup(now) { if (!closed && now - lastCleanup >= 1000) { cache = pruneMapStateCache(cache, now); lastCleanup = now; revision++; } },
    rank(children, player, effects, numbers = []) {
      active.ranks = ranksFor(active, player, effects, numbers);
      return Object.assign(active.ranks.orderedKeys.map((key) => ({ key, rank: active.ranks.ranks[key] })), { capacity: active.ranks.capacity });
    },
    prepareRender(player, effects = [], numbers = []) {
      const owner = active, stamp = revision, baseRanks = active.ranks, baseAttrs = active.attrs, attrsCache = new Map(active.attrs);
      const nodes = [], plan = active.runtime.plan;
      function changed(key, attrs) {
        const previous = attrsCache.get(key) ?? {}, set = Object.fromEntries(Object.entries(attrs).filter(([k, v]) => previous[k] !== v));
        if (Object.keys(set).length) nodes.push({ key, attrs: { set } });
        attrsCache.set(key, { ...previous, ...attrs });
      }
      for (const mob of active.runtime.mobs) {
        const binding = active.bindings[mob.instanceId], position = mobPosition(plan, mob), timing = mobActionFrame(plan, mob);
        changed(binding.hostKey, { "world-x": mobDecimalAttr(position.worldX), "world-y": mobDecimalAttr(position.worldY) });
        const facing = mob.motion.kind === "free" ? mob.motion.facing : mob.motion.kind === "ground"
          ? mob.motion.direction === -1 ? "left" : "right" : active.placements.get(mob.placementId).facing;
        changed(binding.bodyKey, { action: mob.action, facing, "frame-index": String(timing.frameIndex), "elapsed-ms": mobDecimalAttr(timing.elapsedMs) });
      }
      const ranks = ranksFor(active, player, effects, numbers);
      nodes.push(...worldRankPatches(active.ranks.ranks, ranks));
      return {nodes,ranks,commit() {
        if (closed || active !== owner || revision !== stamp || owner.ranks !== baseRanks || owner.attrs !== baseAttrs) throw new Error("stale render candidate");
        owner.ranks=ranks;owner.attrs=attrsCache;
      }};
    },
    project(player, effects = [], numbers = []) {
      const candidate=this.prepareRender(player,effects,numbers);candidate.commit();return candidate.nodes;
    },
    diagnostics() { return { activeMapId: active?.runtime.plan.mapId ?? null, population: active?.runtime.mobs.length ?? 0,
      generation: active?.runtime.instanceGeneration ?? null, simulationTimeMs: active?.runtime.simulationTimeMs ?? null,
      cached: cache.entries.map((e) => ({ mapId: e.mapId, leftAtMs: e.leftAtMs, generation: e.snapshot.instanceGeneration, simulationTimeMs: e.snapshot.simulationTimeMs })), config: cache.config }; },
    close(now) { active?.scene.retire(); active = null; cache = clearMapStateCache(cache, now); closed = true; revision++; },
  };
}
