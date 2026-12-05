/** Current-map state and pause/resume snapshots; no clocks, resources or simulation scheduler. */
import { MobContractError, contains, freezeDeep, id, list, number, oneOf, record, requireMob, uniqueBy } from "./mob-contract.mjs";
import { groundPosition, mobSpeed, resolveMobMedium, validateMapSimulationPlan } from "./map-simulation-plan.mjs";
import { createAttackRandom, restoreAttackRandom } from "./player-attack-random.mjs";

export const mobActionDuration = action => action.frames.reduce((sum, f) => sum + f.durationMs, 0);
export const activeMobs = runtime => runtime.mobs.filter(m => m.combat.life !== "retired");
export function mobFacing(plan, mob) {
  const template = plan.templates.find(t => t.templateId === mob.templateId);
  if (template.mirroring === "fixed") return "left";
  return mob.combat.reactionFacing ?? (mob.motion.kind === "free" ? mob.motion.facing
    : mob.motion.kind === "ground" ? (mob.motion.direction === -1 ? "left" : "right")
      : plan.placements.find(p => p.placementId === mob.placementId).facing);
}

function checkCombat(mob, template, placement) {
  const c = record(mob.combat, ["life", "skillHitCount", "pose", "reactionFacing", "recoil"]);
  oneOf(c.life, ["alive", "dying", "retired"]); number(c.skillHitCount, 0, 3, true);
  requireMob(c.life === "alive" ? c.skillHitCount < 3 : c.skillHitCount === 3, "inconsistent life/count");
  oneOf(c.pose, c.life === "alive" ? ["patrol", "hit"] : c.life === "dying" ? ["die"] : ["none"]);
  if (c.pose === "hit" || c.pose === "die") {
    oneOf(c.reactionFacing, ["left", "right"]);
    requireMob(mob.action === (c.pose === "hit" ? "hit1" : "die1"), "reaction action/count mismatch");
  } else requireMob(c.reactionFacing === null && c.recoil === null, "non-reaction pose retains reaction state");
  if (c.recoil !== null) {
    record(c.recoil, ["direction", "elapsedMs"]); oneOf(c.recoil.direction, [-1, 1]);
    number(c.recoil.elapsedMs, 0, 325); requireMob(c.recoil.elapsedMs < 325, "finished recoil must be cleared");
  }
  number(mob.actionElapsedMs);
  if (c.life === "retired") requireMob(mob.action === null && mob.actionElapsedMs === 0, "retired action must be empty");
  else {
    if (c.pose === "patrol") oneOf(mob.action, placement.kind === "free" ? ["fly"] : placement.kind === "ground" ? ["stand", "move"] : ["stand"]);
    const action = template.actions[mob.action];
    requireMob(action.playback.mode !== "freeze-first" || mob.actionElapsedMs === 0, "frozen action must have zero phase");
    requireMob(action.playback.mode !== "once" || mob.actionElapsedMs < mobActionDuration(action), "action phase outside duration");
  }
}

