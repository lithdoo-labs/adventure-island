import { SKILL_VISUAL_LIMITS } from "./limits.mjs";

const CONTENT_VERSION = /^sha256:[0-9a-f]{64}$/u;
const MODES = new Set(["loop", "hold"]);

function object(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function exactKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(`${label}.${key} is not allowed`);
  }
}

function identifier(value, label) {
  if (typeof value !== "string" || value.length === 0 || value.length > SKILL_VISUAL_LIMITS.maxIdentifierLength) {
    throw new TypeError(`${label} must be a bounded non-empty string`);
  }
  return value;
}

function pair(value, label) {
  if (!Array.isArray(value) || value.length !== 2
    || value.some((part) => !Number.isInteger(part))) {
    throw new TypeError(`${label} must be an integer pair`);
  }
  return value;
}

function frame(value, label) {
  object(value, label);
  exactKeys(value, ["durationMs", "width", "height", "origin", "resource"], label);
  if (!Number.isInteger(value.durationMs) || value.durationMs <= 0 || value.durationMs > 600_000) {
    throw new TypeError(`${label}.durationMs is invalid`);
  }
  for (const key of ["width", "height"]) {
    if (!Number.isInteger(value[key]) || value[key] <= 0 || value[key] > SKILL_VISUAL_LIMITS.maxDimension) {
      throw new TypeError(`${label}.${key} is invalid`);
    }
  }
  if (value.width * value.height > SKILL_VISUAL_LIMITS.maxDecodedPixelsPerFrame) {
    throw new TypeError(`${label} exceeds the decoded-pixel budget`);
  }
  pair(value.origin, `${label}.origin`);
  object(value.resource, `${label}.resource`);
  exactKeys(value.resource, ["namespace", "key", "contentVersion"], `${label}.resource`);
  identifier(value.resource.namespace, `${label}.resource.namespace`);
  identifier(value.resource.key, `${label}.resource.key`);
  if (!CONTENT_VERSION.test(value.resource.contentVersion ?? "")) {
    throw new TypeError(`${label}.resource.contentVersion is invalid`);
  }
  return value;
}

export function validateVisualClip(value, label = "clip") {
  object(value, label);
  exactKeys(value, ["sourceFacing", "playback", "frames"], label);
  if (value.sourceFacing !== "left") throw new TypeError(`${label}.sourceFacing must be left`);
  object(value.playback, `${label}.playback`);
  exactKeys(value.playback, ["mode"], `${label}.playback`);
  if (!MODES.has(value.playback.mode)) throw new TypeError(`${label}.playback.mode is invalid`);
  if (!Array.isArray(value.frames) || value.frames.length === 0
    || value.frames.length > SKILL_VISUAL_LIMITS.maxFramesPerClip) {
    throw new TypeError(`${label}.frames is outside the frame budget`);
  }
  value.frames.forEach((item, index) => frame(item, `${label}.frames[${index}]`));
  return value;
}

export function validateMorphRenderData(value) {
  object(value, "ms-morph data");
  exactKeys(value, ["actions"], "ms-morph data");
  object(value.actions, "ms-morph data.actions");
  const actions = Object.entries(value.actions);
  if (actions.length === 0 || actions.length > SKILL_VISUAL_LIMITS.maxActions) {
    throw new TypeError("ms-morph data.actions is outside the action budget");
  }
  for (const [name, clip] of actions) {
    identifier(name, "ms-morph action name");
    validateVisualClip(clip, `ms-morph data.actions.${name}`);
  }
  return value;
}

export function validateEffectRenderData(value) {
  object(value, "ms-effect data");
  exactKeys(value, ["clip"], "ms-effect data");
  validateVisualClip(value.clip, "ms-effect data.clip");
  return value;
}

function integerAttr(attrs, name, { min = Number.MIN_SAFE_INTEGER } = {}) {
  if (typeof attrs[name] !== "string" || !/^-?(?:0|[1-9]\d*)$/u.test(attrs[name])) {
    throw new TypeError(`${name} must be a canonical integer string`);
  }
  const value = Number(attrs[name]);
  if (!Number.isSafeInteger(value) || value < min) throw new TypeError(`${name} is outside its integer range`);
}

