/** Field-owned M8 Form, skill, hit, receipt and feedback state machine. */
import { acquireMobTargets } from "./combat-targeting.mjs";
import { applyMobHit, mobPoseForGeneration, stepMobPool } from "./mob-runtime.mjs";

const freeze = Object.freeze;

export const M8_SKILLS = freeze({
  SUPER_TRANSFORM: "5121003",
  GOLD_FINGER: "5121004",
  DRAGON_STRIKE: "5121001",
});

export const M8_CONTROL_BINDINGS = freeze({
  west: M8_SKILLS.SUPER_TRANSFORM,
  east: M8_SKILLS.GOLD_FINGER,
  north: M8_SKILLS.DRAGON_STRIKE,
});

export const M8_SKILL_DEFINITIONS = freeze({
  [M8_SKILLS.GOLD_FINGER]: freeze({
    name: "金手指",
    action: "attack1",
    impactDelayMs: 180,
    actionDurationMs: 540,
    damageLines: 4,
    targetPolicyId: "gold-finger-product-v1",
    lineSpacing: 15,
    effectKind: "gold-finger",
    interruptOnPositivePlayerHit: false,
    evidence: "PRODUCT-DECISION timing/geometry; GMS062-INSTRUCTION-CHECKED eligibility; OPENMS-CODE per-line",
  }),
  [M8_SKILLS.DRAGON_STRIKE]: freeze({
    name: "潜龙出渊",
    action: "attack2",
    impactDelayMs: 300,
    actionDurationMs: 760,
    damageLines: 3,
    targetPolicyId: "dragon-strike-product-v1",
    lineSpacing: 30,
    effectKind: "dragon-strike",
    interruptOnPositivePlayerHit: true,
    evidence: "PRODUCT-DECISION form gate/timing/geometry/interruption; OPENMS-CODE per-line",
  }),
});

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
    config: freeze({
      kind: "m8-test-outcomes",
      seed: seed >>> 0,
      missPermille,
      sampling: "per-damage-line-product-decision",
      scriptedLength: scripted.length,
    }),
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
    snapshot() { return freeze({ state, cursor, config: this.config }); },
  };
}

export function createCombatRuntime({ sceneEpoch = 0, outcomeProvider = createTestOutcomeProvider() } = {}) {
  return {
    elapsedMs: 0,
    simulationTimeMs: 0,
    sceneEpoch,
    outcomeProvider,
    nextRequestId: 1,
    nextFormId: 1,
    nextCastId: 1,
    nextImpactId: 1,
    nextActionId: 1,
    nextFeedbackId: 1,
    nextEffectId: 1,
    nextPlayerInteractionId: 1,
    playerBodyInstance: 1,
    form: null,
    playerAction: null,
    playerHit: {
      protectionKind: null,
      protectionUntilMs: 0,
      protectionRemainingMs: 0,
      alertUntilMs: 0,
      alertRemainingMs: 0,
      tintUntilMs: 0,
      tintRemainingMs: 0,
      expressionUntilMs: 0,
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
  return freeze({
    ready: true,
    morphId: "product:super-transform",
    sourceSkillId: M8_SKILLS.SUPER_TRANSFORM,
    capabilities: freeze({ goldFinger: true, dragonStrike: true }),
    actionMap: freeze({ stand: "stand", walk: "walk", jump: "jump", attack1: "attack1", attack2: "attack2" }),
    evidence: "PRODUCT-DECISION procedural body; CMS079 source frame closure absent",
  });
}

function playerAvailable(player) {
  return player !== null && player !== undefined && player.life !== "removed" && player.available !== false;
}

function activeAction(runtime) {
  return runtime.playerAction && runtime.playerAction.expiresAtMs > runtime.simulationTimeMs
    ? runtime.playerAction
    : null;
}

function reject(runtime, code, fields = {}) {
  const diagnostic = freeze({ atMs: runtime.simulationTimeMs, code, ...fields });
  runtime.diagnostics.push(diagnostic);
  return freeze({ accepted: false, reason: code });
}

function newRequest(runtime, skillId, inputEdgeId = null) {
  return freeze({
    requestId: `request:${runtime.nextRequestId++}`,
    inputEdgeId,
    skillId,
    sceneEpoch: runtime.sceneEpoch,
    requestedAtMs: runtime.simulationTimeMs,
  });
}

export function toggleSuperTransform(runtime, { player = { available: true }, inputEdgeId = null } = {}) {
  const request = newRequest(runtime, M8_SKILLS.SUPER_TRANSFORM, inputEdgeId);
  if (!playerAvailable(player)) return reject(runtime, "PLAYER_UNAVAILABLE", { requestId: request.requestId });
  if (runtime.form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM) {
    const previousFormInstanceId = runtime.form.formInstanceId;
    runtime.form = null;
    runtime.playerBodyInstance += 1;
    return freeze({ accepted: true, kind: "form-exit", requestId: request.requestId, previousFormInstanceId });
  }
  const prepared = morphReady();
  if (!prepared.ready) return reject(runtime, "MORPH_NOT_READY", { requestId: request.requestId });
  runtime.form = {
    formInstanceId: `form:${runtime.nextFormId++}`,
    sourceSkillId: M8_SKILLS.SUPER_TRANSFORM,
    morphId: prepared.morphId,
    capabilities: prepared.capabilities,
    actionMap: prepared.actionMap,
    startedAtMs: runtime.simulationTimeMs,
    expiresAtMs: runtime.simulationTimeMs + 120_000,
    evidence: prepared.evidence,
  };
  runtime.playerBodyInstance += 1;
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: "transform",
    owner: "player",
    startAtMs: runtime.simulationTimeMs,
    expiresAtMs: runtime.simulationTimeMs + 600,
    durationMs: 600,
    sceneEpoch: runtime.sceneEpoch,
  });
  return freeze({ accepted: true, kind: "form-enter", requestId: request.requestId, formInstanceId: runtime.form.formInstanceId });
}

