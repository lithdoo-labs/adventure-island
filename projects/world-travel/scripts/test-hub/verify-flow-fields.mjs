/** Source/content regression: verify the shipped roots, not only executable freshness. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {refreshFlowField,FLOW_FIELD_COUNTS} from './refresh-flow-fields.mjs';
import {connectHubField,BASELINE_SHA} from './build.mjs';
import {collectRenderResources} from '../../../../msc/components/ms-field/src/render-preparation.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
export async function verifyFlowFields(payload){
 const bytes=await readFile('.work/m87-dr07/final-v2/staging/installation-bundle.json');assert.equal(sha(bytes),BASELINE_SHA);
 const base=JSON.parse(bytes),old=new Map(base.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>{const f=decode(e);return [f.mapId,f];}));
 const fields=new Map(payload.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>{const f=decode(e);return [f.mapId,f];}));
 const route=JSON.parse(await readFile('content/test-hub/routes.json')),ids=new Set(fields.keys()),maps=[];let legacyFlow1=0;
 for(const [id,previous]of old){
  const current=fields.get(id);assert.deepEqual(current.mobPlan,previous.mobPlan);assert.deepEqual(current.npcPlan,previous.npcPlan);
  if(Object.hasOwn(FLOW_FIELD_COUNTS,id)){
   assert.deepEqual(current,connectHubField(await refreshFlowField(previous),route,ids),'stale generated flow field '+id);
   const nodes=current.root.children.filter(n=>n.data?.source?.policy==='obj-flow-reference-v1');assert.equal(nodes.length,FLOW_FIELD_COUNTS[id]);
   maps.push({mapId:id,previousFieldHash:previous.hash,fieldHash:current.hash,objects:nodes.map(n=>({key:n.key,source:n.data.source,layout:n.data.layout,frames:n.data.frames.map(f=>f.frame)}))});
  }else assert.deepEqual(current.root,previous.root,'unrelated static map changed '+id);
  for(const node of previous.root.children.filter(n=>n.data?.source?.flow===1)){
   const actual=current.root.children.find(n=>n.key===node.key);assert.ok(actual);
   // Restored paint units consume ranks; all legacy content/anchors/order keys
   // remain exact. The rebuilt WorldDepthPlan independently validates ordering.
   assert.deepEqual({...actual,attrs:{...actual.attrs,'stack-rank':node.attrs['stack-rank']}},node,'legacy flow1 changed');legacyFlow1++;
  }
 }
 assert.equal(legacyFlow1,100);
 const oldResources=new Set(base.content.filter(e=>e.kind==='resource').map(e=>e.namespace+'/'+e.key));
 for(const d of collectRenderResources(fields.get('910000000')))oldResources.add(d.resource.namespace+'/'+d.resource.key);
 const added=payload.content.filter(e=>e.kind==='resource'&&e.namespace==='resource.Map'&&!oldResources.has(e.namespace+'/'+e.key));
 assert.equal(added.length,12);const addedBytes=added.reduce((n,e)=>n+Buffer.from(e.body,'base64').length,0);assert.equal(addedBytes,38397);
 assert.ok(added.every(e=>/^obj\/acc5\/aquaRoad\/fish\/[03]\/[0-5]$/u.test(e.key)));
 return {policy:'obj-flow-reference-v1',baselineSha256:BASELINE_SHA,legacyFlow1,unchangedStaticMaps:old.size-2,maps,
  addedPngs:added.map(e=>({key:e.key,sha256:sha(Buffer.from(e.body,'base64'))})),addedPngBytes:addedBytes};
}
