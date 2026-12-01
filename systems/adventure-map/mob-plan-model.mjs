/** Browser-safe validation for M8.2 map-local Mob content plans. */

const VERSION = /^sha256:[0-9a-f]{64}$/u;

function object(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function string(value, label) {
  if (typeof value !== "string" || value.length === 0 || value.length > 256) {
    throw new TypeError(`${label} must be a bounded non-empty string`);
  }
  return value;
}

function integer(value, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) throw new TypeError(`${label} must be an integer >= ${min}`);
  return value;
}

function finite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  return value;
}

function nullableBoolean(value, label) {
  if (value !== null && typeof value !== "boolean") throw new TypeError(`${label} must be boolean or null`);
  return value;
}

function validateFrame(frame, label) {
  object(frame, label);
  string(frame.frame, `${label}.frame`);
  integer(frame.width, `${label}.width`, 1);
  integer(frame.height, `${label}.height`, 1);
  if (frame.width > 2048 || frame.height > 2048 || frame.width * frame.height > 4_194_304) {
    throw new TypeError(`${label} exceeds the local canvas budget`);
  }
  if (!Array.isArray(frame.origin) || frame.origin.length !== 2
    || !frame.origin.every(Number.isFinite)) throw new TypeError(`${label}.origin must be a finite pair`);
  if (frame.delayMs !== null) integer(frame.delayMs, `${label}.delayMs`, 1);
  string(frame.resourceMember, `${label}.resourceMember`);
  const resource = object(frame.resource, `${label}.resource`);
  if (resource.namespace !== "resource.MobPack") throw new TypeError(`${label}.resource namespace must be resource.MobPack`);
  string(resource.key, `${label}.resource.key`);
  if (!VERSION.test(resource.contentVersion)) throw new TypeError(`${label}.resource.contentVersion is invalid`);
  if (frame.bodyRect !== null) {
    object(frame.bodyRect, `${label}.bodyRect`);
    for (const edge of ["left", "top", "right", "bottom"]) finite(frame.bodyRect[edge], `${label}.bodyRect.${edge}`);
  }
}

export function validateMobPlan(value, mapId = value?.mapId) {
  object(value, "MobPlan");
  if (value.formatVersion !== 1) throw new TypeError("MobPlan.formatVersion must be 1");
  if (string(value.mapId, "MobPlan.mapId") !== mapId) throw new TypeError("MobPlan mapId mismatch");
  if (!Array.isArray(value.placements) || !Array.isArray(value.templates)) {
    throw new TypeError("MobPlan placements/templates must be arrays");
  }
  const templates = new Map();
  for (const [index, template] of value.templates.entries()) {
    object(template, `MobPlan.templates[${index}]`);
    const id = string(template.mobId, `MobPlan.templates[${index}].mobId`);
    if (templates.has(id)) throw new TypeError(`duplicate Mob template ${id}`);
    templates.set(id, template);
    string(template.name, `MobPlan.templates[${index}].name`);
    finite(template.pushed, `MobPlan.templates[${index}].pushed`);
    nullableBoolean(template.bodyAttack, `MobPlan.templates[${index}].bodyAttack`);
    nullableBoolean(template.boss, `MobPlan.templates[${index}].boss`);
    nullableBoolean(template.noFlip, `MobPlan.templates[${index}].noFlip`);
    nullableBoolean(template.invincible, `MobPlan.templates[${index}].invincible`);
    nullableBoolean(template.notAttack, `MobPlan.templates[${index}].notAttack`);
    if (!["source-absent", "unsupported-null", "source-value"].includes(template.skillRestrictionStatus)) {
      throw new TypeError(`MobPlan.templates[${index}].skillRestrictionStatus is invalid`);
    }
    if (!["grounded", "flying", "unsupported"].includes(template.movementClass)) {
      throw new TypeError(`MobPlan.templates[${index}].movementClass is invalid`);
    }
    if (template.movementSpeed !== null) finite(template.movementSpeed, `MobPlan.templates[${index}].movementSpeed`);
    string(template.defaultAction, `MobPlan.templates[${index}].defaultAction`);
    if (!Array.isArray(template.timingCompleteActions)
      || template.timingCompleteActions.some((action) => typeof action !== "string")) {
      throw new TypeError(`MobPlan.templates[${index}].timingCompleteActions must be strings`);
    }
    object(template.actions, `MobPlan.templates[${index}].actions`);
    for (const [action, frames] of Object.entries(template.actions)) {
      string(action, `MobPlan template ${id} action`);
      if (!Array.isArray(frames) || frames.length === 0) throw new TypeError(`MobPlan template ${id}/${action} has no frames`);
      frames.forEach((frame, frameIndex) => validateFrame(frame, `MobPlan template ${id}/${action}[${frameIndex}]`));
    }
  }
  const identities = new Set();
  for (const [index, placement] of value.placements.entries()) {
    object(placement, `MobPlan.placements[${index}]`);
    const id = string(placement.placementId, `MobPlan.placements[${index}].placementId`);
    if (identities.has(id)) throw new TypeError(`duplicate Mob placement ${id}`);
    identities.add(id);
    if (!templates.has(placement.mobId)) throw new TypeError(`Mob placement ${id} has no template`);
    finite(placement.x, `Mob placement ${id}.x`);
    finite(placement.y, `Mob placement ${id}.y`);
    finite(placement.rx0, `Mob placement ${id}.rx0`);
    finite(placement.rx1, `Mob placement ${id}.rx1`);
    if (placement.rx0 > placement.rx1) {
      throw new TypeError(`Mob placement ${id} patrol range is reversed`);
    }
    integer(placement.sourceIndex, `Mob placement ${id}.sourceIndex`);
    integer(placement.footholdId, `Mob placement ${id}.footholdId`);
    integer(placement.layer, `Mob placement ${id}.layer`);
    integer(placement.platform, `Mob placement ${id}.platform`);
    const foothold = object(placement.foothold, `Mob placement ${id}.foothold`);
    integer(foothold.id, `Mob placement ${id}.foothold.id`);
    integer(foothold.layer, `Mob placement ${id}.foothold.layer`);
    integer(foothold.platform, `Mob placement ${id}.foothold.platform`);
    for (const edge of ["x1", "y1", "x2", "y2"]) finite(foothold[edge], `Mob placement ${id}.foothold.${edge}`);
    if (foothold.id !== placement.footholdId || foothold.layer !== placement.layer
      || foothold.platform !== placement.platform) {
      throw new TypeError(`Mob placement ${id} foothold identity mismatch`);
    }
    finite(placement.sortKey, `Mob placement ${id}.sortKey`);
    if (placement.facing !== "left" && placement.facing !== "right") throw new TypeError(`Mob placement ${id}.facing is invalid`);
    if (!["source-value", "source-absent"].includes(placement.hiddenSourceStatus)) {
      throw new TypeError(`Mob placement ${id}.hiddenSourceStatus is invalid`);
    }
  }
  return Object.freeze(value);
}

export const EMPTY_MOB_PLAN = Object.freeze({
  formatVersion: 1,
  mapId: "0",
  templates: Object.freeze([]),
  placements: Object.freeze([]),
});