function startCast(runtime, cast) {
  cast.state = "queued";
  cast.startedAtMs = runtime.simulationTimeMs;
  cast.triggerAtMs = runtime.simulationTimeMs + cast.definition.impactDelayMs;
  cast.expiresAtMs = runtime.simulationTimeMs + cast.definition.actionDurationMs;
  runtime.playerAction = {
    actionInstanceId: cast.actionInstanceId,
    castId: cast.castId,
    skillId: cast.skillId,
    action: cast.definition.action,
    startedAtMs: cast.startedAtMs,
    expiresAtMs: cast.expiresAtMs,
  };
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: cast.definition.effectKind,
    owner: "player",
    startAtMs: cast.startedAtMs,
    expiresAtMs: cast.expiresAtMs,
    durationMs: cast.definition.actionDurationMs,
    sceneEpoch: runtime.sceneEpoch,
  });
}

function skillEligibility(runtime, skillId) {
  const form = runtime.form;
  if (skillId === M8_SKILLS.GOLD_FINGER) {
    return form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM && form.capabilities.goldFinger === true
      ? null : "SUPER_TRANSFORM_CAPABILITY_REQUIRED";
  }
  if (skillId === M8_SKILLS.DRAGON_STRIKE) {
    return form?.sourceSkillId === M8_SKILLS.SUPER_TRANSFORM && form.capabilities.dragonStrike === true
      ? null : "PRODUCT_FORM_GATE_REQUIRED";
  }
  return "UNKNOWN_SKILL";
}

