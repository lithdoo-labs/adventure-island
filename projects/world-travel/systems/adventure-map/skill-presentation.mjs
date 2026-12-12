/**
 * M8.1 skill presentation state. The subsystem owns time and admission.
 * Components only display the nodes this module publishes.
 */
import { nextClipBoundaryMs, seekClipPresentation } from "../../../../msc/components/ms-avatar/src/presentation-timing.mjs";
import { presentationTimingAttrs } from "../../../../msc/components/ms-avatar/src/presentation-attrs.mjs";

import { buildPlayerContactPlan } from "./contact-plan.mjs";
import { loadDamageGlyphPlan } from "./damage-glyph-plan.mjs";

export const SKILL_BY_BUTTON = Object.freeze({
  west: "5121003",
  east: "5121004",
  north: "5121005",
});

// PRODUCT-DECISION: presentation-only timing until weapon stats/combat are wired.
// Speed 6 preserves source delays. Reuse = scaled body + the v62 extra addend;
// this deliberately does not claim the native action-record deadline formula.
// See design/architecture/M8.1-SNATCH-DEMOLITION-ALIGNMENT.md.
export const ATTACK_PRESENTATIONS = Object.freeze({
  "5121004": Object.freeze({ action: "demolition", extraReuseMs: 900 }),
  "5121005": Object.freeze({ action: "snatch", extraReuseMs: 500 }),
});
export const PRESENTATION_ATTACK_SPEED = 6;

export const MORPH_ACTIONS = Object.freeze([
  "stand", "walk", "jump", "prone", "fly", "sit", "ladder", "rope", "snatch", "demolition",
]);

export const AVATAR_BODY_KEY = "player:adventure:avatar";
export const MORPH_BODY_KEY = "player:adventure:morph";

// GMS062 CAvatar::SetMorph (00444e82): rebuild the new body, then fade its
// layers from zero to their normal opacity over 500ms. This is not an action.
export const MORPH_BODY_FADE_MS = 500;
export const TRANSFORM_EFFECT_NAMES = Object.freeze(["Transform", "TransformOnLadder"]);

const MORPH_STAT_MIN = 80;
const MORPH_STAT_BASE = 100;
const MORPH_JUMP_CAP = 123;

/** OpenMS movementScale: missing form speed uses 100, then the skill bonus, then the cap. */
export function movementCoefficient(bonus, cap) {
  return Math.min(cap, Math.max(MORPH_STAT_MIN, MORPH_STAT_BASE + bonus)) * 0.01;
}

export function scaledMovementConfig(config, state) {
  if (!config || state?.activeBody?.kind !== "morph" || !(state.morphRemainingMs > 0)) return config;
  return {
    ...config,
    // PRODUCT-DECISION: keep base walking speed during and after transformation.
    // Imported speed metadata is retained without applying it to movement.
    jumpSpeed: config.jumpSpeed * movementCoefficient(state.morphJumpBonus, MORPH_JUMP_CAP),
  };
}

const SOURCE_FACING = "left";

function clipDuration(clip) {
  return (clip?.frames ?? []).reduce((total, frame) => total + (frame.durationMs > 0 ? frame.durationMs : 0), 0);
}

/** OpenMS per-frame speed mapping; immutable source clips remain untouched. */
export function attackClipAtSpeed(clip, speed) {
  if (!Number.isInteger(speed) || speed < 2 || speed > 10) throw new TypeError("attack speed must be 2..10");
  return Object.freeze({ ...clip, frames: Object.freeze(clip.frames.map((frame) => Object.freeze({
    ...frame, durationMs: Math.max(1, Math.trunc(frame.durationMs * (speed + 10) / 16)),
  }))) });
}

/**
 * One action name for publish and for the elapsed reset.
 * A skill body wins. Morph uses stand/walk. Avatar keeps stand1/walk1.
 */
export function displayedBodyAction({ kind, locomotion, ropeLadder, avatarAction, skillAction }) {
  if (skillAction) return skillAction;
  if (kind === "morph") return locomotionActionName(locomotion, ropeLadder);
  return avatarAction;
}

export function locomotionActionName(locomotion, ropeLadder = false) {
  if (locomotion === "climb") return ropeLadder ? "ladder" : "rope";
  if (locomotion === "jump" || locomotion === "fall") return "jump";
  if (locomotion === "swim") return "fly";
  if (locomotion === "sit") return "sit";
  if (locomotion === "prone") return "prone";
  if (locomotion === "walk") return "walk";
  return "stand";
}