function checkSnapshot(plan, snapshot) {
  record(snapshot, ["formatVersion", "mapId", "compatibilityStamp", "instanceGeneration", "simulationTimeMs", "attackRngState", "mobs"]);
  requireMob(snapshot.formatVersion === 3 && snapshot.mapId === plan.mapId
    && snapshot.compatibilityStamp === plan.compatibilityStamp, "incompatible snapshot");
  number(snapshot.instanceGeneration, 1, Number.MAX_SAFE_INTEGER, true); number(snapshot.simulationTimeMs);
  restoreAttackRandom(snapshot.attackRngState);
  list(snapshot.mobs, plan.placements.length);
  requireMob(snapshot.mobs.length === plan.placements.length, "snapshot must contain the complete admitted population");
  uniqueBy(snapshot.mobs, "instanceId"); const mobs = uniqueBy(snapshot.mobs, "placementId");
  const templates = new Map(plan.templates.map((t) => [t.templateId, t]));
  const routes = new Map(plan.routes.map((r) => [r.routeId, r]));
  for (const p of plan.placements) {
    const mob = mobs.get(p.placementId); requireMob(mob, "missing snapshot placement");
    record(mob, ["instanceId", "placementId", "templateId", "motion", "action", "actionElapsedMs", "combat"]);
    id(mob.instanceId); requireMob(mob.instanceId === instanceId(plan.mapId, snapshot.instanceGeneration, p.placementId), "instance identity mismatch");
    requireMob(mob.templateId === p.templateId && mob.motion?.kind === p.kind, "snapshot motion/template mismatch");
    const t = templates.get(p.templateId), m = mob.motion;
    checkCombat(mob, t, p);
    if (p.kind === "stationary") {
      record(m, ["kind", "offsetX"]); number(m.offsetX, -2_000_000, 2_000_000);
      number(p.worldX + m.offsetX, Math.min(plan.worldBounds.left, p.worldX), Math.max(plan.worldBounds.right, p.worldX));
    }
    else if (p.kind === "ground") {
      record(m, ["kind", "routeId", "distancePx", "direction"]);
      requireMob(m.routeId === p.routeId, "snapshot route mismatch"); const route = routes.get(m.routeId);
      number(m.distancePx, 0, route.lengthPx); oneOf(m.direction, [-1, 1]);
      requireMob((m.distancePx !== 0 || m.direction === 1)
        && (m.distancePx !== route.lengthPx || m.direction === -1), "endpoint direction must face inward");
    } else {
      record(m, ["kind", "worldX", "worldY", "velocityX", "velocityY", "goalX", "goalY", "goalRemainingMs", "rngState", "facing"]);
      requireMob(contains(p.roamingBounds, m.worldX, m.worldY)
        && contains(p.roamingBounds, m.goalX, m.goalY), "free state outside roaming bounds");
      number(m.velocityX, -1000, 1000); number(m.velocityY, -1000, 1000);
      requireMob(Math.hypot(m.velocityX, m.velocityY) <= mobSpeed(plan, t) + 1e-9, "free velocity exceeds cap");
      requireMob(mob.combat.pose === "patrol" || (m.velocityX === 0 && m.velocityY === 0), "reaction/retired free velocity must be zero");
      const config = plan.motionConfig[resolveMobMedium(plan.mapEnvironment)];
      number(m.goalRemainingMs, 0, config.goalLeaseMs); number(m.rngState, 1, 0xffffffff, true);
      oneOf(m.facing, ["left", "right"]);
    }
  }
}

const instanceId = (mapId, generation, placementId) => `mob:${mapId}:${generation}:${placementId}`;

/** Keep one allocator per subsystem lifetime; cancelled allocations are never reclaimed. */
export function createMapInstanceAllocator() {
  let lastGeneration = 0;
  return Object.freeze({ allocate() {
    requireMob(lastGeneration < Number.MAX_SAFE_INTEGER, "map instance generations exhausted");
    return ++lastGeneration;
  } });
}

export function createMapRuntime(inputPlan, allocator, { attackRngState } = {}) {
  const plan = validateMapSimulationPlan(inputPlan), generation = allocator.allocate();
  number(generation, 1, Number.MAX_SAFE_INTEGER, true);
  const templates = new Map(plan.templates.map((t) => [t.templateId, t]));
  const routes = new Map(plan.routes.map((r) => [r.routeId, r]));
  const mobs = plan.placements.map((p) => {
    let motion, action;
    if (p.kind === "free") {
      motion = { kind: "free", worldX: p.worldX, worldY: p.worldY, velocityX: 0, velocityY: 0,
        goalX: p.worldX, goalY: p.worldY, goalRemainingMs: 0, rngState: p.seed32, facing: p.facing }; action = "fly";
    } else if (p.kind === "ground") {
      const route = routes.get(p.routeId), part = route.segments.find((s) => p.worldX >= s.left && p.worldX <= s.right);
      const distancePx = part.startDistancePx + p.worldX - part.left;
      motion = { kind: "ground", routeId: route.routeId, distancePx,
        direction: distancePx === 0 ? 1 : distancePx === route.lengthPx ? -1 : p.facing === "left" ? -1 : 1 };
      action = mobSpeed(plan, templates.get(p.templateId)) === 0 ? "stand" : "move";
    } else { motion = { kind: "stationary", offsetX: 0 }; action = "stand"; }
    return { instanceId: instanceId(plan.mapId, generation, p.placementId), placementId: p.placementId,
      templateId: p.templateId, motion, action, actionElapsedMs: 0,
      combat: { life: "alive", skillHitCount: 0, pose: "patrol", reactionFacing: null, recoil: null } };
  });
  return { plan, instanceGeneration: generation, simulationTimeMs: 0,
    attackRngState: attackRngState ? restoreAttackRandom(attackRngState)
      : createAttackRandom((Number(plan.mapId) ^ Math.imul(generation, 0x9e3779b1) ^ 0x84a77ac) >>> 0), mobs };
}