export function requestM8Skill(runtime, skillId, { player, inputEdgeId = null } = {}) {
  const request = newRequest(runtime, skillId, inputEdgeId);
  const definition = M8_SKILL_DEFINITIONS[skillId];
  if (!definition) return reject(runtime, "UNKNOWN_SKILL", { requestId: request.requestId, skillId });
  if (!playerAvailable(player)) return reject(runtime, "PLAYER_UNAVAILABLE", { requestId: request.requestId, skillId });
  const eligibility = skillEligibility(runtime, skillId);
  if (eligibility !== null) return reject(runtime, eligibility, { requestId: request.requestId, skillId });
  if (!runtime.form?.actionMap?.[definition.action]) {
    return reject(runtime, "FORM_ACTION_NOT_PREPARED", { requestId: request.requestId, skillId, action: definition.action });
  }
  const occupied = activeAction(runtime);
  if (occupied && runtime.casts.some((candidate) => candidate.state === "admitted")) {
    return reject(runtime, "ACTION_QUEUE_FULL", { requestId: request.requestId, skillId });
  }

  const castId = `cast:${runtime.nextCastId++}`;
  const impactId = `impact:${runtime.nextImpactId++}`;
  const actionInstanceId = `action:${runtime.nextActionId++}`;
  const cast = {
    castId,
    impactId,
    requestId: request.requestId,
    skillId,
    definition,
    sourceFormInstanceId: runtime.form.formInstanceId,
    sceneEpoch: runtime.sceneEpoch,
    createdAtMs: runtime.simulationTimeMs,
    actionInstanceId,
    admittedStartAtMs: occupied?.expiresAtMs ?? runtime.simulationTimeMs,
    startedAtMs: null,
    triggerAtMs: null,
    expiresAtMs: null,
    state: occupied ? "admitted" : "queued",
    cancellationReason: null,
    selectedTargets: freeze([]),
    generatedOutcomes: freeze([]),
  };
  runtime.casts.push(cast);
  if (!occupied) startCast(runtime, cast);
  return freeze({
    accepted: true,
    queuedBehindAction: Boolean(occupied),
    requestId: request.requestId,
    castId,
    impactId,
    actionInstanceId,
  });
}

export function handleM8ControlEvent(runtime, event, context) {
  if (!isM8ControlDown(event)) return freeze({ accepted: false, reason: "NOT_M8_DOWN_EDGE" });
  const skillId = M8_CONTROL_BINDINGS[event.button];
  const inputEdgeId = event.eventId ?? `${event.button}:${runtime.simulationTimeMs}`;
  if (skillId === M8_SKILLS.SUPER_TRANSFORM) return toggleSuperTransform(runtime, { player: context.player, inputEdgeId });
  return requestM8Skill(runtime, skillId, { player: context.player, inputEdgeId });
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
    activationAtMs: cast.triggerAtMs + outcome.damageLineOrdinal * 120,
    activatedAtMs: null,
    expiresAtMs: null,
    anchor: null,
    sortKey: null,
    state: "pending",
    durationMs: 1_000,
    lineSpacing: cast.definition.lineSpacing,
    sceneEpoch: runtime.sceneEpoch,
  });
}

function resolveImpact(runtime, cast, mobPool, player) {
  if (cast.sceneEpoch !== runtime.sceneEpoch || mobPool.sceneEpoch !== runtime.sceneEpoch) {
    cast.state = "cancelled";
    cast.cancellationReason = "SCENE_RETIRED";
    return;
  }
  const targets = acquireMobTargets(mobPool, player, {
    policyId: cast.definition.targetPolicyId,
    skillId: cast.skillId,
  });
  cast.selectedTargets = freeze(targets.map((target) => freeze({ runtimeId: target.runtimeId, generation: target.generation })));

  // Generate the whole eligible target batch once before applying any line.
  cast.generatedOutcomes = freeze(targets.map((target) => freeze({
    runtimeId: target.runtimeId,
    generation: target.generation,
    lines: freeze(Array.from({ length: cast.definition.damageLines }, (_, damageLineOrdinal) => {
      const sample = runtime.outcomeProvider.next();
      return freeze({
        outcomeId: `${cast.castId}:${cast.impactId}:${target.runtimeId}:g${target.generation}:line${damageLineOrdinal}`,
        castId: cast.castId,
        impactId: cast.impactId,
        skillId: cast.skillId,
        sceneEpoch: runtime.sceneEpoch,
        targetId: target.runtimeId,
        targetGeneration: target.generation,
        damageLineOrdinal,
        kind: sample.kind,
        amount: sample.amount,
      });
    })),
  })));

  for (const targetBatch of cast.generatedOutcomes) {
    for (const outcome of targetBatch.lines) {
      const receipt = applyMobHit(mobPool, targetBatch.runtimeId, outcome, {
        attackerX: player.worldX,
        skillId: cast.skillId,
      });
      runtime.receipts.push(freeze({ ...receipt, outcomeId: outcome.outcomeId, atMs: runtime.simulationTimeMs }));
      queueFeedback(runtime, cast, targetBatch, outcome);
      if (receipt.accepted && receipt.positive) {
        const pose = mobPoseForGeneration(mobPool, targetBatch.runtimeId, targetBatch.generation);
        runtime.effects.push({
          effectId: `effect:${runtime.nextEffectId++}`,
          kind: "hit",
          owner: "target",
          targetId: targetBatch.runtimeId,
          targetGeneration: targetBatch.generation,
          fixedAnchor: pose ? freeze({ x: pose.x, y: pose.y - 40 }) : null,
          sortKey: pose?.sortKey ?? null,
          startAtMs: runtime.simulationTimeMs,
          expiresAtMs: runtime.simulationTimeMs + 360,
          durationMs: 360,
          sceneEpoch: runtime.sceneEpoch,
        });
      }
    }
  }
  cast.state = "resolved";
}

