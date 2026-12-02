/**
 * M8.1 skill presentation state. The subsystem owns time and admission.
 * Components only display the nodes this module publishes.
 */
import { nextClipBoundaryMs, seekClipPresentation } from "../../components/ms-avatar/src/presentation-timing.mjs";
import { presentationTimingAttrs } from "../../components/ms-avatar/src/presentation-attrs.mjs";

export const SKILL_BY_BUTTON = Object.freeze({
  west: "5121003",
});

export const MORPH_ACTIONS = Object.freeze([
  "stand", "walk", "jump", "prone", "fly", "sit", "ladder", "rope", "dragonstrike", "demolition",
]);

export const AVATAR_BODY_KEY = "player:adventure:avatar";
export const MORPH_BODY_KEY = "player:adventure:morph";

const MORPH_STAT_MIN = 80;
const MORPH_STAT_BASE = 100;
const MORPH_SPEED_CAP = 140;
const MORPH_JUMP_CAP = 123;

/** OpenMS movementScale: missing form speed uses 100, then the skill bonus, then the cap. */
export function movementCoefficient(bonus, cap) {
  return Math.min(cap, Math.max(MORPH_STAT_MIN, MORPH_STAT_BASE + bonus)) * 0.01;
}

export function scaledMovementConfig(config, state) {
  if (!config || state?.activeBody?.kind !== "morph" || !(state.morphRemainingMs > 0)) return config;
  return {
    ...config,
    walkSpeed: config.walkSpeed * movementCoefficient(state.morphSpeedBonus, MORPH_SPEED_CAP),
    jumpSpeed: config.jumpSpeed * movementCoefficient(state.morphJumpBonus, MORPH_JUMP_CAP),
  };
}

const SOURCE_FACING = "left";