export function createPresentationState(sceneEpoch = 0) {
  return {
    sceneEpoch,
    bodySerial: 1,
    effectSerial: 0,
    castSerial: 0,
    activeBody: { kind: "avatar", morphId: null, key: AVATAR_BODY_KEY },
    bodyOpacity: 255,
    bodyFade: null,
    transformEffect: null,
    locomotionElapsedMs: 0,
    morphRemainingMs: 0,
    morphSpeedBonus: 0,
    morphJumpBonus: 0,
    elapsedMs: 0,
    activeCast: null,
    effects: [],
    reuseDeadlineBySkill: {},
    revision: 0,
  };
}

export function morphStatsFromLevelRows(rows) {
  const first = (rows ?? []).find((row) => Number(row.level) === 1) ?? rows?.[0];
  const properties = first?.properties ?? {};
  const time = Number(properties.time);
  const speed = Number(properties.speed);
  const jump = Number(properties.jump);
  if (!Number.isFinite(time) || time <= 0 || !Number.isFinite(speed) || !Number.isFinite(jump)) {
    throw new TypeError("5121003 level 1 must include time, speed, and jump");
  }
  return Object.freeze({ timeMs: time * 1000, speed, jump });
}

/**
 * A Render node key is consumed for the whole domain once it leaves the tree.
 * The field plan's avatar key stays only while that node is still on screen.
 * Every later body, including the form that follows a cancelled morph, gets a new key.
 */
export function allocateBodyKey(state, kind) {
  if (state === null || typeof state !== "object") throw new TypeError("presentation state is required");
  const prefix = kind === "morph" ? MORPH_BODY_KEY : AVATAR_BODY_KEY;
  state.bodySerial = (state.bodySerial ?? 0) + 1;
  const epoch = Number.isSafeInteger(state.sceneEpoch) ? state.sceneEpoch : 0;
  return `${prefix}:e${epoch}:b${state.bodySerial}`;
}

export function displayedBodyOpacity(state) {
  const fade = state.bodyFade;
  return fade ? Math.round(fade.targetOpacity * fade.elapsedMs / fade.durationMs) : state.bodyOpacity;
}

/** Reapplying the same form leaves its body, action and fade intact. */
export function setPresentationBody(state, kind, morphId = null, { plan, locomotion, facing = "left" } = {}) {
  if (state.activeBody.kind === kind && state.activeBody.morphId === morphId) return false;
  state.activeBody = { kind, morphId, key: allocateBodyKey(state, kind) };
  state.activeCast = null;
  state.effects = [];
  state.locomotionElapsedMs = 0;
  state.bodyFade = { ready: false, elapsedMs: 0, durationMs: MORPH_BODY_FADE_MS, targetOpacity: state.bodyOpacity };
  // The web climb anchor uses the ladder-origin sequence; selection is frozen
  // at creation, as is facing. Subsequent motion only updates its world origin.
  const name = locomotion === "climb" ? "TransformOnLadder" : "Transform";
  const effect = plan?.transformEffects?.[name];
  state.transformEffect = effect ? {
    ...effect, name, facing, ready: false, elapsedMs: 0,
    key: `player:adventure:transform:e${state.sceneEpoch}:fx${++state.effectSerial}`,
    orderSerial: state.effectSerial,
  } : null;
  state.revision += 1;
  return true;
}

/** Ignore late or duplicate paint acknowledgements from replaced bodies/maps. */
export function markPresentationBodyReady(state, binding) {
  if (!state.bodyFade || state.bodyFade.ready || binding?.bodyKey !== state.activeBody.key
    || binding.sceneEpoch !== state.sceneEpoch) return false;
  state.bodyFade.ready = true;
  return true;
}

export function markTransformEffectReady(state, binding, failed = false) {
  const effect = state.transformEffect;
  if (!effect || binding?.effectKey !== effect.key || binding.sceneEpoch !== state.sceneEpoch) return false;
  if (failed) state.transformEffect = null; // A failed cosmetic must not hide the new body forever.
  else effect.ready = true;
  return true;
}

export function endMorph(state, context) {
  if (state.activeBody.kind !== "morph") return false;
  state.morphRemainingMs = 0;
  state.morphSpeedBonus = 0;
  state.morphJumpBonus = 0;
  setPresentationBody(state, "avatar", null, context);
  return true;
}

