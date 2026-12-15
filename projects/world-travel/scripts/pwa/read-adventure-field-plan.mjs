/**
 * Derive the bootstrap AdventureFieldPlan record for map 222000000 at bundle
 * build time (Node-only FSDB projection — never checked into the PWA worker).
 */
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { projectAdventureMapFieldScene } from "../../systems/adventure-map/content-build/field-static-projection.mjs";
import {
  FIELD_PLAN_KEY,
  FIELD_PLAN_NAMESPACE,
  validateFieldPlan,
} from "../../systems/adventure-map/map/field-plan-model.mjs";
import { buildFootholdCollisionPlan } from "../../systems/adventure-map/content-build/foothold-collision-plan-build.mjs";
import { buildRopeCollisionPlan } from "../../systems/adventure-map/content-build/rope-collision-plan-build.mjs";
import { SOURCE_ABSENT } from "../../../../src/content/map/status.mjs";
import {
  MOVEMENT_CONFIG_KEY,
  MOVEMENT_CONFIG_NAMESPACE,
  validateMovementConfig,
} from "../../systems/adventure-map/avatar/movement-config.mjs";
import { buildPortalLogicalIndex } from "../../systems/adventure-map/portal/logic/portal-logical-index.mjs";
import { bindHeliosStation } from "../../systems/adventure-map/content-build/helios-binding.mjs";
import {
  MAP_ENVIRONMENT_NAMESPACE,
  mapEnvironmentRecordKey,
  validateMapEnvironment,
} from "../../../../src/simulation/movement/map-environment.mjs";
import { assertPublishedExtraMapFieldPlanPublishable } from "../../systems/adventure-map/validation/map-m7-publishability.mjs";
import { FIELD_MAP_222000000 } from "../../../../src/presentation/components/ms-field/src/field-state.mjs";
import { fieldPlanContentKey } from "../../systems/adventure-map/map/field-plan-keys.mjs";
import { reachableMobOrderKeys } from "../../systems/adventure-map/presentation/field/world-depth-plan.mjs";
import { buildWorldDepthPlan } from "../../systems/adventure-map/content-build/world-depth-plan-build.mjs";
import { UNCONTACTED_LAYER } from "../../../../src/simulation/movement/movement-sim.mjs";
import { playerWorldOrderKey } from "../../../../src/content/map/world-order.mjs";
import { projectionHash } from "../../../../src/content/identity/hash.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent } from "./read-adventure-map-simulation-plan.mjs";

/**
 * Maps a player can walk to from 童话村 through portal types 1, 2, and 3.
 * The list is the closure in scripts/wz_fsdb/village-walk-map-ids.txt.
 */
export const PUBLISHED_FIELD_PLAN_MAP_IDS = Object.freeze(
  readFileSync(new URL("../wz_fsdb/village-walk-map-ids.txt", import.meta.url), "utf8")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0),
);

const canonicalRepoRoot = fileURLToPath(new URL("../../", import.meta.url));
const RECORD_MIME = "application/json; charset=utf-8";
// The canonical PWA route resizes to 1000x700 before cross-map travel. Back
// repeat surfaces are prepared for that bounded envelope so camera updates do
// not require resource re-decode or a scene-wide rebuild.
export const FIELD_PLAN_DEFAULT_VIEWPORT = Object.freeze({ width: 1_000, height: 700 });

export { FIELD_PLAN_KEY, FIELD_PLAN_NAMESPACE };

