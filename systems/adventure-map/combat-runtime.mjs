/**
 * M8.2 Form/skill/hit/feedback authority.
 *
 * Source-backed behavior and PRODUCT-DECISION presentation values stay
 * explicit here; no real damage formula, AI, protocol, drops or EXP exist.
 */
import { applyMobHit, selectMobTargets } from "./mob-runtime.mjs";

export const M8_SKILLS = Object.freeze({
  SUPER_TRANSFORM: "5121003",
  GOLD_FINGER: "5121004",
  DRAGON_STRIKE: "5121001",
});

export const M8_CONTROL_BINDINGS = Object.freeze({
  west: M8_SKILLS.SUPER_TRANSFORM,
  east: M8_SKILLS.GOLD_FINGER,
  north: M8_SKILLS.DRAGON_STRIKE,
});

const SKILL_DEFINITIONS = Object.freeze({
  [M8_SKILLS.GOLD_FINGER]: Object.freeze({
    name: "金手指",
    action: "attack1",
    impactDelayMs: 180,
    actionDurationMs: 540,
    damageLines: 4,
    maxDistance: 320,
    maxTargets: 1,
    lineSpacing: 15,
    effectKind: "gold-finger",
    interruptOnPositivePlayerHit: false,
    evidence: "PRODUCT-DECISION execution timing; OpenMS/GMS062 eligibility and per-line behavior",
  }),
  [M8_SKILLS.DRAGON_STRIKE]: Object.freeze({
    name: "潜龙出渊",
    action: "attack2",
    impactDelayMs: 300,
    actionDurationMs: 760,
    damageLines: 3,
    maxDistance: 520,
    maxTargets: 6,
    lineSpacing: 30,
    effectKind: "dragon-strike",
    interruptOnPositivePlayerHit: true,
    evidence: "PRODUCT-DECISION form gate/timing; OpenMS per-line and cancellation separation",
  }),
});

const freeze = (value) => Object.freeze(value);

function xorshift32(state) {
  let value = state >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return value >>> 0;
}

export function createTestOutcomeProvider({ seed = 0x4d382, missPermille = 200, scripted = [] } = {}) {
  if (!Number.isInteger(seed) || !Number.isInteger(missPermille) || missPermille < 0 || missPermille > 1000) {
    throw new TypeError("invalid M8 test outcome provider configuration");
  }
  let state = seed >>> 0;
  let cursor = 0;
  return {
    config: freeze({ kind: "m8-test-outcomes", seed: seed >>> 0, missPermille, sampling: "per-damage-line-product-decision" }),
    next() {
      if (cursor < scripted.length) {
        const sample = scripted[cursor++];
        if (sample === "miss") return freeze({ kind: "miss", amount: 0 });
        if (Number.isInteger(sample) && sample >= 1 && sample <= 100) return freeze({ kind: "damage", amount: sample });
        throw new TypeError("scripted M8 outcome must be miss or integer 1..100");
      }
      state = xorshift32(state || 1);
      cursor += 1;
      if (state % 1000 < missPermille) return freeze({ kind: "miss", amount: 0 });
      return freeze({ kind: "damage", amount: (state % 100) + 1 });
    },
    snapshot() { return freeze({ state, cursor }); },
  };
}

export function createCombatRuntime({ sceneEpoch = 0, outcomeProvider = createTestOutcomeProvider() } = {}) {
  return {
    elapsedMs: 0,
    sceneEpoch,
    outcomeProvider,
    nextFormId: 1,
    nextCastId: 1,
    nextImpactId: 1,
    nextFeedbackId: 1,
    nextEffectId: 1,
    nextPlayerInteractionId: 1,
    playerBodyInstance: 1,
    form: null,
    playerAction: null,
    playerHit: {
      protectionKind: null,
      protectionRemainingMs: 0,
      alertRemainingMs: 0,
      tintRemainingMs: 0,
      expressionRemainingMs: 0,
    },
    casts: [],
    feedback: [],
    effects: [],
    receipts: [],
    diagnostics: [],
  };
}

export function isM8ControlDown(event) {
  return event?.action === "down" && event?.repeat === false && Object.hasOwn(M8_CONTROL_BINDINGS, event.button);
}

