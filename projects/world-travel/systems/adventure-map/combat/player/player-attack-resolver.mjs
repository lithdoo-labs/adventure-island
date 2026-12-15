/** Original DR-02 business resolver: selection, random amounts, hit reactions and
 * positive-summary settlement. It returns facts; it never writes a live Map.
 * All original rules stay in World Travel, separate from execution scheduling.
 */
import { hasOrdinaryCombat } from '../mob/mob-skill-content.mjs';
import { freezeDeep, list, number, oneOf, record, requireMob } from '../mob/mob-contract.mjs';
import { contactWorldRect, contactRectsIntersect, validateContactPoint } from '../contact/contact-geometry.mjs';
import { drawOutcome201, attackNumberJitter } from './player-attack-random.mjs';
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
    const bounds = contactWorldRect(frames[row.frameIndex].mainRect, facing, row);
    views.set(row.instanceId, { mob, placement, worldX: row.worldX, bounds, eligible: template.attack.eligible });
  }
  requireMob(map.mobs.every(m => m.life !== "alive" || views.has(m.instanceId)), "missing alive target view; no viewport filtering");
  return views;
}

export function resolveAttackTermination(state,map) {
  const replacements=new Map(),settlements=[],reactions=[];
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
  return {replacements,settlements,reactions};
}
export function resolveAttackNode(context,map,input,state,cast,nextCast,nextAtMs) {
  const skill=context.content.skills[cast.skillId];
    validateContactPoint(input.player);
    const views = targetViews(context, map, input.targets);
    const origin = cast.selection ? { worldX: cast.selection.originX, worldY: cast.selection.originY } : input.player;
    const range = contactWorldRect(skill.range, cast.facing, origin);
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
          worldY: view.bounds.top - 15 - (context.content.policy.skills[cast.skillId].nodeTimesMs.length > 1 ? 15 * cast.nextNodeIndex : 0) },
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
  return {nextCast,selected,random,sequence,outcomes,reactions};
}
