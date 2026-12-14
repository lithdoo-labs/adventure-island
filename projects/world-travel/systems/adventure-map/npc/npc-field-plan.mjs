/** Explicit M87 capability gate; legacy package validation is unchanged. */
import { validateFieldPlan } from '../map/field-plan-model.mjs';
import { validateNpcMapPlan, prepareNpcMapPlan, npcWorldOrderKey, NPC_POLICY } from './npc-plan.mjs';
import { record, requireMob as need } from '../combat/mob/mob-contract.mjs';
import { canonicalJson } from '../../../../../src/content/identity/canonical-json.mjs';
import { compareWorldOrder } from '../../../../../src/content/map/world-order.mjs';
import { prepareSkillMap } from '../combat/mob/mob-skill-content.mjs';

export async function prepareNpcFieldPlan(field,independentPlan) {
  const prepared={...field,npcPlan:await prepareNpcMapPlan(field.npcPlan),mobPlan:await prepareSkillMap(field.mobPlan)};
  return validateNpcFieldPlan(prepared,await prepareNpcMapPlan(independentPlan));
}

export function validateNpcFieldPlan(field, independentPlan) {
  need(field?.npcCapability===NPC_POLICY&&field?.worldDepthPlan?.formatVersion===2,'NPC capability/plan/depth must appear together');
  const plan=validateNpcMapPlan(field.npcPlan);
  need(independentPlan&&canonicalJson(plan)===canonicalJson(validateNpcMapPlan(independentPlan)),'NPC embedded/independent plan mismatch');
  need(plan.mapId===field.mapId&&plan.source.footholdHash===field.footholdCollisionPlan.hash
    &&plan.source.mapVersion===field.mapEnvironment.source.contentVersion,'NPC Field source mismatch');
  const {npcCompatibilityStamp,npcOrderKeys,...legacyDepth}=field.worldDepthPlan;
  need(npcCompatibilityStamp===plan.compatibilityStamp,'NPC depth compatibility');
  const visible=plan.placements.filter(p=>!p.hidden);
  record(npcOrderKeys,visible.map(p=>p.placementId));
  for(const p of visible) {
    const key=npcWorldOrderKey(p);need(canonicalJson(key)===canonicalJson(npcOrderKeys[p.placementId]),'NPC depth key mismatch');
    for(const u of field.worldDepthPlan.staticUnits)need(!(compareWorldOrder(u.firstOrderKey,key)<0&&compareWorldOrder(key,u.lastOrderKey)<0),'NPC unsplit static interval');
  }
  need(field.mobPlan.formatVersion===5,'NPC requires accepted M86 v5');
  // Validates all old player/Mob/terrain/portal contracts against the newly split tree.
  const {npcCapability,npcPlan,...legacyField}=field;
  validateFieldPlan({...legacyField,worldDepthPlan:{...legacyDepth,formatVersion:1}});
  return field;
}