async function readMovementConfig(gameRoot) {
  const game = resolve(gameRoot);
  const gameReal = await realpath(game);
  const contentDirectory = join(game, "content");
  const fsdbRoot = join(contentDirectory, "[FSDB]adventure");
  const tableDirectory = join(fsdbRoot, "[struct]physics.Default");
  for (const directory of [contentDirectory, fsdbRoot, tableDirectory]) {
    const directoryFacts = await lstat(directory);
    if (directoryFacts.isSymbolicLink() || !directoryFacts.isDirectory()) {
      throw new TypeError(`physics FSDB directory ${relative(game, directory)} must be a real directory`);
    }
    const directoryReal = await realpath(directory);
    const directoryInside = relative(gameReal, directoryReal);
    if (directoryInside === "" || directoryInside === ".."
      || directoryInside.startsWith(`..${sep}`) || isAbsolute(directoryInside)) {
      throw new TypeError(`physics FSDB directory ${relative(game, directory)} resolves outside the game root`);
    }
  }
  const physicalPath = join(tableDirectory, `${MOVEMENT_CONFIG_KEY}.json`);
  const facts = await lstat(physicalPath);
  if (facts.isSymbolicLink() || !facts.isFile()) {
    throw new TypeError("the physics FSDB record must be a regular non-symlink file");
  }
  const physicalReal = await realpath(physicalPath);
  const inside = relative(gameReal, physicalReal);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new TypeError("the physics FSDB record resolves outside the game root");
  }
  const bytes = await readFile(physicalPath);
  const physics = JSON.parse(bytes.toString("utf8"));
  const movementConfig = validateMovementConfig(Object.freeze({
    formatVersion: 1,
    source: Object.freeze({
      namespace: MOVEMENT_CONFIG_NAMESPACE,
      key: MOVEMENT_CONFIG_KEY,
      contentVersion: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    }),
    walkSpeed: Number(physics.walkSpeed),
    walkForce: Number(physics.walkForce),
    walkDrag: Number(physics.walkDrag),
    slipForce: Number(physics.slipForce),
    slipSpeed: Number(physics.slipSpeed),
    gravityAcc: Number(physics.gravityAcc),
    fallSpeed: Number(physics.fallSpeed),
    jumpSpeed: Number(physics.jumpSpeed),
    swimForce: Number(physics.swimForce),
    swimSpeed: Number(physics.swimSpeed),
    swimSpeedDec: Number(physics.swimSpeedDec),
    floatDrag1: Number(physics.floatDrag1),
    floatDrag2: Number(physics.floatDrag2),
    floatCoefficient: Number(physics.floatCoefficient),
    minFriction: Number(physics.minFriction),
    maxFriction: Number(physics.maxFriction),
  }));
  return Object.freeze({
    movementConfig,
    source: relative(game, physicalPath).replaceAll("\\", "/"),
  });
}

export async function readMapEnvironment(gameRoot, mapId) {
  const game = resolve(gameRoot);
  const gameReal = await realpath(game);
  const contentDirectory = join(game, "content");
  const fsdbRoot = join(contentDirectory, "[FSDB]adventure");
  const tableDirectory = join(fsdbRoot, "[struct]map.Map");
  for (const directory of [contentDirectory, fsdbRoot, tableDirectory]) {
    const directoryFacts = await lstat(directory);
    if (directoryFacts.isSymbolicLink() || !directoryFacts.isDirectory()) {
      throw new TypeError(`map FSDB directory ${relative(game, directory)} must be a real directory`);
    }
    const directoryReal = await realpath(directory);
    const directoryInside = relative(gameReal, directoryReal);
    if (directoryInside === "" || directoryInside === ".."
      || directoryInside.startsWith(`..${sep}`) || isAbsolute(directoryInside)) {
      throw new TypeError(`map FSDB directory ${relative(game, directory)} resolves outside the game root`);
    }
  }
  const physicalPath = join(tableDirectory, `${mapEnvironmentRecordKey(mapId)}.json`);
  const facts = await lstat(physicalPath);
  if (facts.isSymbolicLink() || !facts.isFile()) {
    throw new TypeError("the map FSDB record must be a regular non-symlink file");
  }
  const physicalReal = await realpath(physicalPath);
  const inside = relative(gameReal, physicalReal);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new TypeError("the map FSDB record resolves outside the game root");
  }
  const bytes = await readFile(physicalPath);
  const record = JSON.parse(bytes.toString("utf8"));
  // Maps that omit info.swim are land. Explicit 0 and 1 stay as authored.
  const swim = record?.info?.swim ?? 0;
  if (swim !== 0 && swim !== 1) {
    throw new TypeError(`map ${mapId} info.swim must be exactly 0 or 1`);
  }
  const fieldLimit = Number(record?.info?.fieldLimit ?? 0);
  if (!Number.isSafeInteger(fieldLimit)) {
    throw new TypeError(`map ${mapId} info.fieldLimit must be an integer`);
  }
  return Object.freeze({
    mapEnvironment: validateMapEnvironment(Object.freeze({
      formatVersion: 1,
      mapId,
      swim,
      fieldLimit,
      source: Object.freeze({
        namespace: MAP_ENVIRONMENT_NAMESPACE,
        key: mapEnvironmentRecordKey(mapId),
        contentVersion: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
      }),
    })),
    source: relative(game, physicalPath).replaceAll("\\", "/"),
  });
}