function syncHitRemaining(runtime) {
  const hit = runtime.playerHit;
  hit.protectionRemainingMs = Math.max(0, hit.protectionUntilMs - runtime.simulationTimeMs);
  hit.alertRemainingMs = Math.max(0, hit.alertUntilMs - runtime.simulationTimeMs);
  hit.tintRemainingMs = Math.max(0, hit.tintUntilMs - runtime.simulationTimeMs);
  hit.expressionRemainingMs = Math.max(0, hit.expressionUntilMs - runtime.simulationTimeMs);
  if (hit.protectionRemainingMs === 0) hit.protectionKind = null;
}

function activateFeedback(runtime, feedback, mobPool, player) {
  let pose = null;
  if (feedback.targetId === "player") {
    pose = { x: player.worldX, y: player.worldY, sortKey: null };
  } else {
    pose = mobPoseForGeneration(mobPool, feedback.targetId, feedback.targetGeneration);
  }
  if (pose === null) {
    feedback.state = "cancelled-no-anchor";
    feedback.expiresAtMs = runtime.simulationTimeMs;
    runtime.diagnostics.push(freeze({
      atMs: runtime.simulationTimeMs,
      code: "FEEDBACK_TARGET_POSE_UNAVAILABLE",
      feedbackId: feedback.feedbackId,
    }));
    return;
  }
  feedback.anchor = freeze({
    x: pose.x,
    y: pose.y - 72 - feedback.lineIndex * feedback.lineSpacing,
  });
  feedback.sortKey = pose.sortKey;
  feedback.activatedAtMs = feedback.activationAtMs;
  feedback.expiresAtMs = feedback.activationAtMs + feedback.durationMs;
  feedback.state = "active";
}

function nextDueTime(runtime, endMs) {
  let next = endMs;
  const take = (value) => {
    if (Number.isFinite(value) && value > runtime.simulationTimeMs && value < next) next = value;
  };
  for (const cast of runtime.casts) if (cast.state === "queued") take(cast.triggerAtMs);
  for (const cast of runtime.casts) if (cast.state === "admitted") take(cast.admittedStartAtMs);
  for (const feedback of runtime.feedback) take(feedback.state === "pending" ? feedback.activationAtMs : feedback.expiresAtMs);
  for (const effect of runtime.effects) take(effect.expiresAtMs);
  take(runtime.form?.expiresAtMs);
  take(runtime.playerAction?.expiresAtMs);
  const hit = runtime.playerHit;
  take(hit.protectionUntilMs);
  take(hit.alertUntilMs);
  take(hit.tintUntilMs);
  take(hit.expressionUntilMs);
  return next;
}