function morphReady() {
  // CMS079 Morph frames are not in the checked-in publication closure. M8
  // uses the explicitly documented procedural product body; unknown source
  // branches remain disabled instead of receiving invented WZ frames.
  return freeze({
    ready: true,
    morphId: "product:super-transform",
    sourceSkillId: M8_SKILLS.SUPER_TRANSFORM,
    capabilities: freeze({ goldFinger: true, dragonStrike: true }),
    actionMap: freeze({ stand: "stand", walk: "walk", jump: "jump", attack1: "attack1", attack2: "attack2" }),
    evidence: "PRODUCT-DECISION procedural body; CMS079 source frame closure absent",
  });
}

export function toggleSuperTransform(runtime) {
  if (runtime.form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM) {
    runtime.form = null;
    runtime.playerBodyInstance += 1;
    return freeze({ accepted: true, kind: "form-exit" });
  }
  const prepared = morphReady();
  if (!prepared.ready) return freeze({ accepted: false, reason: "MORPH_NOT_READY" });
  runtime.form = {
    formInstanceId: `form:${runtime.nextFormId++}`,
    sourceSkillId: M8_SKILLS.SUPER_TRANSFORM,
    morphId: prepared.morphId,
    capabilities: prepared.capabilities,
    actionMap: prepared.actionMap,
    startedAtMs: runtime.elapsedMs,
    expiresAtMs: runtime.elapsedMs + 120_000,
    evidence: prepared.evidence,
  };
  runtime.playerBodyInstance += 1;
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: "transform",
    owner: "player",
    startAtMs: runtime.elapsedMs,
    durationMs: 600,
    sceneEpoch: runtime.sceneEpoch,
  });
  return freeze({ accepted: true, kind: "form-enter", formInstanceId: runtime.form.formInstanceId });
}

function skillEligibility(runtime, skillId) {
  const form = runtime.form;
  if (skillId === M8_SKILLS.GOLD_FINGER) {
    return form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM && form.capabilities.goldFinger === true
      ? null : "SUPER_TRANSFORM_CAPABILITY_REQUIRED";
  }
  if (skillId === M8_SKILLS.DRAGON_STRIKE) {
    // Explicit project gate, not CMS079/OpenMS parity.
    return form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM && form.capabilities.dragonStrike === true
      ? null : "PRODUCT_FORM_GATE_REQUIRED";
  }
  return "UNKNOWN_SKILL";
}

export function requestM8Skill(runtime, skillId, { mobPool, player }) {
  const definition = SKILL_DEFINITIONS[skillId];
  const rejection = skillEligibility(runtime, skillId);
  if (!definition || rejection !== null) {
    runtime.diagnostics.push(freeze({ atMs: runtime.elapsedMs, code: rejection ?? "UNKNOWN_SKILL", skillId }));
    return freeze({ accepted: false, reason: rejection ?? "UNKNOWN_SKILL" });
  }
  const targets = selectMobTargets(mobPool, player.worldX, definition);
  const castId = `cast:${runtime.nextCastId++}`;
  const impactId = `impact:${runtime.nextImpactId++}`;
  const cast = {
    castId,
    impactId,
    skillId,
    definition,
    sourceFormInstanceId: runtime.form.formInstanceId,
    sceneEpoch: runtime.sceneEpoch,
    createdAtMs: runtime.elapsedMs,
    triggerAtMs: runtime.elapsedMs + definition.impactDelayMs,
    expiresAtMs: runtime.elapsedMs + definition.actionDurationMs,
    state: "queued",
    targets: targets.map((mob) => freeze({ runtimeId: mob.runtimeId, generation: mob.generation })),
    generatedOutcomes: targets.map((mob) => freeze({
      runtimeId: mob.runtimeId,
      generation: mob.generation,
      lines: freeze(Array.from({ length: definition.damageLines }, (_, ordinal) => {
        const result = runtime.outcomeProvider.next();
        return freeze({
          outcomeId: `${castId}:${impactId}:${mob.runtimeId}:g${mob.generation}:line${ordinal}`,
          castId,
          impactId,
          targetId: mob.runtimeId,
          targetGeneration: mob.generation,
          damageLineOrdinal: ordinal,
          kind: result.kind,
          amount: result.amount,
        });
      })),
    })),
  };
  runtime.casts.push(cast);
  runtime.playerAction = { castId, skillId, action: definition.action, startedAtMs: runtime.elapsedMs, expiresAtMs: cast.expiresAtMs };
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: definition.effectKind,
    owner: "player",
    startAtMs: runtime.elapsedMs,
    durationMs: definition.actionDurationMs,
    sceneEpoch: runtime.sceneEpoch,
  });
  return freeze({ accepted: true, castId, impactId, targetCount: targets.length });
}