/** Subtract one physics tick. At zero the form ends and any skill sequence ends with it. */
export function tickMorph(state, deltaMs, context) {
  if (state.activeBody.kind !== "morph") return false;
  const delta = Math.max(0, Math.floor(deltaMs));
  state.morphRemainingMs = Math.max(0, state.morphRemainingMs - delta);
  return state.morphRemainingMs === 0 && endMorph(state, context);
}

function reject(code) {
  return Object.freeze({ accepted: false, code });
}

/**
 * First-press admission. A rejection drops only the request.
 * @param {object} state
 * @param {{ button: string, repeat?: boolean, locomotion: string, plan: object|null }} request
 */
export function admitSkill(state, request) {
  if (request.repeat === true) return reject("repeat");
  const skillId = SKILL_BY_BUTTON[request.button];
  if (!skillId) return reject("unbound");
  if (!request.plan) return reject("missing-plan");
  const climbing = request.locomotion === "climb";
  if (state.activeCast) return reject("busy");
  if (skillId === "5121003") {
    if (climbing) return reject("climb");
    return Object.freeze({ accepted: true, skillId });
  }
  if (state.activeBody.kind !== "morph" || state.activeBody.morphId !== "1001") return reject("requires-super-transform");
  if (climbing) return reject("climb");
  // PRODUCT-DECISION: conservative ground-only presentation admission.
  if (!["stand", "walk", "prone"].includes(request.locomotion)) return reject("ground-only");
  if (skillId === "5121005" && (request.fieldLimit & 2)) return reject("field-limit");
  const spec = ATTACK_PRESENTATIONS[skillId];
  const clip = request.plan.morph?.actions?.[spec.action];
  if (request.plan.morph?.id !== "1001" || !(clipDuration(clip) > 0)
    || !(request.plan.effects?.[skillId]?.durationMs > 0)) return reject("missing-plan");
  if ((state.reuseDeadlineBySkill[skillId] ?? 0) > state.elapsedMs) return reject("reuse");
  return Object.freeze({ accepted: true, skillId, facing: request.facing === "right" ? "right" : "left",
    attackSpeed: PRESENTATION_ATTACK_SPEED });
}

export function applyAdmission(state, admission, plan, context = {}) {
  if (!admission.accepted) return state;
  if (admission.skillId !== "5121003") {
    const spec = ATTACK_PRESENTATIONS[admission.skillId];
    if (!spec) throw new TypeError("unknown admitted attack");
    const clip = attackClipAtSpeed(plan.morph.actions[spec.action], admission.attackSpeed);
    const durationMs = clipDuration(clip);
    state.activeCast = {
      serial: ++state.castSerial, skillId: admission.skillId, sceneEpoch: state.sceneEpoch,
      facing: admission.facing, attackSpeed: admission.attackSpeed,
      startedAtMs: state.elapsedMs, elapsedMs: 0,
      body: { action: spec.action, clip, durationMs },
    };
    state.reuseDeadlineBySkill[admission.skillId] = state.elapsedMs + durationMs + spec.extraReuseMs;
    state.effects.push({ ...plan.effects[admission.skillId], skillId: admission.skillId,
      elapsedMs: 0, facing: admission.facing,
      key: `player:adventure:skill:e${state.sceneEpoch}:fx${++state.effectSerial}`, orderSerial: state.effectSerial });
    state.revision += 1;
    return state;
  }
  if (state.activeBody.kind === "morph") {
    endMorph(state,{ ...context, plan });
    return state;
  }
  const stats = plan?.morph?.stats ?? { timeMs: 120000, speed: 40, jump: 20 };
  state.morphSpeedBonus = stats.speed;
  state.morphJumpBonus = stats.jump;
  state.morphRemainingMs = stats.timeMs;
  setPresentationBody(state, "morph", "1001", { ...context, plan });
  return state;
}

/**
 * Advance one sample. Wall-clock delta does not move a climbing body.
 * A climb step is the movement step that actually changed world Y.
 */