function processDue(runtime, { mobPool, player }) {
  // Impact and application precede activation and expiry at the same timestamp.
  for (const cast of runtime.casts) {
    if (cast.state === "queued" && cast.triggerAtMs <= runtime.simulationTimeMs) {
      resolveImpact(runtime, cast, mobPool, player);
    }
  }
  for (const feedback of runtime.feedback) {
    if (feedback.state === "pending" && feedback.activationAtMs <= runtime.simulationTimeMs) {
      activateFeedback(runtime, feedback, mobPool, player);
    }
  }

  if (runtime.form && runtime.form.expiresAtMs <= runtime.simulationTimeMs) {
    runtime.form = null;
    runtime.playerBodyInstance += 1;
  }
  if (runtime.playerAction && runtime.playerAction.expiresAtMs <= runtime.simulationTimeMs) runtime.playerAction = null;
  if (!activeAction(runtime)) {
    const admitted = runtime.casts.find((cast) => (
      cast.state === "admitted" && cast.admittedStartAtMs <= runtime.simulationTimeMs
    ));
    if (admitted) startCast(runtime, admitted);
  }
  syncHitRemaining(runtime);
  runtime.feedback = runtime.feedback.filter((feedback) => (
    feedback.state === "pending" || feedback.expiresAtMs > runtime.simulationTimeMs
  ));
  runtime.effects = runtime.effects.filter((effect) => effect.expiresAtMs > runtime.simulationTimeMs);
  runtime.casts = runtime.casts.filter((cast) => (
    cast.state === "admitted"
    || (Number.isFinite(cast.expiresAtMs) && runtime.simulationTimeMs < cast.expiresAtMs + 1_000)
  ));
}

/** Advance the unified Mob/Combat business timeline, splitting at every deadline. */
export function stepCombatRuntime(runtime, elapsedMs, { mobPool, player }) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new TypeError("Combat elapsedMs must be non-negative");
  const endMs = runtime.simulationTimeMs + elapsedMs;
  if (mobPool.elapsedMs !== runtime.simulationTimeMs) {
    throw new TypeError("Mob and Combat simulation clocks diverged");
  }
  if (elapsedMs === 0) processDue(runtime, { mobPool, player });
  while (runtime.simulationTimeMs < endMs) {
    const next = nextDueTime(runtime, endMs);
    const delta = next - runtime.simulationTimeMs;
    stepMobPool(mobPool, delta);
    runtime.simulationTimeMs = next;
    runtime.elapsedMs = next;
    syncHitRemaining(runtime);
    processDue(runtime, { mobPool, player });
  }
  return runtime;
}

export function acceptPlayerHit(runtime, outcome, { movementState, sourceX = null } = {}) {
  const state = runtime.playerHit;
  if (state.protectionUntilMs > runtime.simulationTimeMs) return freeze({ accepted: false, reason: "PLAYER_PROTECTED" });
  state.protectionKind = outcome.kind === "miss" ? "non-positive" : "positive";
  state.protectionUntilMs = runtime.simulationTimeMs + 1_500;
  if (outcome.kind === "miss" || outcome.amount <= 0) {
    syncHitRemaining(runtime);
    return freeze({ accepted: true, positive: false, protectionKind: state.protectionKind, movementState });
  }
  state.alertUntilMs = runtime.simulationTimeMs + 1_500;
  state.tintUntilMs = runtime.simulationTimeMs + 1_500;
  state.expressionUntilMs = runtime.form === null ? runtime.simulationTimeMs + 1_500 : 0;
  const action = activeAction(runtime);
  if (action) {
    const cast = runtime.casts.find((candidate) => candidate.castId === action.castId);
    if (cast?.state === "queued" && cast.definition.interruptOnPositivePlayerHit) {
      cast.state = "cancelled";
      cast.cancellationReason = "PLAYER_HIT";
      runtime.playerAction = null;
    }
  }
  const away = sourceX === null ? -1 : (movementState.worldX < sourceX ? -1 : 1);
  const nextMovement = freeze({
    ...movementState,
    velocityX: away * 270,
    velocityY: movementState.medium === "land" ? Math.min(movementState.velocityY ?? 0, -80) : movementState.velocityY,
  });
  runtime.effects.push({
    effectId: `effect:${runtime.nextEffectId++}`,
    kind: "player-hit",
    owner: "player",
    startAtMs: runtime.simulationTimeMs,
    expiresAtMs: runtime.simulationTimeMs + 420,
    durationMs: 420,
    sceneEpoch: runtime.sceneEpoch,
  });
  syncHitRemaining(runtime);
  return freeze({ accepted: true, positive: true, protectionKind: state.protectionKind, movementState: nextMovement });
}

