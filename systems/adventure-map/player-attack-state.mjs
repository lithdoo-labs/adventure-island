import { hasOrdinaryCombat } from "./mob-skill-content.mjs";
/** Pure DR-02 transactions. No Movement, MapSession, DOM, clocks or scheduler imports.
 * The owner must commit state + map + shared eventSequence + outcomes together.
 * Map is a transaction read/compute view; DR-03 commits it into MapSession's sole live roster.
 */
import { freezeDeep, list, number, oneOf, record, requireMob } from "./mob-contract.mjs";
import { validateMapSimulationPlan } from "./map-simulation-plan.mjs";
import { validatePlayerAttackContentPlan } from "./player-attack-content-plan.mjs";
import { contactRectsIntersect, validateContactPoint } from "./contact-geometry.mjs";
import { restoreAttackRandom, drawOutcome201, attackNumberJitter } from "./player-attack-random.mjs";
import { assertAdoptedValue } from './player-attack-policy.mjs';

export const PLAYER_ATTACK_TICK_MS = 20;
const states = new WeakMap(), maps = new WeakSet();
const ownMap = value => { Object.freeze(value.mobs); Object.freeze(value); maps.add(value); return value; };
const ownState = (value, context) => { Object.freeze(value); states.set(value, context); return value; };
const contextOf = state => { const context = states.get(state); requireMob(context, "expected owned attack state"); return context; };
const clock = value => { number(value, 0, Number.MAX_SAFE_INTEGER - 20, true); requireMob(value % 20 === 0, "attack time must be a 20ms boundary"); };
const instanceIdFor = (plan, generation, placementId) => `mob:${plan.mapId}:${generation}:${placementId}`;

/** Minimal life/count read view; map-attack-runtime owns the motion/reaction commit. */
export function createAttackMapState({ plan: inputPlan, instanceGeneration, attackRngState, mobs = null }) {
  const plan = validateMapSimulationPlan(inputPlan);
  number(instanceGeneration, 1, Number.MAX_SAFE_INTEGER, true);
  const supplied = mobs ?? plan.placements.map(p => ({ instanceId: instanceIdFor(plan, instanceGeneration, p.placementId),
    placementId: p.placementId, templateId: p.templateId, life: "alive", skillHitCount: 0 }));
  const placements=[...plan.placements,...supplied.filter(m=>m.summonPlacement && plan.formatVersion===5).map(m=>m.summonPlacement)];
  requireMob(list(supplied,128).length === placements.length, "attack map requires complete population");
  const byPlacement = new Map();
  for (const mob of supplied) {
    record(mob, ["instanceId", "placementId", "templateId", "life", "skillHitCount"],plan.formatVersion===5 ? ["summonPlacement"] : []);
    requireMob(!byPlacement.has(mob.placementId), "duplicate attack placement"); byPlacement.set(mob.placementId, mob);
    oneOf(mob.life, ["alive", "dying", "retired"]); number(mob.skillHitCount, 0, 3, true);
    requireMob(mob.life === "alive" ? mob.skillHitCount < 3 : mob.skillHitCount === 3, "inconsistent attack life/count");
  }
  const copied = placements.map(p => {
    const mob = byPlacement.get(p.placementId);
    requireMob(mob && mob.instanceId === instanceIdFor(plan, instanceGeneration, p.placementId)
      && mob.templateId === p.templateId, "attack population identity mismatch");
    return Object.freeze({ ...mob });
  });
  return ownMap({ plan, instanceGeneration, revision: 0, attackRngState: restoreAttackRandom(attackRngState), mobs: copied });
}