export function advancePresentation(state, { deltaMs = 0, climbStepMs = 0, climbing = false } = {}) {
  const delta = Math.max(0, Math.floor(deltaMs));
  const climbStep = Math.max(0, Math.floor(climbStepMs));
  state.elapsedMs += delta;
  const effectReady = !state.transformEffect || state.transformEffect.ready;
  const bodyReady = !state.bodyFade || state.bodyFade.ready;
  if (state.transformEffect?.ready && bodyReady) {
    state.transformEffect.elapsedMs += delta;
    if (state.transformEffect.elapsedMs >= state.transformEffect.durationMs) state.transformEffect = null;
  }
  if (state.bodyFade?.ready && effectReady) {
    state.bodyFade.elapsedMs = Math.min(state.bodyFade.durationMs, state.bodyFade.elapsedMs + delta);
    if (state.bodyFade.elapsedMs === state.bodyFade.durationMs) state.bodyFade = null;
  }
  for (const effect of state.effects) effect.elapsedMs += delta;
  state.effects = state.effects.filter((effect) => effect.elapsedMs < effect.durationMs);
  if (state.activeCast) {
    const cast = state.activeCast;
    const consumedByBody = Math.min(delta, Math.max(0, cast.body.durationMs - cast.elapsedMs));
    cast.elapsedMs += delta;
    if (cast.elapsedMs >= cast.body.durationMs) {
      state.activeCast = null;
      state.locomotionElapsedMs = 0;
      const remainder = delta - consumedByBody;
      if (!climbing && remainder > 0) state.locomotionElapsedMs += remainder;
    }
  } else if (climbing) {
    state.locomotionElapsedMs += climbStep;
  } else {
    state.locomotionElapsedMs += delta;
  }
  return state;
}

export function nextPresentationDelay(state, locomotionClip) {
  const delays = [];
  if (state.activeCast) {
    const remain = state.activeCast.body.durationMs - state.activeCast.elapsedMs;
    if (remain > 0) delays.push(remain);
    const frame = nextClipBoundaryMs(state.activeCast.body.clip, state.activeCast.elapsedMs);
    if (frame !== null) delays.push(frame);
  } else if (locomotionClip) {
    const frame = nextClipBoundaryMs(locomotionClip, state.locomotionElapsedMs);
    if (frame !== null) delays.push(frame);
  }
  for (const effect of state.effects) {
    const remain = effect.durationMs - effect.elapsedMs;
    if (remain > 0) delays.push(remain);
    const frame = nextClipBoundaryMs(effect.clip, effect.elapsedMs);
    if (frame !== null) delays.push(frame);
  }
  if (delays.length === 0) return null;
  return Math.max(1, Math.min(...delays));
}

export function presentationPhase(state, { locomotion, ropeLadder = false, avatarClip, avatarAction, plan }) {
  const skillBody = state.activeCast?.body ?? null;
  const action = skillBody
    ? skillBody.action
    : (state.activeBody.kind === "morph"
      ? locomotionActionName(locomotion, ropeLadder)
      : (avatarAction ?? "stand1"));
  const elapsed = skillBody ? state.activeCast.elapsedMs : state.locomotionElapsedMs;
  const clip = skillBody
    ? skillBody.clip
    : (state.activeBody.kind === "morph" ? plan?.morph?.actions?.[action] : avatarClip);
  const timing = clip ? presentationTimingAttrs(clip, elapsed) : { "frame-index": "0", "elapsed-ms": String(elapsed) };
  const sought = clip ? seekClipPresentation(clip, elapsed) : { frameIndex: 0 };
  const effects = state.effects.map((effect) => ({
    ...effect, timing: presentationTimingAttrs(effect.clip, effect.elapsedMs),
  }));
  if (state.transformEffect) effects.push({
    ...state.transformEffect,
    visible: state.transformEffect.ready && (!state.bodyFade || state.bodyFade.ready),
    presentation: { sceneEpoch: state.sceneEpoch, effectKey: state.transformEffect.key },
    timing: presentationTimingAttrs(state.transformEffect.clip, state.transformEffect.elapsedMs),
  });
  return Object.freeze({
    bodyKey: state.activeBody.key,
    bodyKind: state.activeBody.kind,
    facing: state.activeCast?.facing ?? null,
    opacity: String(displayedBodyOpacity(state)),
    action,
    elapsedMs: elapsed,
    frameIndex: sought.frameIndex,
    timing,
    effects: Object.freeze(effects),
  });
}

export function morphRenderNode({ key, action, facing, timing, actions, sceneEpoch, opacity = "255" }) {
  return Object.freeze({
    key,
    tag: "ms-morph",
    attrs: Object.freeze({
      action,
      facing,
      opacity,
      "frame-index": timing["frame-index"],
      "elapsed-ms": timing["elapsed-ms"],
    }),
    data: Object.freeze({
      presentation: Object.freeze({ sceneEpoch, bodyKey: key }),
      actions,
    }),
    children: Object.freeze([]),
  });
}

