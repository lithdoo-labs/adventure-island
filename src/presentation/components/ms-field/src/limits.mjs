/**
 * M3 field scene input and Canvas budgets (candidate / not product ABI).
 */
export const FIELD_CANVAS_LIMITS = Object.freeze({
  maxDevicePixelRatio: 4,
  maxCanvasWidth: 2048,
  maxCanvasHeight: 2048,
  maxCanvasPixels: 4_194_304,
});

export const FIELD_INPUT_LIMITS = Object.freeze({
  maxCoordinate: 1_000_000,
  maxPages: 64,
  maxItems: 512,
  maxPlacements: 512,
  maxObjectFrames: 128,
  maxIdLength: 256,
  maxMapIdLength: 12,
  stackRankMax: 2_147_483_646,
});

export const MS_AVATAR_TAG = "ms-avatar";
export const MS_ACTION_TAG = "ms-action";
export const MS_MORPH_TAG = "ms-morph";
export { MS_MOB_TAG } from "../../ms-mob/src/limits.mjs";
export const MS_NPC_TAG = 'ms-npc';
export const MS_EFFECT_TAG = "ms-effect";

export const FIELD_SCENE_CHILD_TAGS = Object.freeze([
  "ms-map-back",
  "ms-map-batch",
  "ms-map-object",
  "ms-reactor",
  "ms-portal-visual",
  "ms-world-item",
  "ms-effect",
  "ms-damage-number",
]);
