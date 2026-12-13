/** Rebuild only the adopted flow=2 maps; keep accepted NPC/Mob contracts. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {buildCanonicalAdventureFieldPlanContent} from '../pwa/read-adventure-field-plan.mjs';
import {upgradeNpcField} from '../m87/derive-content.mjs';
import {OBJ_FLOW_POLICY} from '../../../../src/presentation/projection/map-adapter/obj-flow-geometry.mjs';
import {prepareSkillMap} from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
export const FLOW_FIELD_COUNTS=Object.freeze({'230010001':2,'230010200':3});
/** `gameRoot` selects where the map source is read from; the from-source pipeline passes its source view. */
export async function refreshFlowField(field,{gameRoot}={}){
  if(!Object.hasOwn(FLOW_FIELD_COUNTS,field.mapId))return field;
  const layout=field.root.children.find(n=>n.data?.layout?.viewportWidth)?.data.layout;
  assert.ok(layout,'accepted viewport required');
  const mobPlan=await prepareSkillMap(field.mobPlan);
  const root=gameRoot===undefined?{}:{gameRoot:resolve(gameRoot),repoRoot:resolve(gameRoot)};
  const rebuilt=await buildCanonicalAdventureFieldPlanContent({...root,mapId:field.mapId,mobPlan,fieldState:field.fieldState,
   viewport:{width:layout.viewportWidth,height:layout.viewportHeight}});
  const upgraded=upgradeNpcField(rebuilt.plan,field.npcPlan).field;
  const nodes=upgraded.root.children.filter(n=>n.tag==='ms-map-object'&&n.data.source?.policy===OBJ_FLOW_POLICY);
  assert.equal(nodes.length,FLOW_FIELD_COUNTS[field.mapId],'adopted flow placement count');
  assert.deepEqual(upgraded.mobPlan,field.mobPlan);assert.deepEqual(upgraded.npcPlan,field.npcPlan);
  return upgraded;
}