/**
 * @returns {Promise<{
 *   entries: ReadonlyArray<{kind: string, namespace: string, key: string, mime: string, bytes: Buffer}>,
 *   plan: object,
 *   sources: ReadonlyArray<string>,
 * }>}
 */
export async function buildCanonicalAdventureFieldPlanContent({
  gameRoot = canonicalRepoRoot,
  repoRoot = canonicalRepoRoot,
  viewport = FIELD_PLAN_DEFAULT_VIEWPORT,
  mapId,
  mobPlan,
  fieldState,
  heliosTemplate,
  staticReactors,
  publishedMapIds = PUBLISHED_FIELD_PLAN_MAP_IDS,
} = {}) {
  const physics = await readMovementConfig(gameRoot);
  const resolvedForEnv = mapId ?? FIELD_MAP_222000000;
  const mapEnvironmentBundle = await readMapEnvironment(gameRoot, resolvedForEnv);
  const {reactors,elevator} = heliosTemplate ? bindHeliosStation(heliosTemplate,resolvedForEnv) : {};
  const projection = await projectAdventureMapFieldScene({
    reactors: staticReactors ?? reactors,
    gameRoot: repoRoot,
    viewport,
    mapId,
    fieldState,
    worldInsertionKeys: mobPlan ? [...Object.values(reachableMobOrderKeys(mobPlan)).flat(),
      ...[false, true].map((controllerFlag) => playerWorldOrderKey({ layer: UNCONTACTED_LAYER, zM: 0, controllerFlag }))] : undefined,
  });
  if (resolvedForEnv !== projection.fieldState.mapId) {
    throw new TypeError("map environment mapId does not match projected fieldState.mapId");
  }
  if (resolvedForEnv !== FIELD_MAP_222000000) {
    assertPublishedExtraMapFieldPlanPublishable(resolvedForEnv, projection.map);
  }
  const sceneBounds = projection.map?.scene?.bounds ?? projection.root?.data?.bounds;
  const effectiveBounds = sceneBounds?.effectiveBounds;
  const sourceBounds = sceneBounds?.sourceBounds;
  if (effectiveBounds === undefined || effectiveBounds === null) {
    throw new TypeError("map projection did not yield effectiveBounds for the bootstrap FieldPlan");
  }
  if (sourceBounds === undefined || sourceBounds === null) {
    throw new TypeError("map projection did not yield sourceBounds for the bootstrap FieldPlan");
  }
  const footholdCollisionPlan = buildFootholdCollisionPlan(projection.map.scene.footholds, resolvedForEnv);
  const ropeGroup = projection.map.facts.groups.rope;
  const ropeGroupStatus = projection.map.scene.groupStatus.rope;
  const ropeGroupFileKey = `map.${resolvedForEnv}.jsonl`;
  const ropeCollisionPlan = buildRopeCollisionPlan(
    resolvedForEnv,
    projection.map.scene.ropes,
    ropeGroupStatus,
    Object.freeze({
      groupFileKey: ropeGroupFileKey,
      contentVersion: ropeGroupStatus === SOURCE_ABSENT ? null : ropeGroup?.contentVersion ?? null,
    }),
  );
  const resolvedMapId = projection.fieldState.mapId;
  const publishedTargets = new Set(publishedMapIds);
  const portalLogicalIndex = buildPortalLogicalIndex(
    resolvedMapId,
    projection.map.scene.portals,
    publishedTargets,
    elevator,
  );
  const worldDepthPlan = mobPlan ? buildWorldDepthPlan({ mobPlan, mapProjection: projection.map,
    extraPlayerPoints: [{ layer: projection.fieldState.player.layer, zM: projection.fieldState.player.zM },
      { layer: 0, zM: 0 }, { layer: UNCONTACTED_LAYER, zM: 0 }] }) : null;
  const plan = validateFieldPlan(Object.freeze({
    mapId: resolvedMapId,
    hash: heliosTemplate ? projectionHash({fieldHash:projection.hash, portalLogicalIndex, mobPlan:mobPlan ?? null, worldDepthPlan})
      : mobPlan ? projectionHash({ fieldHash: projection.hash, mobPlan, worldDepthPlan }) : projection.hash,
    mapProjectionHash: projection.map.projection.hash,
    sourceBounds,
    effectiveBounds,
    fieldState: projection.fieldState,
    footholdCollisionPlan,
    ropeCollisionPlan,
    movementConfig: physics.movementConfig,
    mapEnvironment: mapEnvironmentBundle.mapEnvironment,
    portalLogicalIndex,
    sceneEpoch: 0,
    root: projection.root,
    ...(mobPlan ? { mobPlan, worldDepthPlan } : {}),
  }));
  const recordKey = fieldPlanContentKey(resolvedMapId ?? mapId ?? FIELD_MAP_222000000);
  const bytes = Buffer.from(JSON.stringify(plan), "utf8");
  return Object.freeze({
    entries: Object.freeze([Object.freeze({
      kind: "record",
      namespace: FIELD_PLAN_NAMESPACE,
      key: recordKey,
      mime: RECORD_MIME,
      bytes,
    })]),
    plan,
    sources: Object.freeze([physics.source, mapEnvironmentBundle.source]),
  });
}