export function handleM8ControlEvent(runtime, event, context) {
  if (!isM8ControlDown(event)) return freeze({ accepted: false, reason: "NOT_M8_DOWN_EDGE" });
  const skillId = M8_CONTROL_BINDINGS[event.button];
  if (skillId === M8_SKILLS.SUPER_TRANSFORM) return toggleSuperTransform(runtime);
  return requestM8Skill(runtime, skillId, context);
}

function queueFeedback(runtime, cast, target, outcome) {
  runtime.feedback.push({
    feedbackId: `feedback:${runtime.nextFeedbackId++}`,
    outcomeId: outcome.outcomeId,
    castId: cast.castId,
    impactId: cast.impactId,
    targetId: target.runtimeId,
    targetGeneration: target.generation,
    damageLineOrdinal: outcome.damageLineOrdinal,
    lineIndex: outcome.damageLineOrdinal,
    kind: outcome.kind,
    amount: outcome.amount,
    activationAtMs: runtime.elapsedMs + outcome.damageLineOrdinal * 120,
    activatedAtMs: null,
    anchor: null,
    durationMs: 1_000,
    lineSpacing: cast.definition.lineSpacing,
    sceneEpoch: runtime.sceneEpoch,
  });
}

function resolveCast(runtime, cast, mobPool, player) {
  cast.state = "resolved";
  for (const targetBatch of cast.generatedOutcomes) {
    const target = mobPool.byId.get(targetBatch.runtimeId);
    for (const outcome of targetBatch.lines) {
      const receipt = applyMobHit(mobPool, targetBatch.runtimeId, outcome, { attackerX: player.worldX });
      runtime.receipts.push(freeze({ ...receipt, outcomeId: outcome.outcomeId, atMs: runtime.elapsedMs }));
      // Feedback belongs to the already-generated batch even when an earlier
      // line made the target die and this later business application rejects.
      queueFeedback(runtime, cast, targetBatch, outcome);
      if (receipt.accepted && receipt.positive) {
        runtime.effects.push({
          effectId: `effect:${runtime.nextEffectId++}`,
          kind: "hit",
          owner: "target",
          targetId: targetBatch.runtimeId,
          targetGeneration: targetBatch.generation,
          fixedAnchor: target ? freeze({ x: target.worldX, y: target.worldY - 40 }) : null,
          startAtMs: runtime.elapsedMs,
          durationMs: 360,
          sceneEpoch: runtime.sceneEpoch,
        });
      }
    }
  }
}

export function acceptPlayerHit(runtime, outcome, { movementState, sourceX = null } = {}) {
  const state = runtime.playerHit;
  if (state.protectionRemainingMs > 0) return freeze({ accepted: false, reason: "PLAYER_PROTECTED" });
  state.protectionKind = outcome.kind === "miss" ? "non-positive" : "positive";
  state.protectionRemainingMs = 1_500;
  if (outcome.kind === "miss" || outcome.amount <= 0) {
    return freeze({ accepted: true, positive: false, protectionKind: state.protectionKind, movementState });
  }
  state.alertRemainingMs = 1_500;
  state.tintRemainingMs = 1_500;
  state.expressionRemainingMs = runtime.form === null ? 1_500 : 0; // Morph suppresses ordinary face expression.
  if (runtime.playerAction) {
    const cast = runtime.casts.find((candidate) => candidate.castId === runtime.playerAction.castId);
    if (cast?.state === "queued" && cast.definition.interruptOnPositivePlayerHit) {
      cast.state = "cancelled-by-player-hit";
      runtime.playerAction = null;
    }
  }
  const away = sourceX === null ? -1 : (movementState.worldX < sourceX ? -1 : 1);
  const nextMovement = freeze({
    ...movementState,
    velocityX: away * Math.min(270, 120 + outcome.amount),
    velocityY: movementState.medium === "land" ? Math.min(movementState.velocityY ?? 0, -80) : movementState.velocityY,
  });
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: "player-hit",
    owner: "player",
    startAtMs: runtime.elapsedMs,
    durationMs: 420,
    sceneEpoch: runtime.sceneEpoch,
  });
  return freeze({ accepted: true, positive: true, protectionKind: state.protectionKind, movementState: nextMovement });
}

