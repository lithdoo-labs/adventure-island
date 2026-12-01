/** M8.2 map-local Mob authority: clocks, reactions, knockback and test death. */
import { validateMobPlan } from "./mob-plan-model.mjs";

const freeze = (value) => Object.freeze(value);

function actionDuration(template, action) {
  const frames = template.actions[action] ?? [];
  if (frames.length === 0 || frames.some((frame) => frame.delayMs === null)) return null;
  return frames.reduce((sum, frame) => sum + frame.delayMs, 0);
}

function seekFrame(template, action, elapsedMs) {
  const frames = template.actions[action] ?? [];
  if (frames.length === 0) return 0;
  const duration = actionDuration(template, action);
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

export function createMobPool(planValue, sceneEpoch = 0) {
  const plan = validateMobPlan(planValue);
  const templates = new Map(plan.templates.map((template) => [template.mobId, template]));
  const mobs = plan.placements.map((placement) => {
    const template = templates.get(placement.mobId);
    const action = nextAction(template, template.defaultAction);
    return {
      runtimeId: `${placement.placementId}:e${sceneEpoch}:g1`,
      generation: 1,
      placement,
      template,
      worldX: placement.x,
      worldY: placement.y,
      facing: placement.facing,
      action,
      actionInstanceId: 1,
      actionElapsedMs: 0,
      life: placement.hidden ? "inactive" : "alive",
      effectiveHitCount: 0,
      reactionRemainingMs: 0,
      knockbackVelocityX: 0,
      pendingAttack: null,
      acceptedOutcomes: new Set(),
      nameVisibleRemainingMs: 0,
      removedAtMs: null,
      lastPose: null,
    };
  });
  return {
    mapId: plan.mapId,
    sceneEpoch,
    elapsedMs: 0,
    mobs,
    byId: new Map(mobs.map((mob) => [mob.runtimeId, mob])),
    diagnostics: plan.templates.flatMap((template) => Object.entries(template.actions)
      .filter(([, frames]) => frames.some((frame) => frame.delayMs === null))
      .map(([action]) => freeze({ code: "MOB_ACTION_TIMING_INCOMPLETE", mobId: template.mobId, action }))),
  };
}

export function mobCurrentFrame(mob) {
  const frames = mob.template.actions[mob.action] ?? [];
  return frames[seekFrame(mob.template, mob.action, mob.actionElapsedMs)] ?? frames[0] ?? null;
}

function setAction(mob, action) {
  const selected = nextAction(mob.template, action);
  if (selected === mob.action) return;
  mob.action = selected;
  mob.actionElapsedMs = 0;
  mob.actionInstanceId += 1;
}

export function stepMobPool(pool, elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new TypeError("Mob elapsedMs must be non-negative");
  pool.elapsedMs += elapsedMs;
  for (const mob of pool.mobs) {
    if (mob.life === "removed" || mob.life === "inactive") continue;
    mob.actionElapsedMs += elapsedMs;
    mob.nameVisibleRemainingMs = Math.max(0, mob.nameVisibleRemainingMs - elapsedMs);
    mob.reactionRemainingMs = Math.max(0, mob.reactionRemainingMs - elapsedMs);
    if (mob.life === "dying") {
      const duration = actionDuration(mob.template, mob.action);
      if (duration !== null && mob.actionElapsedMs >= duration) {
        mob.life = "removed";
        mob.removedAtMs = pool.elapsedMs;
      }
      continue;
    }
    if (mob.knockbackVelocityX !== 0) {
      mob.worldX += mob.knockbackVelocityX * elapsedMs / 1000;
      const minX = mob.placement.rx0 ?? mob.placement.x;
      const maxX = mob.placement.rx1 ?? mob.placement.x;
      mob.worldX = Math.max(minX, Math.min(maxX, mob.worldX));
      const sign = Math.sign(mob.knockbackVelocityX);
      const next = Math.max(0, Math.abs(mob.knockbackVelocityX) - 240 * elapsedMs / 1000);
      mob.knockbackVelocityX = sign * next;
    }
    if (mob.reactionRemainingMs === 0 && mob.action === "hit1") setAction(mob, mob.template.defaultAction);
  }
  return pool;
}

/**
 * accepted and reaction are intentionally separate. An existing attack pose
 * and pending impact survive a non-lethal hit; death is the only path here
 * that clears them.
 */
export function applyMobHit(pool, runtimeId, outcome, { attackerX = null } = {}) {
  const mob = pool.byId.get(runtimeId);
  if (!mob || mob.life !== "alive") return freeze({ accepted: false, reason: "TARGET_INACTIVE" });
  if (mob.acceptedOutcomes.has(outcome.outcomeId)) return freeze({ accepted: false, reason: "DUPLICATE_OUTCOME" });
  mob.acceptedOutcomes.add(outcome.outcomeId);
  mob.nameVisibleRemainingMs = 1_500;
  if (outcome.kind === "miss" || outcome.amount <= 0) {
    return freeze({ accepted: true, positive: false, reacted: false, lethal: false, count: mob.effectiveHitCount });
  }
  mob.effectiveHitCount += 1;
  if (mob.effectiveHitCount >= 3) {
    mob.life = "dying";
    mob.pendingAttack = null;
    mob.knockbackVelocityX = 0;
    mob.reactionRemainingMs = 0;
    setAction(mob, mob.template.actions.die1 ? "die1" : mob.template.defaultAction);
    return freeze({ accepted: true, positive: true, reacted: false, lethal: true, count: mob.effectiveHitCount });
  }
  const thresholdMet = outcome.amount >= mob.template.pushed;
  const canReact = thresholdMet && mob.reactionRemainingMs === 0 && Boolean(mob.template.actions.hit1);
  if (canReact) {
    const duration = actionDuration(mob.template, "hit1");
    mob.reactionRemainingMs = duration ?? 300;
    // Keep the authored attack pose and queued impact while still applying
    // physical knockback, as checked in OpenMS. Non-attacking mobs use hit1.
    if (mob.pendingAttack === null) setAction(mob, "hit1");
    const away = attackerX === null ? (mob.facing === "left" ? -1 : 1) : (mob.worldX < attackerX ? -1 : 1);
    mob.knockbackVelocityX = away * Math.min(180, 40 + outcome.amount);
  }
  return freeze({
    accepted: true,
    positive: true,
    reacted: canReact,
    lethal: false,
    count: mob.effectiveHitCount,
    attackPreserved: mob.pendingAttack !== null,
  });
}

export function selectMobTargets(pool, worldX, { maxDistance = 500, maxTargets = 1 } = {}) {
  return pool.mobs
    .filter((mob) => mob.life === "alive" && Math.abs(mob.worldX - worldX) <= maxDistance)
    .sort((a, b) => Math.abs(a.worldX - worldX) - Math.abs(b.worldX - worldX) || a.runtimeId.localeCompare(b.runtimeId))
    .slice(0, maxTargets);
}

export function mobContactAtPlayer(pool, player) {
  for (const mob of pool.mobs) {
    if (mob.life !== "alive" || !mob.template.bodyAttack) continue;
    const frame = mobCurrentFrame(mob);
    const rect = frame?.bodyRect;
    if (rect === null || rect === undefined) continue; // source-absent stays closed
    const left = mob.worldX + (mob.facing === "left" ? -rect.right : rect.left);
    const right = mob.worldX + (mob.facing === "left" ? -rect.left : rect.right);
    const top = mob.worldY + rect.top;
    const bottom = mob.worldY + rect.bottom;
    if (player.worldX >= Math.min(left, right) && player.worldX <= Math.max(left, right)
      && player.worldY >= top && player.worldY <= bottom) return mob;
  }
  return null;
}

function decimal(value) {
  return String(Math.round(value * 1000) / 1000);
}

function clipData(mob) {
  const frames = mob.template.actions[mob.action] ?? [];
  return freeze({
    playback: actionDuration(mob.template, mob.action) === null ? "hold" : (mob.life === "dying" ? "once" : "loop"),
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
        actorVisualId: mob.runtimeId,
        anchor: "feet",
        m8Runtime: true,
        provenance: freeze({ sortKey: baseSort, tieKey: `mob:${mob.placement.sourceIndex}` }),
      }),
      children: freeze([freeze({
        key: `${mob.runtimeId}:body`,
        tag: "ms-mob",
        attrs: freeze({
          action: mob.action,
          facing: mob.facing,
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
      key: `${mob.runtimeId}:name-world`,
      tag: "ms-world-item",
      attrs: freeze({ "world-x": decimal(mob.worldX), "world-y": decimal(mob.worldY), "stack-rank": "1", visible: mob.nameVisibleRemainingMs > 0 ? "true" : "false" }),
      data: freeze({
        actorVisualId: `${mob.runtimeId}:name`, anchor: "feet", m8Runtime: true,
        provenance: freeze({ sortKey: baseSort + 3, tieKey: `name:${mob.placement.sourceIndex}` }),
      }),
      children: freeze([freeze({
        key: `${mob.runtimeId}:nameplate`,
        tag: "ms-nameplate",
        attrs: freeze({ state: mob.life }),
        data: freeze({
          visualInstanceId: `${mob.runtimeId}:name`,
          text: mob.template.name,
          gauge: Math.max(0, 3 - mob.effectiveHitCount) / 3,
          label: `${Math.max(0, 3 - mob.effectiveHitCount)}/3`,
        }),
        children: freeze([]),
      })]),
    }));
  }
  return freeze(nodes);
}
