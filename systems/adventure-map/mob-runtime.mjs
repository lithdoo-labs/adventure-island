/** M8.2 map-local Mob authority: identity, life, action, reaction and motion. */
import { validateMobPlan } from "./mob-plan-model.mjs";

const freeze = Object.freeze;

// PRODUCT-DECISION: bounded, damage-independent grounded reaction policy.
export const MOB_KNOCKBACK_POLICY = freeze({ initialSpeed: 160, deceleration: 320 });

export function mobActionDuration(template, action) {
  const frames = template.actions[action] ?? [];
  if (frames.length === 0 || frames.some((frame) => frame.delayMs === null)) return null;
  return frames.reduce((sum, frame) => sum + frame.delayMs, 0);
}

function seekFrame(template, action, elapsedMs) {
  const frames = template.actions[action] ?? [];
  if (frames.length === 0) return 0;
  const duration = mobActionDuration(template, action);
  if (duration === null || duration <= 0) return 0;
  let cursor = Math.max(0, elapsedMs) % duration;
  for (let index = 0; index < frames.length; index += 1) {
    cursor -= frames[index].delayMs;
    if (cursor < 0) return index;
  }
  return frames.length - 1;
}

function nextAction(template, preferred) {
  if (template.actions[preferred]?.length) return preferred;
  return template.defaultAction;
}

function lineYAt(foothold, x) {
  const dx = foothold.x2 - foothold.x1;
  if (dx === 0) return foothold.y1;
  const ratio = (x - foothold.x1) / dx;
  return foothold.y1 + (foothold.y2 - foothold.y1) * ratio;
}

function setAction(mob, action) {
  const selected = nextAction(mob.template, action);
  if (selected === mob.action) return;
  mob.action = selected;
  mob.actionElapsedMs = 0;
  mob.actionInstanceId += 1;
}

function retainedPose(mob) {
  const frame = mobCurrentFrame(mob);
  return freeze({
    runtimeId: mob.runtimeId,
    generation: mob.generation,
    sceneEpoch: mob.sceneEpoch,
    x: mob.worldX,
    y: mob.worldY,
    sortKey: mob.placement.sortKey,
    bodyRect: frame?.bodyRect ?? null,
  });
}

function retainPose(pool, mob) {
  const pose = retainedPose(mob);
  mob.lastPose = pose;
  pool.retainedPoses.set(`${mob.runtimeId}:g${mob.generation}`, pose);
}

export function createMobPool(planValue, sceneEpoch = 0, startTimeMs = 0) {
  if (!Number.isFinite(startTimeMs) || startTimeMs < 0) throw new TypeError("Mob startTimeMs must be non-negative");
  const plan = validateMobPlan(planValue);
  const templates = new Map(plan.templates.map((template) => [template.mobId, template]));
  const diagnostics = [];
  for (const template of plan.templates) {
    for (const [action, frames] of Object.entries(template.actions)) {
      if (frames.some((frame) => frame.delayMs === null)) {
        diagnostics.push(freeze({ code: "MOB_ACTION_TIMING_INCOMPLETE", mobId: template.mobId, action }));
      }
    }
    if (template.movementClass === "unsupported") {
      diagnostics.push(freeze({ code: "MOB_MOVEMENT_CLASS_UNSUPPORTED", mobId: template.mobId }));
    }
    if (template.skillRestrictionStatus !== "source-absent") {
      diagnostics.push(freeze({
        code: "MOB_SKILL_RESTRICTION_UNSUPPORTED",
        mobId: template.mobId,
        status: template.skillRestrictionStatus,
      }));
    }
  }
  const mobs = plan.placements.map((placement) => {
    const template = templates.get(placement.mobId);
    const action = nextAction(template, template.defaultAction);
    return {
      runtimeId: `${placement.placementId}:e${sceneEpoch}:g1`,
      sceneEpoch,
      generation: 1,
      placement,
      template,
      worldX: placement.x,
      worldY: placement.y,
      footholdOffsetY: placement.y - lineYAt(placement.foothold, placement.x),
      facing: placement.facing,
      action,
      actionInstanceId: 1,
      actionElapsedMs: 0,
      life: placement.hidden ? "inactive" : "alive",
      effectiveHitCount: 0,
      reactionDeadlineMs: 0,
      reactionRemainingMs: 0,
      reactionOwnsAction: false,
      motion: null,
      knockbackVelocityX: 0,
      pendingAttack: null,
      acceptedOutcomes: new Set(),
      nameVisibleUntilMs: 0,
      nameVisibleRemainingMs: 0,
      removedAtMs: null,
      lastPose: null,
    };
  });
  const pool = {
    mapId: plan.mapId,
    sceneEpoch,
    elapsedMs: startTimeMs,
    mobs,
    byId: new Map(mobs.map((mob) => [mob.runtimeId, mob])),
    retainedPoses: new Map(),
    diagnostics,
  };
  for (const mob of mobs) retainPose(pool, mob);
  return pool;
}