export function effectRenderNode({ key, worldX, worldY, rank, facing, timing, clip, visible = true, presentation }) {
  return Object.freeze({
    key,
    tag: "ms-effect",
    attrs: Object.freeze({
      "world-x": String(worldX),
      "world-y": String(worldY),
      "stack-rank": String(rank),
      visible: String(visible),
      facing,
      "frame-index": timing["frame-index"],
      "elapsed-ms": timing["elapsed-ms"],
    }),
    data: Object.freeze({ clip, ...(presentation ? { presentation } : {}) }),
    children: Object.freeze([]),
  });
}

export function rekeyAvatarNode(node, key) {
  const { presentation: _ignored, ...rest } = node.data ?? {};
  return Object.freeze({
    ...node,
    key,
    children: Object.freeze((node.children ?? []).map((child) => Object.freeze({
      ...child,
      key: `${key}:action:${child.attrs?.name ?? "action"}`,
    }))),
    data: Object.freeze(rest),
  });
}

function presentationBinding(data, key, sceneEpoch) {
  if (!data || typeof data !== "object" || data.presentation == null) return null;
  return { ...data.presentation, bodyKey: key, sceneEpoch };
}

/**
 * The next map still carries the field plan's avatar key. That key is consumed
 * once a morph removes it, and inserting it again rejects the replace.
 * Keep it only while it is the body still on screen. Otherwise publish a new one.
 */
export function crossMapBodyRoot(root, liveBodyKey, nextSceneEpoch) {
  if (!root || !Array.isArray(root.children)) return root;
  const index = root.children.findIndex((child) => child?.key === "player:adventure");
  if (index < 0) return root;
  const world = root.children[index];
  const body = world.children?.[0] ?? null;
  if (!body || body.key === liveBodyKey) return root;
  const key = `${AVATAR_BODY_KEY}:e${nextSceneEpoch}:b1`;
  const nextBody = rekeyAvatarNode(body, key);
  const bodyBinding = presentationBinding(body.data, key, nextSceneEpoch);
  const worldBinding = presentationBinding(world.data, key, nextSceneEpoch);
  const children = root.children.slice();
  children[index] = {
    ...world,
    data: worldBinding ? { ...world.data, presentation: worldBinding } : world.data,
    children: [{
      ...nextBody,
      data: bodyBinding ? { ...nextBody.data, presentation: bodyBinding } : nextBody.data,
    }],
  };
  return { ...root, children };
}

export function frameFromRow(row, contentVersion, namespace = "resource.Skill") {
  const origin = row.properties?.origin ?? [0, 0];
  return Object.freeze({
    durationMs: Number(row.properties?.delay ?? 0),
    width: row.width,
    height: row.height,
    origin: Object.freeze([origin[0], origin[1]]),
    resource: Object.freeze({
      namespace,
      key: row.resource,
      contentVersion,
    }),
  });
}

export function buildSkillPresentationPlan({ morphFrames, effectFrames, contentVersionFor, morphStats = null, transformFrames = null }) {
  const actions = {};
  for (const name of MORPH_ACTIONS) {
    const rows = morphFrames
      .filter((row) => row.action === name)
      .sort((left, right) => Number(left.frame) - Number(right.frame));
    if (rows.length === 0) throw new TypeError(`morph action ${name} is missing`);
    const mode = name === "jump" || name === "snatch" || name === "demolition" ? "hold" : "loop";
    actions[name] = Object.freeze({
      sourceFacing: SOURCE_FACING,
      playback: Object.freeze({ mode }),
      frames: Object.freeze(rows.map((row) => frameFromRow(row, contentVersionFor(row.resource)))),
    });
  }
  const effects = {};
  for (const skillId of Object.keys(ATTACK_PRESENTATIONS)) {
    const rows = (effectFrames[skillId] ?? [])
      .filter((row) => row.path === "effect")
      .sort((left, right) => Number(left.frame) - Number(right.frame));
    if (rows.length === 0) throw new TypeError(`effect ${skillId} is missing`);
    const frames = Object.freeze(rows.map((row) => frameFromRow(row, contentVersionFor(row.resource))));
    const relation = "after"; // PRODUCT-DECISION: neither Use node has source z.
    effects[skillId] = Object.freeze({
      relation,
      durationMs: clipDuration({ frames }),
      clip: Object.freeze({
        sourceFacing: SOURCE_FACING,
        playback: Object.freeze({ mode: "hold" }),
        frames,
      }),
    });
  }
  const stats = morphStats ?? Object.freeze({ timeMs: 120000, speed: 40, jump: 20 });
  const transformEffects = {};
  if (transformFrames) for (const name of TRANSFORM_EFFECT_NAMES) {
    const rows = [...(transformFrames[name] ?? [])].sort((a, b) => Number(a.frame) - Number(b.frame));
    if (rows.length !== 7 || rows.some((row, index) => row.frame !== String(index))) {
      throw new TypeError(`transform effect ${name} must contain frames 0..6`);
    }
    const frames = Object.freeze(rows.map((row) => frameFromRow(row, contentVersionFor(row.resource, "resource.Effect"), "resource.Effect")));
    transformEffects[name] = Object.freeze({
      relation: "after", durationMs: clipDuration({ frames }),
      clip: Object.freeze({ sourceFacing: SOURCE_FACING, playback: Object.freeze({ mode: "hold" }), frames }),
    });
  }
  return Object.freeze({
    morph: Object.freeze({ id: "1001", stats, actions: Object.freeze(actions) }),
    contact: buildPlayerContactPlan(morphFrames, actions),
    effects: Object.freeze(effects),
    transformEffects: Object.freeze(transformEffects),
    avatarActions: Object.freeze({}),
  });
}