export function createPlayerAttackState({ map, contentPlan, sceneEpoch, atMs = 0, eventSequence = 0, lastCastSerial = 0 }) {
  requireMob(maps.has(map), "expected owned attack map");
  number(sceneEpoch, 0, Number.MAX_SAFE_INTEGER, true); clock(atMs);
  number(eventSequence, 0, Number.MAX_SAFE_INTEGER, true); number(lastCastSerial, 0, Number.MAX_SAFE_INTEGER, true);
  const context = { map, content: validatePlayerAttackContentPlan(contentPlan), mapPlan: map.plan,
    placements: new Map(map.plan.placements.map(p => [p.placementId, p])), templates: new Map(map.plan.templates.map(t => [t.templateId, t])) };
  assertAdoptedValue(context.content.policy, map.plan.attackPolicy);
  return ownState({ sceneEpoch, mapGeneration: map.instanceGeneration, atMs, mapRevision: map.revision,
    eventSequenceFloor: eventSequence, lastCastSerial, cast: null, error: null }, context);
}

/** Rebase a transaction's read view after MapSession motion/retirement, never its counters or RNG.
 * The view is a disposable input snapshot; MapSession remains the live population owner.
 */
export function synchronizePlayerAttackMap(state, map) {
  const context = contextOf(state), previous = context.map;
  requireMob(maps.has(map) && map.plan === previous.plan && map.instanceGeneration === previous.instanceGeneration,
    "cannot rebase attack onto another map generation");
  requireMob(JSON.stringify(map.attackRngState) === JSON.stringify(previous.attackRngState), "attack random state changed outside transaction");
  requireMob(map.mobs.every((mob, i) => {
    const old = previous.mobs[i]?.instanceId===mob.instanceId ? previous.mobs[i] : previous.mobs.find(m=>m.instanceId===mob.instanceId);
    if (!old) return mob.summonPlacement && mob.life==="alive" && mob.skillHitCount===0;
    return mob.instanceId === old.instanceId && mob.skillHitCount === old.skillHitCount
      && (mob.life === old.life || old.life === "dying" && mob.life === "retired");
  }), "attack population changed outside transaction");
  return ownState({ ...state, mapRevision: map.revision }, { ...context, map });
}

/** Owner-side reaction validation failed before committing the transaction. */
export function rejectPlayerAttackTick(state, atMs, eventSequence, error) {
  const context = contextOf(state);
  clock(atMs); requireMob(atMs === state.atMs + 20, "invalid rejected attack tick");
  number(eventSequence, state.eventSequenceFloor, Number.MAX_SAFE_INTEGER, true);
  return finishPlayerAttack(ownState({ ...state, atMs, eventSequenceFloor: eventSequence,
    error: Object.freeze({ code: "ATTACK_SETTLEMENT_INVALID", message: String(error.message) }) }, context), "error");
}

/** Register a NEW existing activeCast, after M8.1 admission. No independent key/reuse/body gate. */
export function beginPlayerAttack(state, activeCast, { ready, crossMapPreparing }) {
  const context = contextOf(state);
  oneOf(ready, [true, false]); oneOf(crossMapPreparing, [true, false]);
  requireMob(activeCast && activeCast.sceneEpoch === state.sceneEpoch, "foreign activeCast scene");
  number(activeCast.serial, 1, Number.MAX_SAFE_INTEGER, true);
  if (activeCast.serial <= state.lastCastSerial) return Object.freeze({ accepted: false, state, reason: "consumed-cast" });
  oneOf(activeCast.skillId, Object.keys(context.content.skills)); oneOf(activeCast.facing, ["left", "right"]);
  requireMob(activeCast.attackSpeed === 6 && activeCast.startedAtMs === state.atMs && activeCast.elapsedMs === 0, "attack must register at existing cast birth");
  const registered = ownState({ ...state, lastCastSerial: activeCast.serial }, context);
  if (!ready || crossMapPreparing || state.error || state.cast) return Object.freeze({ accepted: false, state: registered, reason: "closed-or-busy" });
  const cast = freezeDeep({ sceneEpoch: state.sceneEpoch, mapGeneration: state.mapGeneration,
    castSerial: activeCast.serial, skillId: activeCast.skillId, startedAtMs: activeCast.startedAtMs,
    elapsedMs: 0, facing: activeCast.facing, nextNodeIndex: 0, selection: null, targetSummaries: [] });
  return Object.freeze({ accepted: true, reason: "registered", state: ownState({ ...state, lastCastSerial: activeCast.serial, cast }, context) });
}

