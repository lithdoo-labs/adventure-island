/**
 * Browser-safe validation for the derived bootstrap AdventureFieldPlan record.
 */
import { validateFootholdCollisionPlan } from "../../../../../src/simulation/movement/foothold-collision-plan.mjs";
import { validateRopeCollisionPlan } from "../../../../../src/simulation/movement/rope-collision-plan.mjs";
import { validateMapEnvironment } from "../../../../../src/simulation/movement/map-environment.mjs";
import { validateMovementConfig } from "../avatar/movement-config.mjs";
import { validatePortalLogicalIndex } from "../portal/logic/portal-logical-index.mjs";
import { validateMapSimulationPlan } from "./map-simulation-plan.mjs";
import { validateWorldDepthPlan } from "../presentation/field/world-depth-plan.mjs";
import { UNCONTACTED_LAYER } from "../../../../../src/simulation/movement/movement-sim.mjs";
import { validateNpcMapPlan,NPC_POLICY } from '../npc/npc-plan.mjs';

export const FIELD_PLAN_NAMESPACE = "struct.AdventureFieldPlan";
export const FIELD_PLAN_KEY = "bootstrap";

function assertFiniteRect(value, label) {
  if (value === null || typeof value !== "object") {
    throw new TypeError(`${label} must be an object`);
  }
  for (const edge of ["left", "right", "top", "bottom"]) {
    if (!Number.isFinite(value[edge])) {
      throw new TypeError(`${label}.${edge} must be finite`);
    }
  }
}

export function validateFieldPlan(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("AdventureFieldPlan must be a plain object");
  }
  if (typeof value.mapId !== "string" || value.mapId.length === 0) {
    throw new TypeError("AdventureFieldPlan.mapId must be a non-empty string");
  }
  if (typeof value.hash !== "string" || !value.hash.startsWith("sha256:")) {
    throw new TypeError("AdventureFieldPlan.hash must be a sha256 content stamp");
  }
  if (typeof value.mapProjectionHash !== "string" || !value.mapProjectionHash.startsWith("sha256:")) {
    throw new TypeError("AdventureFieldPlan.mapProjectionHash must be a sha256 content stamp");
  }
  assertFiniteRect(value.effectiveBounds, "AdventureFieldPlan.effectiveBounds");
  assertFiniteRect(value.sourceBounds, "AdventureFieldPlan.sourceBounds");
  const root = value.root;
  if (root === null || typeof root !== "object" || typeof root.key !== "string" || root.tag !== "ms-scene-view") {
    throw new TypeError("AdventureFieldPlan.root must be an ms-scene-view RenderNode");
  }
  if (!Array.isArray(root.children) || root.children.length === 0) {
    throw new TypeError("AdventureFieldPlan.root must carry Paint Unit children");
  }
  const fieldState = value.fieldState;
  if (fieldState === null || typeof fieldState !== "object" || fieldState.mapId !== value.mapId) {
    throw new TypeError("AdventureFieldPlan.fieldState must describe the same mapId");
  }
  const player = fieldState.player;
  if (player === null || typeof player !== "object" || !Number.isFinite(player.worldX) || !Number.isFinite(player.worldY)) {
    throw new TypeError("AdventureFieldPlan.fieldState.player must carry world coordinates");
  }
  validateFootholdCollisionPlan(value.footholdCollisionPlan);
  validateRopeCollisionPlan(value.ropeCollisionPlan);
  validateMovementConfig(value.movementConfig);
  const mapEnvironment = validateMapEnvironment(value.mapEnvironment);
  if (mapEnvironment.mapId !== value.mapId) {
    throw new TypeError("AdventureFieldPlan.mapEnvironment must describe the same mapId");
  }
  validatePortalLogicalIndex(value.portalLogicalIndex, value.mapId);
  if (!Number.isInteger(value.sceneEpoch) || value.sceneEpoch < 0) {
    throw new TypeError("AdventureFieldPlan.sceneEpoch must be a non-negative integer");
  }
  if (value.mobPlan !== undefined || value.worldDepthPlan !== undefined) {
    const mob = validateMapSimulationPlan(value.mobPlan);
    if (mob.mapId !== value.mapId || mob.mapEnvironment.swim !== mapEnvironment.swim
      || mob.mapEnvironment.contentVersion !== mapEnvironment.source.contentVersion
      || mob.footholdCollisionPlan.hash !== value.footholdCollisionPlan.hash
      || ["left", "right", "top", "bottom"].some((key) => mob.worldBounds[key] !== value.sourceBounds[key])) {
      throw new TypeError("Mob plan does not match its FieldPlan");
    }
    const npc=value.npcPlan;
    if(value.npcCapability!==undefined||npc!==undefined||value.worldDepthPlan?.formatVersion===2){
      if(value.npcCapability!==NPC_POLICY||!npc||value.worldDepthPlan?.formatVersion!==2)throw new TypeError('NPC capability/plan/depth must appear together');
      validateNpcMapPlan(npc);if(npc.mapId!==value.mapId||npc.source.footholdHash!==value.footholdCollisionPlan.hash||npc.source.mapVersion!==value.mapEnvironment.source.contentVersion)throw new TypeError('NPC Field source mismatch');
    }
    validateWorldDepthPlan(value.worldDepthPlan, mob, { root, mapProjectionHash: value.mapProjectionHash,npcPlan:npc,
      playerPoints: [...value.footholdCollisionPlan.segments.map((s) => ({ layer: s.layer, zM: s.platform })),
        ...value.ropeCollisionPlan.segments.map((s) => ({ layer: s.page, zM: 0 })), value.fieldState.player,
        { layer: 0, zM: 0 }, { layer: UNCONTACTED_LAYER, zM: 0 }] });
  }
  return Object.freeze(value);
}