export function mobCurrentFrame(mob) {
  const frames = mob.template.actions[mob.action] ?? [];
  return frames[seekFrame(mob.template, mob.action, mob.actionElapsedMs)] ?? frames[0] ?? null;
}

export function mobWorldBodyRect(mob, frame = mobCurrentFrame(mob)) {
  const rect = frame?.bodyRect;
  if (rect === null || rect === undefined) return null;
  const left = mob.worldX + (mob.facing === "left" ? -rect.right : rect.left);
  const right = mob.worldX + (mob.facing === "left" ? -rect.left : rect.right);
  return freeze({
    left: Math.min(left, right),
    right: Math.max(left, right),
    top: mob.worldY + rect.top,
    bottom: mob.worldY + rect.bottom,
  });
}

export function mobPoseForGeneration(pool, runtimeId, generation) {
  const mob = pool.byId.get(runtimeId);
  if (mob && mob.generation === generation && mob.sceneEpoch === pool.sceneEpoch) return retainedPose(mob);
  return pool.retainedPoses.get(`${runtimeId}:g${generation}`) ?? null;
}

export function mobTargetEligibility(pool, mobOrId, {
  skillId = null,
  targetGeneration = null,
  sceneEpoch = pool.sceneEpoch,
} = {}) {
  const mob = typeof mobOrId === "string" ? pool.byId.get(mobOrId) : mobOrId;
  if (!mob) return freeze({ eligible: false, reason: "TARGET_MISSING" });
  if (sceneEpoch !== pool.sceneEpoch || mob.sceneEpoch !== sceneEpoch) {
    return freeze({ eligible: false, reason: "STALE_SCENE_EPOCH" });
  }
  if (targetGeneration !== null && mob.generation !== targetGeneration) {
    return freeze({ eligible: false, reason: "STALE_TARGET_GENERATION" });
  }
  if (mob.life !== "alive") return freeze({ eligible: false, reason: "TARGET_INACTIVE" });
  if (mob.template.invincible === true) return freeze({ eligible: false, reason: "SOURCE_INVINCIBLE" });
  if (mob.template.notAttack === true) return freeze({ eligible: false, reason: "SOURCE_NOT_ATTACKABLE" });
  if (skillId !== null && mob.template.skillRestrictionStatus !== "source-absent") {
    return freeze({ eligible: false, reason: "SOURCE_SKILL_RESTRICTION_UNSUPPORTED" });
  }
  return freeze({ eligible: true, reason: null });
}

function advanceGroundedMotion(mob, elapsedMs) {
  if (!mob.motion || mob.motion.kind !== "grounded-knockback" || elapsedMs <= 0) return;
  const speed = Math.abs(mob.motion.velocityAlong);
  if (speed === 0) {
    mob.motion = null;
    mob.knockbackVelocityX = 0;
    return;
  }
  const seconds = Math.min(elapsedMs / 1_000, speed / mob.motion.deceleration);
  const sign = Math.sign(mob.motion.velocityAlong);
  const distance = sign * (speed * seconds - 0.5 * mob.motion.deceleration * seconds * seconds);
  const foothold = mob.placement.foothold;
  const dx = foothold.x2 - foothold.x1;
  const dy = foothold.y2 - foothold.y1;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    mob.motion = null;
    mob.knockbackVelocityX = 0;
    return;
  }
  const tangentX = dx / length;
  mob.worldX = Math.max(mob.placement.rx0, Math.min(mob.placement.rx1, mob.worldX + tangentX * distance));
  mob.worldY = lineYAt(foothold, mob.worldX) + mob.footholdOffsetY;
  const remaining = Math.max(0, speed - mob.motion.deceleration * seconds);
  mob.motion.velocityAlong = sign * remaining;
  mob.knockbackVelocityX = tangentX * mob.motion.velocityAlong;
  if (remaining === 0 || mob.worldX === mob.placement.rx0 || mob.worldX === mob.placement.rx1) {
    mob.motion = null;
    mob.knockbackVelocityX = 0;
  }
}