export function cancelPlayerAttack(state) {
  const context = contextOf(state);
  requireMob(!state.cast?.targetSummaries.length, "positive cast requires transactional settlement");
  return state.cast ? ownState({ ...state, cast: null }, context) : state;
}

/** Owner acknowledges a repaired error; the consumed serial/old queue is never restored. */
export function clearPlayerAttackError(state) {
  const context = contextOf(state);
  return state.error ? ownState({ ...state, error: null }, context) : state;
}

function worldRect(local, facing, point) {
  return local === null ? null : { left: point.worldX + (facing === "right" ? -local.right : local.left),
    right: point.worldX + (facing === "right" ? -local.left : local.right), top: point.worldY + local.top, bottom: point.worldY + local.bottom };
}

/** Visible-frame facts are taken after motion, before this tick's incoming contact. */
function targetViews(context, map, rows) {
  list(rows, 128);
  const population = new Map(map.mobs.map(m => [m.instanceId, m])), views = new Map();
  for (const row of rows) {
    record(row, ["instanceId", "worldX", "worldY", "facing", "action", "frameIndex"]);
    const mob = population.get(row.instanceId);
    requireMob(mob && !views.has(row.instanceId), "foreign or duplicate attack target view");
    validateContactPoint({ worldX: row.worldX, worldY: row.worldY }); oneOf(row.facing, ["left", "right"]);
    const placement = mob.summonPlacement ?? context.placements.get(mob.placementId), template = context.templates.get(mob.templateId);
    if (mob.life !== "alive") { views.set(row.instanceId, { mob }); continue; }
    oneOf(row.action, [...(placement.kind === "free" ? ["fly", "hit1"] : placement.kind === "ground" ? ["stand", "move", "hit1"] : ["stand", "hit1"]),
      ...(hasOrdinaryCombat(context.mapPlan) ? template.ordinaryAttacks.map(a => a.action) : []), ...(template.skillBindings ?? []).map(b=>b.action)]);
    const frames = template.contact.actions[row.action]; number(row.frameIndex, 0, frames.length - 1, true);
    const facing = template.mirroring === "fixed" ? "left" : row.facing;
    const bounds = worldRect(frames[row.frameIndex].mainRect, facing, row);
    views.set(row.instanceId, { mob, placement, worldX: row.worldX, bounds, eligible: template.attack.eligible });
  }
  requireMob(map.mobs.every(m => m.life !== "alive" || views.has(m.instanceId)), "missing alive target view; no viewport filtering");
  return views;
}

const result = (kind, state, map, eventSequence, outcomes = [], reactions = [], settlements = []) => Object.freeze({ kind, state, map, eventSequence,
  outcomes: Object.freeze(outcomes), reactions: Object.freeze(reactions), settlements: Object.freeze(settlements) });

/** Complete the cast once, using committed positive summaries, never current geometry or new RNG. */
export function finishPlayerAttack(state, kind = "stepped") {
  const context = contextOf(state), map = context.map, replacements = new Map(), settlements = [], reactions = [];
  for (const summary of state.cast?.targetSummaries ?? []) {
    const mob = map.mobs.find(m => m.instanceId === summary.targetInstanceId);
    requireMob(mob?.life === "alive", "invalid cast settlement target");
    const countBefore = mob.skillHitCount, countAfter = countBefore + 1, lethal = countAfter === 3;
    settlements.push(freezeDeep({ ...summary, castSerial: state.cast.castSerial, countBefore, countAfter, lethal }));
    replacements.set(mob.instanceId, Object.freeze({ ...mob, skillHitCount: countAfter, life: lethal ? "dying" : "alive" }));
    if (lethal) reactions.push(freezeDeep({ eventId: summary.eventId, targetInstanceId: mob.instanceId,
      action: "die1", restart: true, direction: summary.direction, recoil: summary.amount > 100 ? "preserve" : "clear",
      terminal: true, clearTargetEffects: true }));
  }
  requireMob(!replacements.size || map.revision < Number.MAX_SAFE_INTEGER, "attack map revision exhausted");
  const nextMap = replacements.size ? ownMap({ ...map, revision: map.revision + 1,
    mobs: map.mobs.map(m => replacements.get(m.instanceId) ?? m) }) : map;
  return result(kind, ownState({ ...state, mapRevision: nextMap.revision, cast: null }, { ...context, map: nextMap }),
    nextMap, state.eventSequenceFloor, [], reactions, settlements);
}