export function applyMobContactToPlayer(runtime, mob, movementState) {
  const sample = runtime.outcomeProvider.next();
  const outcome = freeze({
    outcomeId: `player-contact:${runtime.sceneEpoch}:${runtime.nextPlayerInteractionId++}`,
    kind: sample.kind,
    amount: sample.amount,
  });
  const receipt = acceptPlayerHit(runtime, outcome, { movementState, sourceX: mob.worldX });
  if (receipt.accepted) {
    runtime.feedback.push({
      feedbackId: `feedback:${runtime.nextFeedbackId++}`,
      outcomeId: outcome.outcomeId,
      targetId: "player",
      targetGeneration: runtime.playerBodyInstance,
      damageLineOrdinal: 0,
      lineIndex: 0,
      kind: outcome.kind,
      amount: outcome.amount,
      activationAtMs: runtime.elapsedMs,
      activatedAtMs: null,
      anchor: null,
      durationMs: 1_000,
      lineSpacing: 30,
      sceneEpoch: runtime.sceneEpoch,
    });
  }
  return freeze({ outcome, ...receipt });
}

export function stepCombatRuntime(runtime, elapsedMs, { mobPool, player }) {
  runtime.elapsedMs += elapsedMs;
  const hit = runtime.playerHit;
  hit.protectionRemainingMs = Math.max(0, hit.protectionRemainingMs - elapsedMs);
  if (hit.protectionRemainingMs === 0) hit.protectionKind = null;
  hit.alertRemainingMs = Math.max(0, hit.alertRemainingMs - elapsedMs);
  hit.tintRemainingMs = Math.max(0, hit.tintRemainingMs - elapsedMs);
  hit.expressionRemainingMs = Math.max(0, hit.expressionRemainingMs - elapsedMs);
  if (runtime.form && runtime.elapsedMs >= runtime.form.expiresAtMs) {
    runtime.form = null;
    runtime.playerBodyInstance += 1;
  }
  for (const cast of runtime.casts) {
    if (cast.state === "queued" && runtime.elapsedMs >= cast.triggerAtMs) resolveCast(runtime, cast, mobPool, player);
  }
  runtime.casts = runtime.casts.filter((cast) => runtime.elapsedMs < cast.expiresAtMs + 1_000);
  if (runtime.playerAction && runtime.elapsedMs >= runtime.playerAction.expiresAtMs) runtime.playerAction = null;
  for (const feedback of runtime.feedback) {
    if (feedback.activatedAtMs !== null || runtime.elapsedMs < feedback.activationAtMs) continue;
    if (feedback.targetId === "player") {
      feedback.anchor = freeze({ x: player.worldX, y: player.worldY - 72 - feedback.lineIndex * feedback.lineSpacing });
    } else {
      const target = mobPool.byId.get(feedback.targetId);
      if (target && target.generation === feedback.targetGeneration) {
        feedback.anchor = freeze({ x: target.worldX, y: target.worldY - 72 - feedback.lineIndex * feedback.lineSpacing });
      }
    }
    if (feedback.anchor !== null) feedback.activatedAtMs = runtime.elapsedMs;
  }
  runtime.feedback = runtime.feedback.filter((feedback) => (
    feedback.activatedAtMs === null || runtime.elapsedMs - feedback.activatedAtMs < feedback.durationMs
  ));
  runtime.effects = runtime.effects.filter((effect) => runtime.elapsedMs - effect.startAtMs < effect.durationMs);
  return runtime;
}