export function captureSnapshot(active) {
  const plan = validateMapSimulationPlan(active.plan);
  const snapshot = { formatVersion: 3, mapId: plan.mapId, compatibilityStamp: plan.compatibilityStamp,
    instanceGeneration: active.instanceGeneration, simulationTimeMs: active.simulationTimeMs, attackRngState: active.attackRngState, mobs: active.mobs };
  return copyMapRuntimeSnapshot(plan, snapshot);
}

/** Validate and own a snapshot without constructing a second active runtime. */
export function copyMapRuntimeSnapshot(inputPlan, snapshot) {
  const plan = validateMapSimulationPlan(inputPlan);
  checkSnapshot(plan, snapshot);
  return freezeDeep(structuredClone(snapshot));
}

export function restoreSnapshot(inputPlan, snapshot) {
  // Invalid plans and unexpected programming exceptions are not cache misses.
  const plan = validateMapSimulationPlan(inputPlan);
  try { checkSnapshot(plan, snapshot); }
  catch (error) {
    if (error instanceof MobContractError) return { kind: "invalid-snapshot", reason: error.message };
    throw error;
  }
  return { kind: "restored", runtime: { plan, instanceGeneration: snapshot.instanceGeneration,
    simulationTimeMs: snapshot.simulationTimeMs, attackRngState: restoreAttackRandom(snapshot.attackRngState), mobs: structuredClone(snapshot.mobs) } };
}

/** Recompute derived positions; snapshots do not carry a second ground position authority. */
export function mobPosition(plan, mob) {
  const p = plan.placements.find((p) => p.placementId === mob.placementId);
  requireMob(p, "missing placement");
  if (mob.motion.kind === "ground") return groundPosition(plan,
    plan.routes.find((r) => r.routeId === mob.motion.routeId), mob.motion.distancePx);
  return mob.motion.kind === "free" ? { worldX: mob.motion.worldX, worldY: mob.motion.worldY }
    : { worldX: p.worldX + mob.motion.offsetX, worldY: p.worldY };
}

export function mobActionFrame(plan, mob) {
  if (mob.combat.life === "retired") return null;
  const action = plan.templates.find((t) => t.templateId === mob.templateId).actions[mob.action];
  if (action.playback.mode === "freeze-first") return { frameIndex: 0, elapsedMs: 0 };
  let phase = action.playback.mode === "once" ? mob.actionElapsedMs : mob.actionElapsedMs % mobActionDuration(action);
  requireMob(phase >= 0 && phase < mobActionDuration(action), "action frame outside duration");
  for (let i = 0; i < action.frames.length; i++) {
    if (phase < action.frames[i].durationMs) return { frameIndex: i, elapsedMs: mob.actionElapsedMs };
    phase -= action.frames[i].durationMs;
  }
}

/** Source alpha is sampled at the business frame age, never a renderer clock. */
export function mobOpacity(plan, mob) {
  const timing = mobActionFrame(plan, mob);
  if (!timing) return 0;
  const template = plan.templates.find(t => t.templateId === mob.templateId), action = template.actions[mob.action];
  const alpha = template.attack.alpha[mob.action][timing.frameIndex];
  if (!alpha) return 255;
  const phase = action.playback.mode === "freeze-first" ? 0 : action.playback.mode === "loop"
    ? mob.actionElapsedMs % mobActionDuration(action) : mob.actionElapsedMs;
  const local = phase - action.frames.slice(0, timing.frameIndex).reduce((n, f) => n + f.durationMs, 0);
  return Math.floor(alpha.a0 + (alpha.a1 - alpha.a0) * Math.max(0, Math.min(1, local / action.frames[timing.frameIndex].durationMs)));
}