/** Publish once for this player's lifetime, before any Morph/effect exists. */
export function skillResourcesRenderNode(plan) {
  const resources = new Map();
  // Current locomotion first, then attack bodies/Use effects and the remaining poses.
  const actions = plan.morph.actions;
  const clips = [actions.stand, actions.walk, actions.jump,
    ...Object.values(plan.transformEffects).map((effect) => effect.clip),
    actions.snatch, actions.demolition,
    ...Object.values(plan.effects).map((effect) => effect.clip), ...Object.values(actions)];
  for (const clip of clips) for (const { resource, width, height } of clip?.frames ?? []) {
    const key = `${resource.namespace}\0${resource.key}\0${resource.contentVersion}`;
    if (!resources.has(key)) resources.set(key, { resource, width, height });
  }
  for (const { resource, width, height } of plan.damageGlyphs ?? []) {
    const key = `${resource.namespace}\0${resource.key}\0${resource.contentVersion}`;
    if (!resources.has(key)) resources.set(key, { resource, width, height });
  }
  return { key: "player:adventure:skill-resources", tag: "ms-skill-resources", attrs: {},
    data: { resources: [...resources.values()] }, children: [] };
}

export async function loadSkillPresentationPlan(content, signal, { includeDamageGlyphs = false } = {}) {
  const database = "adventure";
  const morph = await content.group(database, "group.skill.MorphFrame", "morph.1001", { signal });
  const level = await content.group(database, "group.skill.Level", "skill.5121003", { signal });
  const morphStats = morphStatsFromLevelRows(level.rows);
  const snatch = await content.group(database, "group.skill.VisualFrame", "skill.5121005", { signal });
  const gold = await content.group(database, "group.skill.VisualFrame", "skill.5121004", { signal });
  const transformFrames = {};
  for (const name of TRANSFORM_EFFECT_NAMES) {
    transformFrames[name] = (await content.group(database, "group.effect.Frame", `basic.${name}`, { signal })).rows;
  }
  const versions = new Map();
  const contentVersionFor = async (key, namespace = "resource.Skill") => {
    const identity = `${namespace}/${key}`;
    if (!versions.has(identity)) {
      const resource = await content.resource(database, namespace, key, { signal });
      if (typeof resource?.contentVersion !== "string") {
        throw new TypeError(`${namespace}/${key} did not return contentVersion`);
      }
      versions.set(identity, resource.contentVersion);
    }
    return versions.get(identity);
  };
  const keys = new Set();
  for (const row of morph.rows) if (MORPH_ACTIONS.includes(row.action)) keys.add(row.resource);
  for (const row of [...snatch.rows, ...gold.rows]) if (row.path === "effect") keys.add(row.resource);
  for (const key of keys) await contentVersionFor(key);
  for (const rows of Object.values(transformFrames)) {
    for (const row of rows) await contentVersionFor(row.resource, "resource.Effect");
  }
  const plan = buildSkillPresentationPlan({
    morphFrames: morph.rows,
    effectFrames: { 5121005: snatch.rows, 5121004: gold.rows },
    contentVersionFor: (key, namespace = "resource.Skill") => versions.get(`${namespace}/${key}`),
    morphStats,
    transformFrames,
  });
  return includeDamageGlyphs ? Object.freeze({ ...plan, damageGlyphs: await loadDamageGlyphPlan(content, signal) }) : plan;
}