function clipDuration(clip) {
  return (clip?.frames ?? []).reduce((total, frame) => total + (frame.durationMs > 0 ? frame.durationMs : 0), 0);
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

export function locomotionActionName(locomotion, _ropeLadder) {
  if (locomotion === "climb") return "rope";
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
    sequenceSerial: 0,
    activeBody: { kind: "avatar", morphId: null, key: AVATAR_BODY_KEY },
    locomotionElapsedMs: 0,
    morphRemainingMs: 0,
    morphSpeedBonus: 0,
    morphJumpBonus: 0,
    sequence: null,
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

/** Subtract one physics tick. At zero the form ends and any skill sequence ends with it. */
export function tickMorph(state, deltaMs) {
  if (state.activeBody.kind !== "morph") return false;
  const delta = Math.max(0, Math.floor(deltaMs));
  state.morphRemainingMs = Math.max(0, state.morphRemainingMs - delta);
  if (state.morphRemainingMs > 0) return false;
  state.morphSpeedBonus = 0;
  state.morphJumpBonus = 0;
  state.activeBody = { kind: "avatar", morphId: null, key: allocateBodyKey(state, "avatar") };
  state.sequence = null;
  state.locomotionElapsedMs = 0;
  state.revision += 1;
  return true;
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
  if (state.sequence) return reject("busy");
  if (skillId === "5121003") {
    if (climbing) return reject("climb");
    return Object.freeze({ accepted: true, skillId });
  }
  return reject("unbound");
}

export function applyAdmission(state, admission, plan) {
  if (!admission.accepted) return state;
  if (admission.skillId !== "5121003") return state;
  if (state.activeBody.kind === "morph") {
    state.morphRemainingMs = 0;
    state.morphSpeedBonus = 0;
    state.morphJumpBonus = 0;
    state.sequence = null;
    state.locomotionElapsedMs = 0;
    state.activeBody = { kind: "avatar", morphId: null, key: allocateBodyKey(state, "avatar") };
    state.revision += 1;
    return state;
  }
  const stats = plan?.morph?.stats ?? { timeMs: 120000, speed: 40, jump: 20 };
  state.morphSpeedBonus = stats.speed;
  state.morphJumpBonus = stats.jump;
  state.morphRemainingMs = stats.timeMs;
  state.activeBody = { kind: "morph", morphId: "1001", key: allocateBodyKey(state, "morph") };
  state.locomotionElapsedMs = 0;
  state.revision += 1;
  return state;
}

/**
 * Advance one sample. Wall-clock delta does not move a climbing body.
 * A climb step is the movement step that actually changed world Y.
 */
export function advancePresentation(state, { deltaMs = 0, climbStepMs = 0, climbing = false } = {}) {
  const delta = Math.max(0, Math.floor(deltaMs));
  const climbStep = Math.max(0, Math.floor(climbStepMs));
  if (state.sequence) {
    const sequence = state.sequence;
    const nextElapsed = sequence.elapsedMs + delta;
    const bodyEnds = sequence.body && nextElapsed >= sequence.body.durationMs;
    const consumedByBody = bodyEnds ? Math.max(0, sequence.body.durationMs - sequence.elapsedMs) : delta;
    sequence.elapsedMs = nextElapsed;
    if (bodyEnds) {
      sequence.body = null;
      state.locomotionElapsedMs = 0;
      const remainder = delta - consumedByBody;
      if (!climbing && remainder > 0) state.locomotionElapsedMs += remainder;
    }
    if (sequence.effect && sequence.elapsedMs >= sequence.effect.durationMs) sequence.effect = null;
    if (!sequence.body && !sequence.effect) state.sequence = null;
  } else if (climbing) {
    state.locomotionElapsedMs += climbStep;
  } else {
    state.locomotionElapsedMs += delta;
  }
  return state;
}

export function nextPresentationDelay(state, locomotionClip) {
  const delays = [];
  if (state.sequence?.body) {
    const remain = state.sequence.body.durationMs - state.sequence.elapsedMs;
    if (remain > 0) delays.push(remain);
    const frame = nextClipBoundaryMs(state.sequence.body.clip, state.sequence.elapsedMs);
    if (frame !== null) delays.push(frame);
  } else if (locomotionClip) {
    const frame = nextClipBoundaryMs(locomotionClip, state.locomotionElapsedMs);
    if (frame !== null) delays.push(frame);
  }
  if (state.sequence?.effect) {
    const remain = state.sequence.effect.durationMs - state.sequence.elapsedMs;
    if (remain > 0) delays.push(remain);
    const frame = nextClipBoundaryMs(state.sequence.effect.clip, state.sequence.elapsedMs);
    if (frame !== null) delays.push(frame);
  }
  if (delays.length === 0) return null;
  return Math.max(1, Math.min(...delays));
}

export function presentationPhase(state, { locomotion, avatarClip, avatarAction, plan }) {
  const skillBody = state.sequence?.body ?? null;
  const action = skillBody
    ? skillBody.action
    : (state.activeBody.kind === "morph"
      ? locomotionActionName(locomotion)
      : (avatarAction ?? "stand1"));
  const elapsed = skillBody ? state.sequence.elapsedMs : state.locomotionElapsedMs;
  const clip = skillBody
    ? skillBody.clip
    : (state.activeBody.kind === "morph" ? plan?.morph?.actions?.[action] : avatarClip);
  const timing = clip ? presentationTimingAttrs(clip, elapsed) : { "frame-index": "0", "elapsed-ms": String(elapsed) };
  const sought = clip ? seekClipPresentation(clip, elapsed) : { frameIndex: 0 };
  return Object.freeze({
    bodyKey: state.activeBody.key,
    bodyKind: state.activeBody.kind,
    action,
    elapsedMs: elapsed,
    frameIndex: sought.frameIndex,
    timing,
    effect: state.sequence?.effect
      ? Object.freeze({
        key: state.sequence.effect.key,
        clip: state.sequence.effect.clip,
        relation: state.sequence.effect.relation,
        timing: presentationTimingAttrs(state.sequence.effect.clip, state.sequence.elapsedMs),
      })
      : null,
  });
}

export function morphRenderNode({ key, action, facing, timing, actions, sceneEpoch }) {
  return Object.freeze({
    key,
    tag: "ms-morph",
    attrs: Object.freeze({
      action,
      facing,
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

export function effectRenderNode({ key, worldX, worldY, rank, facing, timing, clip }) {
  return Object.freeze({
    key,
    tag: "ms-effect",
    attrs: Object.freeze({
      "world-x": String(worldX),
      "world-y": String(worldY),
      "stack-rank": String(rank),
      visible: "true",
      facing,
      "frame-index": timing["frame-index"],
      "elapsed-ms": timing["elapsed-ms"],
    }),
    data: Object.freeze({ clip }),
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

export function frameFromRow(row, contentVersion) {
  const origin = row.properties?.origin ?? [0, 0];
  return Object.freeze({
    durationMs: Number(row.properties?.delay ?? 0),
    width: row.width,
    height: row.height,
    origin: Object.freeze([origin[0], origin[1]]),
    resource: Object.freeze({
      namespace: "resource.Skill",
      key: row.resource,
      contentVersion,
    }),
  });
}

export function buildSkillPresentationPlan({ morphFrames, effectFrames, contentVersionFor, morphStats = null }) {
  const actions = {};
  for (const name of MORPH_ACTIONS) {
    const rows = morphFrames
      .filter((row) => row.action === name)
      .sort((left, right) => Number(left.frame) - Number(right.frame));
    if (rows.length === 0) throw new TypeError(`morph action ${name} is missing`);
    const mode = name === "jump" || name === "dragonstrike" || name === "demolition" ? "hold" : "loop";
    actions[name] = Object.freeze({
      sourceFacing: SOURCE_FACING,
      playback: Object.freeze({ mode }),
      frames: Object.freeze(rows.map((row) => frameFromRow(row, contentVersionFor(row.resource)))),
    });
  }
  const effects = {};
  for (const skillId of ["5121001", "5121004"]) {
    const rows = (effectFrames[skillId] ?? [])
      .filter((row) => row.path === "effect")
      .sort((left, right) => Number(left.frame) - Number(right.frame));
    if (rows.length === 0) throw new TypeError(`effect ${skillId} is missing`);
    const frames = Object.freeze(rows.map((row) => frameFromRow(row, contentVersionFor(row.resource))));
    const relation = skillId === "5121001" ? "before" : "after";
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
  return Object.freeze({
    morph: Object.freeze({ id: "1001", stats, actions: Object.freeze(actions) }),
    effects: Object.freeze(effects),
    avatarActions: Object.freeze({}),
  });
}

export async function loadSkillPresentationPlan(content, signal) {
  const database = "adventure";
  const morph = await content.group(database, "group.skill.MorphFrame", "morph.1001", { signal });
  const level = await content.group(database, "group.skill.Level", "skill.5121003", { signal });
  const morphStats = morphStatsFromLevelRows(level.rows);
  const dragon = await content.group(database, "group.skill.VisualFrame", "skill.5121001", { signal });
  const gold = await content.group(database, "group.skill.VisualFrame", "skill.5121004", { signal });
  const versions = new Map();
  const contentVersionFor = async (key) => {
    if (!versions.has(key)) {
      const resource = await content.resource(database, "resource.Skill", key, { signal });
      if (typeof resource?.contentVersion !== "string") {
        throw new TypeError(`resource.Skill/${key} did not return contentVersion`);
      }
      versions.set(key, resource.contentVersion);
    }
    return versions.get(key);
  };
  const keys = new Set();
  for (const row of morph.rows) if (MORPH_ACTIONS.includes(row.action)) keys.add(row.resource);
  for (const row of [...dragon.rows, ...gold.rows]) if (row.path === "effect") keys.add(row.resource);
  for (const key of keys) await contentVersionFor(key);
  return buildSkillPresentationPlan({
    morphFrames: morph.rows,
    effectFrames: { 5121001: dragon.rows, 5121004: gold.rows },
    contentVersionFor: (key) => versions.get(key),
    morphStats,
  });
}
