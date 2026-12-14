import { prepareSkillField } from '../combat/mob/mob-skill-content.mjs';
import { prepareNpcFieldPlan } from '../npc/npc-field-plan.mjs';
export async function prepareAdventureField(field,content,signal){
  const prepared=await prepareSkillField(field,content,signal);
  if(field.npcCapability===undefined&&field.npcPlan===undefined&&field.worldDepthPlan?.formatVersion!==2)return prepared;
  const {value}=await content.record('adventure','struct.AdventureNpcMapPlan','map'+field.mapId,{signal});
  return prepareNpcFieldPlan(prepared,value);
}