function advanceMob(pool, mob, fromMs, toMs) {
  let cursor = fromMs;
  while (cursor < toMs && mob.life !== "removed" && mob.life !== "inactive") {
    let boundary = toMs;
    if (mob.reactionDeadlineMs > cursor) boundary = Math.min(boundary, mob.reactionDeadlineMs);
    const deathDuration = mob.life === "dying" ? mobActionDuration(mob.template, mob.action) : null;
    if (deathDuration !== null) boundary = Math.min(boundary, cursor + Math.max(0, deathDuration - mob.actionElapsedMs));
    if (mob.motion) {
      const stopMs = Math.abs(mob.motion.velocityAlong) / mob.motion.deceleration * 1_000;
      boundary = Math.min(boundary, cursor + stopMs);
    }
    const delta = Math.max(0, boundary - cursor);
    mob.actionElapsedMs += delta;
    advanceGroundedMotion(mob, delta);
    cursor = boundary;

    if (mob.life === "dying" && deathDuration !== null && mob.actionElapsedMs >= deathDuration) {
      retainPose(pool, mob);
      mob.life = "removed";
      mob.removedAtMs = cursor;
      break;
    }
    if (mob.reactionDeadlineMs !== 0 && cursor >= mob.reactionDeadlineMs) {
      mob.reactionDeadlineMs = 0;
      mob.reactionRemainingMs = 0;
      if (mob.reactionOwnsAction && mob.action === "hit1") setAction(mob, mob.template.defaultAction);
      mob.reactionOwnsAction = false;
    }
    if (delta === 0 && boundary === toMs) break;
  }
  mob.nameVisibleRemainingMs = Math.max(0, mob.nameVisibleUntilMs - toMs);
  mob.reactionRemainingMs = Math.max(0, mob.reactionDeadlineMs - toMs);
  retainPose(pool, mob);
}

export function stepMobPool(pool, elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new TypeError("Mob elapsedMs must be non-negative");
  const fromMs = pool.elapsedMs;
  const toMs = fromMs + elapsedMs;
  for (const mob of pool.mobs) advanceMob(pool, mob, fromMs, toMs);
  pool.elapsedMs = toMs;
  return pool;
}

function beginGroundedKnockback(mob, attackerX) {
  if (mob.template.movementClass !== "grounded") return false;
  const foothold = mob.placement.foothold;
  const dx = foothold.x2 - foothold.x1;
  const length = Math.hypot(dx, foothold.y2 - foothold.y1);
  if (length === 0 || dx === 0) return false;
  const desiredX = attackerX === null
    ? (mob.facing === "left" ? -1 : 1)
    : (mob.worldX < attackerX ? -1 : 1);
  const tangentX = dx / length;
  const velocityAlong = desiredX * Math.sign(tangentX) * MOB_KNOCKBACK_POLICY.initialSpeed;
  mob.motion = { kind: "grounded-knockback", velocityAlong, deceleration: MOB_KNOCKBACK_POLICY.deceleration };
  mob.knockbackVelocityX = tangentX * velocityAlong;
  return true;
}

/** Damage acceptance and reaction are deliberately separate decisions. */
export function applyMobHit(pool, runtimeId, outcome, { attackerX = null, skillId = outcome.skillId ?? null } = {}) {
  const mob = pool.byId.get(runtimeId);
  if (!mob) return freeze({ accepted: false, reason: "TARGET_MISSING" });
  if (mob.acceptedOutcomes.has(outcome.outcomeId)) return freeze({ accepted: false, reason: "DUPLICATE_OUTCOME" });
  const eligibility = mobTargetEligibility(pool, mob, {
    skillId,
    targetGeneration: outcome.targetGeneration ?? null,
    sceneEpoch: outcome.sceneEpoch ?? pool.sceneEpoch,
  });
  if (!eligibility.eligible) return freeze({ accepted: false, reason: eligibility.reason });
  mob.acceptedOutcomes.add(outcome.outcomeId);
  mob.nameVisibleUntilMs = pool.elapsedMs + 1_500;
  mob.nameVisibleRemainingMs = 1_500;
  if (outcome.kind === "miss" || outcome.amount <= 0) {
    return freeze({ accepted: true, positive: false, reacted: false, physical: false, lethal: false, count: mob.effectiveHitCount });
  }

  mob.effectiveHitCount += 1;
  if (mob.effectiveHitCount >= 3) {
    retainPose(pool, mob);
    mob.pendingAttack = null;
    mob.motion = null;
    mob.knockbackVelocityX = 0;
    mob.reactionDeadlineMs = 0;
    mob.reactionRemainingMs = 0;
    mob.reactionOwnsAction = false;
    const dieDuration = mobActionDuration(mob.template, "die1");
    if (dieDuration === null) {
      mob.life = "removed";
      mob.removedAtMs = pool.elapsedMs;
      pool.diagnostics.push(freeze({ code: "MOB_DEATH_PRESENTATION_UNSUPPORTED_REMOVED", mobId: mob.template.mobId, runtimeId: mob.runtimeId }));
    } else {
      mob.life = "dying";
      setAction(mob, "die1");
    }
    retainPose(pool, mob);
    return freeze({ accepted: true, positive: true, reacted: false, physical: false, lethal: true, count: mob.effectiveHitCount });
  }

  const hitDuration = mobActionDuration(mob.template, "hit1");
  const thresholdMet = outcome.amount >= mob.template.pushed;
  const canReact = thresholdMet && mob.reactionDeadlineMs <= pool.elapsedMs && hitDuration !== null;
  let physical = false;
  if (canReact) {
    mob.reactionDeadlineMs = pool.elapsedMs + hitDuration;
    mob.reactionRemainingMs = hitDuration;
    const attackPreserved = mob.pendingAttack !== null || /^(attack|skill)/u.test(mob.action);
    if (!attackPreserved) {
      setAction(mob, "hit1");
      mob.reactionOwnsAction = true;
    }
    physical = beginGroundedKnockback(mob, attackerX);
  }
  retainPose(pool, mob);
  return freeze({
    accepted: true,
    positive: true,
    reacted: canReact,
    physical,
    lethal: false,
    count: mob.effectiveHitCount,
    attackPreserved: mob.pendingAttack !== null || /^(attack|skill)/u.test(mob.action),
  });
}