/** One synchronous node transaction. A malformed current tick cancels the queue; prior commits survive. */
export function stepPlayerAttackTick(state, map, input) {
  const context = contextOf(state);
  requireMob(maps.has(map), "expected owned attack map");
  // Late callbacks/ticks must not cancel a newer cast or advance any random stream.
  if (input?.sceneEpoch !== state.sceneEpoch || input?.mapGeneration !== state.mapGeneration
    || map !== context.map || input?.atMs <= state.atMs) {
    return result("stale", state, context.map, state.eventSequenceFloor);
  }
  let nextAtMs = state.atMs, sequenceBase = state.eventSequenceFloor;
  try {
    record(input, ["sceneEpoch", "mapGeneration", "atMs", "player", "targets", "cancel", "eventSequence", "numberSlots"]);
    clock(input.atMs); requireMob(input.atMs === state.atMs + 20, "attack requires every executed 20ms tick"); nextAtMs = input.atMs;
    requireMob(map.revision === state.mapRevision, "attack map transaction revision mismatch");
    number(input.eventSequence, state.eventSequenceFloor, Number.MAX_SAFE_INTEGER, true); sequenceBase = input.eventSequence;
    number(input.numberSlots, 0, 8, true); oneOf(input.cancel, [null, "morph-expired", "teleport", "scene-committed", "closed"]);
    const base = { ...state, atMs: nextAtMs, eventSequenceFloor: input.eventSequence };
    // Cancellation wins a tie, including invalidated geometry on a scene/body transition.
    if (input.cancel) return finishPlayerAttack(ownState(base, context));
    if (!state.cast || state.error) return result("stepped", ownState(base, context), map, input.eventSequence);
    const cast = state.cast, age = nextAtMs - cast.startedAtMs;
    const policy = context.content.policy.skills[cast.skillId], skill = context.content.skills[cast.skillId];
    let nextCast = { ...cast, elapsedMs: age, targetSummaries: [...cast.targetSummaries] };
    if (policy.nodeTimesMs[cast.nextNodeIndex] > age) return result("stepped", ownState({ ...base, cast: freezeDeep(nextCast) }, context), map, input.eventSequence);
    requireMob(policy.nodeTimesMs[cast.nextNodeIndex] > cast.elapsedMs, "attack node cursor inconsistent with clock");
    validateContactPoint(input.player);
    const views = targetViews(context, map, input.targets);
    const origin = cast.selection ? { worldX: cast.selection.originX, worldY: cast.selection.originY } : input.player;
    const range = worldRect(skill.range, cast.facing, origin);
    const eligible = view => view && view.mob.life === "alive" && view.eligible && contactRectsIntersect(range, view.bounds);
    if (cast.selection === null) {
      const selected = [...views.values()].filter(eligible).sort((a, b) => Math.abs(a.worldX - origin.worldX) - Math.abs(b.worldX - origin.worldX)
        || a.placement.sourceOrder - b.placement.sourceOrder
        || (a.mob.placementId < b.mob.placementId ? -1 : a.mob.placementId > b.mob.placementId ? 1 : 0)).slice(0, skill.maxTargets);
      nextCast.selection = freezeDeep({ originX: origin.worldX, originY: origin.worldY, targets: selected.map(v => v.mob.instanceId) });
    }
    const selected = nextCast.selection.targets.map(id => views.get(id)).filter(eligible);
    requireMob(input.numberSlots >= selected.length, "attack number capacity exceeded");
    requireMob(input.eventSequence <= Number.MAX_SAFE_INTEGER - selected.length, "attack event sequence exhausted");
    requireMob(selected.length === 0 || map.revision < Number.MAX_SAFE_INTEGER, "attack map revision exhausted");
    let random = map.attackRngState, sequence = input.eventSequence;
    const outcomes = [], reactions = [];
    for (const view of selected) {
      const drawn = drawOutcome201(random); random = drawn.source;
      const amount = drawn.amount, eventId = `${state.sceneEpoch}:${++sequence}`;
      outcomes.push(freezeDeep({ eventId, sceneEpoch: state.sceneEpoch, mapGeneration: state.mapGeneration,
        castSerial: cast.castSerial, nodeIndex: cast.nextNodeIndex, targetInstanceId: view.mob.instanceId, skillId: cast.skillId,
        kind: amount === 0 ? "miss" : "damage", amount, committedAtMs: nextAtMs,
        numberAnchor: { worldX: (view.bounds.left + view.bounds.right) / 2,
          worldY: view.bounds.top - 15 - (cast.skillId === "5121004" ? 15 * cast.nextNodeIndex : 0) },
        jitter: attackNumberJitter(eventId, amount) }));
      if (amount !== 0) {
        nextCast.targetSummaries = nextCast.targetSummaries.filter(s => s.targetInstanceId !== view.mob.instanceId);
        nextCast.targetSummaries.push({ targetInstanceId: view.mob.instanceId, hasPositive: true, eventId, amount, direction: cast.facing === "left" ? -1 : 1 });
        reactions.push(freezeDeep({ eventId, targetInstanceId: view.mob.instanceId, action: "hit1",
          restart: true, direction: cast.facing === "left" ? -1 : 1,
          recoil: amount > 100 ? "replace" : "preserve", terminal: false, clearTargetEffects: false }));
      }
    }
    nextCast.nextNodeIndex++;
    const nextMap = selected.length ? ownMap({ ...map, revision: map.revision + 1, attackRngState: random,
      mobs: map.mobs }) : map;
    const nextState = ownState({ ...base, mapRevision: nextMap.revision, eventSequenceFloor: sequence,
      cast: freezeDeep(nextCast) }, { ...context, map: nextMap });
    if (nextCast.nextNodeIndex === policy.nodeTimesMs.length) {
      const finished = finishPlayerAttack(nextState);
      return result("stepped", finished.state, finished.map, sequence, outcomes, [...reactions, ...finished.reactions], finished.settlements);
    }
    return result("stepped", nextState, nextMap, sequence, outcomes, reactions);
  } catch (error) {
    // Discard this node, but settle previously accepted positives once on termination.
    const failed = ownState({ ...state, atMs: nextAtMs, eventSequenceFloor: sequenceBase,
      error: Object.freeze({ code: "ATTACK_SETTLEMENT_INVALID", message: String(error.message) }) }, context);
    return finishPlayerAttack(failed, "error");
  }
}

/** Bounded replay of actual per-tick world snapshots, never an end-position shortcut. */
export function stepPlayerAttackTicks(state, map, inputs) {
  list(inputs, 16);
  const outcomes = [], reactions = [], settlements = [];
  let current = result("stepped", state, map, state.eventSequenceFloor);
  for (const input of inputs) {
    current = stepPlayerAttackTick(current.state, current.map, { ...input,
      eventSequence: Number.isSafeInteger(input.eventSequence) && input.eventSequence >= 0 ? Math.max(input.eventSequence, current.eventSequence) : input.eventSequence,
      // Each snapshot gives free slots from feedback predating this batch. New numbers cannot expire within 16 ticks.
      numberSlots: Number.isSafeInteger(input.numberSlots) && input.numberSlots >= 0 && input.numberSlots <= 8 ? input.numberSlots - outcomes.length : input.numberSlots });
    outcomes.push(...current.outcomes); reactions.push(...current.reactions); settlements.push(...current.settlements);
    if (current.kind !== "stepped") break;
  }
  return result(current.kind, current.state, current.map, current.eventSequence, outcomes, reactions, settlements);
}