function decimal(value) { return String(Math.round(value * 1000) / 1000); }

function worldNode(key, x, y, sortKey, tieKey, child, visible = true) {
  return freeze({
    key: `${key}:world`, tag: "ms-world-item",
    attrs: freeze({ "world-x": decimal(x), "world-y": decimal(y), "stack-rank": "1", visible: visible ? "true" : "false" }),
    data: freeze({ actorVisualId: key, anchor: "feet", m8Runtime: true, provenance: freeze({ sortKey, tieKey }) }),
    children: freeze([child]),
  });
}

export function projectCombatWorldNodes(runtime, { mobPool, player, playerSortKey }) {
  const nodes = [];
  for (const effect of runtime.effects) {
    let x = player.worldX;
    let y = player.worldY - 38;
    let baseSort = playerSortKey;
    if (effect.owner === "target") {
      const target = mobPool.byId.get(effect.targetId);
      const anchor = effect.fixedAnchor ?? (target ? { x: target.worldX, y: target.worldY - 40 } : null);
      if (!anchor) continue;
      x = anchor.x; y = anchor.y; baseSort = target?.placement.sortKey ?? playerSortKey;
    }
    const age = Math.max(0, runtime.elapsedMs - effect.startAtMs);
    nodes.push(worldNode(effect.effectId, x, y, baseSort + 1, `effect:${effect.effectId}`, freeze({
      key: `${effect.effectId}:visual`, tag: "ms-effect",
      attrs: freeze({ kind: effect.kind, "age-ms": String(Math.floor(age)), "duration-ms": String(effect.durationMs), facing: player.facing ?? "right" }),
      data: freeze({ visualInstanceId: effect.effectId, sceneEpoch: effect.sceneEpoch }), children: freeze([]),
    })));
  }
  for (const feedback of runtime.feedback) {
    if (feedback.activatedAtMs === null || feedback.anchor === null) continue;
    const target = feedback.targetId === "player" ? null : mobPool.byId.get(feedback.targetId);
    const baseSort = target?.placement.sortKey ?? playerSortKey;
    nodes.push(worldNode(feedback.feedbackId, feedback.anchor.x, feedback.anchor.y, baseSort + 2, `feedback:${feedback.feedbackId}`, freeze({
      key: `${feedback.feedbackId}:visual`, tag: "ms-combat-number",
      attrs: freeze({ kind: feedback.kind, "age-ms": String(Math.floor(runtime.elapsedMs - feedback.activatedAtMs)), "duration-ms": String(feedback.durationMs) }),
      data: freeze({ visualInstanceId: feedback.feedbackId, amount: feedback.amount, outcomeId: feedback.outcomeId }), children: freeze([]),
    })));
  }
  return freeze(nodes);
}

export function createMorphRenderNode(runtime, fieldState) {
  const action = runtime.playerAction?.action ?? fieldState.player.locomotion ?? "stand";
  const elapsed = runtime.playerAction ? runtime.elapsedMs - runtime.playerAction.startedAtMs : fieldState.movement?.simulationTimeMs ?? 0;
  return freeze({
    key: `player:adventure:morph:${runtime.playerBodyInstance}`,
    tag: "ms-morph",
    attrs: freeze({ action, facing: fieldState.player.facing ?? "right", "frame-index": String(Math.floor(elapsed / 100) % 4), "elapsed-ms": String(Math.floor(elapsed)), state: runtime.playerHit.tintRemainingMs > 0 ? "hit" : "active" }),
    data: freeze({
      visualInstanceId: runtime.form?.formInstanceId ?? `morph:${runtime.playerBodyInstance}`,
      morphId: runtime.form?.morphId ?? "product:super-transform",
      sourceSkillId: M8_SKILLS.SUPER_TRANSFORM,
      evidence: runtime.form?.evidence ?? "PRODUCT-DECISION",
    }),
    children: freeze([]),
  });
}

export function retireCombatScene(runtime, nextSceneEpoch) {
  runtime.sceneEpoch = nextSceneEpoch;
  runtime.playerAction = null;
  runtime.casts = [];
  runtime.feedback = [];
  runtime.effects = [];
  runtime.receipts = [];
}