export function applyMobContactToPlayer(runtime, mob, movementState) {
  if (runtime.playerHit.protectionUntilMs > runtime.simulationTimeMs) {
    return freeze({ accepted: false, reason: "PLAYER_PROTECTED", outcome: null });
  }
  const sample = runtime.outcomeProvider.next();
  const outcome = freeze({
    outcomeId: `player-contact:${runtime.sceneEpoch}:${runtime.nextPlayerInteractionId++}`,
    sceneEpoch: runtime.sceneEpoch,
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
      activationAtMs: runtime.simulationTimeMs,
      activatedAtMs: null,
      expiresAtMs: null,
      anchor: null,
      sortKey: null,
      state: "pending",
      durationMs: 1_000,
      lineSpacing: 30,
      sceneEpoch: runtime.sceneEpoch,
    });
  }
  return freeze({ outcome, ...receipt });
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
      if (!effect.fixedAnchor) continue;
      x = effect.fixedAnchor.x;
      y = effect.fixedAnchor.y;
      baseSort = effect.sortKey ?? playerSortKey;
    }
    const age = Math.max(0, runtime.simulationTimeMs - effect.startAtMs);
    nodes.push(worldNode(effect.effectId, x, y, baseSort + 1, `effect:${effect.effectId}`, freeze({
      key: `${effect.effectId}:visual`, tag: "ms-effect",
      attrs: freeze({ kind: effect.kind, "age-ms": String(Math.floor(age)), "duration-ms": String(effect.durationMs), facing: player.facing ?? "right" }),
      data: freeze({ visualInstanceId: effect.effectId, sceneEpoch: effect.sceneEpoch }), children: freeze([]),
    })));
  }
  for (const feedback of runtime.feedback) {
    if (feedback.state !== "active" || feedback.anchor === null) continue;
    const baseSort = feedback.sortKey ?? playerSortKey;
    nodes.push(worldNode(feedback.feedbackId, feedback.anchor.x, feedback.anchor.y, baseSort + 2, `feedback:${feedback.feedbackId}`, freeze({
      key: `${feedback.feedbackId}:visual`, tag: "ms-combat-number",
      attrs: freeze({ kind: feedback.kind, "age-ms": String(Math.floor(runtime.simulationTimeMs - feedback.activatedAtMs)), "duration-ms": String(feedback.durationMs) }),
      data: freeze({ visualInstanceId: feedback.feedbackId, amount: feedback.amount, outcomeId: feedback.outcomeId }), children: freeze([]),
    })));
  }
  return freeze(nodes);
}

export function createMorphRenderNode(runtime, fieldState) {
  const action = runtime.playerAction?.action ?? fieldState.player.locomotion ?? "stand";
  const elapsed = runtime.playerAction
    ? runtime.simulationTimeMs - runtime.playerAction.startedAtMs
    : fieldState.movement?.simulationTimeMs ?? 0;
  return freeze({
    key: `player:adventure:morph:${runtime.playerBodyInstance}`,
    tag: "ms-morph",
    attrs: freeze({
      action,
      facing: fieldState.player.facing ?? "right",
      "frame-index": String(Math.floor(elapsed / 100) % 4),
      "elapsed-ms": String(Math.floor(elapsed)),
      state: runtime.playerHit.tintRemainingMs > 0 ? "hit" : "active",
    }),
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
  for (const cast of runtime.casts) {
    if (cast.state === "queued" || cast.state === "admitted") {
      cast.state = "cancelled";
      cast.cancellationReason = "SCENE_RETIRED";
    }
  }
  runtime.casts = [];
  runtime.feedback = [];
  runtime.effects = [];
  runtime.receipts = [];
}