function decimalAttr(attrs, name) {
  if (typeof attrs[name] !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(attrs[name])
    || !Number.isFinite(Number(attrs[name]))) {
    throw new TypeError(`${name} must be a canonical finite decimal string`);
  }
}

function commonVisualAttrs(attrs, label) {
  if (attrs.facing !== "left" && attrs.facing !== "right") throw new TypeError(`${label}.facing is invalid`);
  integerAttr(attrs, "frame-index", { min: 0 });
  integerAttr(attrs, "elapsed-ms", { min: 0 });
  if (attrs.visible !== "true" && attrs.visible !== "false") throw new TypeError(`${label}.visible is invalid`);
}

export function validateMorphAttrs(attrs) {
  object(attrs, "ms-morph attrs");
  exactKeys(attrs, ["action", "facing", "frame-index", "elapsed-ms", "visible"], "ms-morph attrs");
  identifier(attrs.action, "ms-morph attrs.action");
  commonVisualAttrs(attrs, "ms-morph attrs");
  return attrs;
}

export function validateEffectAttrs(attrs) {
  object(attrs, "ms-effect attrs");
  exactKeys(attrs, ["world-x", "world-y", "stack-rank", "visible", "facing", "frame-index", "elapsed-ms"], "ms-effect attrs");
  decimalAttr(attrs, "world-x");
  decimalAttr(attrs, "world-y");
  integerAttr(attrs, "stack-rank");
  commonVisualAttrs(attrs, "ms-effect attrs");
  return attrs;
}

export function validateSkillPresentationPlan(value) {
  object(value, "SkillPresentationPlan");
  exactKeys(value, ["schemaVersion", "contentHash", "form", "skills"], "SkillPresentationPlan");
  if (value.schemaVersion !== 1) throw new TypeError("SkillPresentationPlan.schemaVersion must be 1");
  if (!CONTENT_VERSION.test(value.contentHash ?? "")) throw new TypeError("SkillPresentationPlan.contentHash is invalid");
  object(value.form, "SkillPresentationPlan.form");
  exactKeys(value.form, ["skillId", "morphId", "body"], "SkillPresentationPlan.form");
  if (value.form.skillId !== "5121003" || value.form.morphId !== "1001") {
    throw new TypeError("SkillPresentationPlan.form identity is invalid");
  }
  validateMorphRenderData(value.form.body);
  object(value.skills, "SkillPresentationPlan.skills");
  const expected = new Set(["5121001", "5121004"]);
  if (Object.keys(value.skills).length !== expected.size
    || Object.keys(value.skills).some((key) => !expected.has(key))) {
    throw new TypeError("SkillPresentationPlan.skills must contain exactly 5121001 and 5121004");
  }
  for (const [skillId, skill] of Object.entries(value.skills)) {
    object(skill, `SkillPresentationPlan.skills.${skillId}`);
    exactKeys(skill, ["requiresForm", "bodyAction", "effect"], `SkillPresentationPlan.skills.${skillId}`);
    if (skillId === "5121004" && skill.requiresForm !== "1001") {
      throw new TypeError("5121004.requiresForm must be 1001");
    }
    if (skillId === "5121001" && skill.requiresForm !== undefined) {
      throw new TypeError("5121001 must not require a form");
    }
    identifier(skill.bodyAction, `${skillId}.bodyAction`);
    if (!value.form.body.actions[skill.bodyAction]) {
      throw new TypeError(`${skillId}.bodyAction is missing from the morph body`);
    }
    object(skill.effect, `${skillId}.effect`);
    exactKeys(skill.effect, ["branch", "follow", "paintRelation", "clip"], `${skillId}.effect`);
    if (skill.effect.branch !== "effect" || skill.effect.follow !== "player") {
      throw new TypeError(`${skillId}.effect branch/follow is invalid`);
    }
    const expectedRelation = skillId === "5121001" ? "before-player" : "after-player";
    if (skill.effect.paintRelation !== expectedRelation) {
      throw new TypeError(`${skillId}.effect.paintRelation must be ${expectedRelation}`);
    }
    validateVisualClip(skill.effect.clip, `${skillId}.effect.clip`);
  }
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes > SKILL_VISUAL_LIMITS.maxPlanBytes) throw new TypeError("SkillPresentationPlan exceeds its byte budget");
  return value;
}