/**
 * Build validated FieldPlans for every published map id.
 */
export async function buildAllCanonicalAdventureFieldPlans(options = {}) {
  const { includeMobs = false, mobPlans, ...fieldOptions } = options;
  const provided = mobPlans && new Map(mobPlans.map(plan=>[plan.mapId,plan]));
  if(provided && (provided.size!==PUBLISHED_FIELD_PLAN_MAP_IDS.length || PUBLISHED_FIELD_PLAN_MAP_IDS.some(id=>!provided.has(id))))throw new TypeError('incomplete supplied Mob plan population');
  const mobResources = new Map();
  const plans = [];
  const entries = [];
  const sources = [];
  for (const mapId of PUBLISHED_FIELD_PLAN_MAP_IDS) {
    const mob = includeMobs ? provided ? {plan:provided.get(mapId),sources:[],resources:[]}
      : await buildCanonicalAdventureMapSimulationPlanContent({ gameRoot: fieldOptions.gameRoot, mapId, includeResources: true }) : null;
    const built = await buildCanonicalAdventureFieldPlanContent({ ...fieldOptions, mapId, ...(mob ? { mobPlan: mob.plan } : {}) });
    for (const resource of mob?.resources ?? []) {
      const previous = mobResources.get(resource.key);
      if (previous && !previous.bytes.equals(resource.bytes)) throw new TypeError("conflicting Mob resource versions");
      mobResources.set(resource.key, resource);
    }
    plans.push(built.plan);
    for (const entry of built.entries) entries.push(entry);
    for (const source of built.sources) sources.push(source);
    for (const source of mob?.sources ?? []) sources.push(source);
  }
  return Object.freeze({
    plans: Object.freeze(plans),
    mobResources: Object.freeze([...mobResources.values()]),
    entries: Object.freeze(entries),
    sources: Object.freeze([...new Set(sources)]),
  });
}