export function mobContactAtPlayer(pool, player) {
  for (const mob of pool.mobs) {
    if (mob.life !== "alive" || mob.template.bodyAttack !== true) continue;
    const rect = mobWorldBodyRect(mob);
    if (rect === null) continue;
    if (player.worldX >= rect.left && player.worldX <= rect.right
      && player.worldY >= rect.top && player.worldY <= rect.bottom) return mob;
  }
  return null;
}

function decimal(value) {
  return String(Math.round(value * 1000) / 1000);
}

function clipData(mob) {
  const frames = mob.template.actions[mob.action] ?? [];
  return freeze({
    playback: mobActionDuration(mob.template, mob.action) === null ? "hold" : (mob.life === "dying" ? "once" : "loop"),
    frames,
  });
}

export function projectMobWorldNodes(pool) {
  const nodes = [];
  for (const mob of pool.mobs) {
    if (mob.life === "removed" || mob.life === "inactive") continue;
    const frameIndex = seekFrame(mob.template, mob.action, mob.actionElapsedMs);
    const baseSort = mob.placement.sortKey;
    nodes.push(freeze({
      key: `${mob.runtimeId}:world`,
      tag: "ms-world-item",
      attrs: freeze({ "world-x": decimal(mob.worldX), "world-y": decimal(mob.worldY), "stack-rank": "1", visible: "true" }),
      data: freeze({
        actorVisualId: mob.runtimeId, anchor: "feet", m8Runtime: true,
        provenance: freeze({ sortKey: baseSort, tieKey: `mob:${mob.placement.sourceIndex}:${mob.runtimeId}` }),
      }),
      children: freeze([freeze({
        key: `${mob.runtimeId}:body`, tag: "ms-mob",
        attrs: freeze({
          action: mob.action,
          facing: mob.template.noFlip === true ? "right" : mob.facing,
          "frame-index": String(frameIndex),
          "elapsed-ms": String(Math.floor(mob.actionElapsedMs)),
          state: mob.life,
        }),
        data: freeze({
          visualInstanceId: `${mob.runtimeId}:a${mob.actionInstanceId}`,
          templateId: mob.template.mobId,
          generation: mob.generation,
          clip: clipData(mob),
        }),
        children: freeze([]),
      })]),
    }));
    nodes.push(freeze({
      key: `${mob.runtimeId}:name-world`, tag: "ms-world-item",
      attrs: freeze({ "world-x": decimal(mob.worldX), "world-y": decimal(mob.worldY), "stack-rank": "1", visible: mob.nameVisibleRemainingMs > 0 ? "true" : "false" }),
      data: freeze({
        actorVisualId: `${mob.runtimeId}:name`, anchor: "feet", m8Runtime: true,
        provenance: freeze({ sortKey: baseSort + 3, tieKey: `name:${mob.placement.sourceIndex}:${mob.runtimeId}` }),
      }),
      children: freeze([freeze({
        key: `${mob.runtimeId}:nameplate`, tag: "ms-nameplate", attrs: freeze({ state: mob.life }),
        data: freeze({
          visualInstanceId: `${mob.runtimeId}:name`, text: mob.template.name,
          gauge: Math.max(0, 3 - mob.effectiveHitCount) / 3,
          label: `${Math.max(0, 3 - mob.effectiveHitCount)}/3`,
        }),
        children: freeze([]),
      })]),
    }));
  }
  return freeze(nodes);
}
