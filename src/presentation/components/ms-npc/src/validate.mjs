/** Closed component contract: exact reviewed content, not a resource-path pattern. */
import { NPC_RENDER_CATALOG } from './render-catalog.mjs';
export class NpcRenderInputError extends TypeError {constructor(message){super(message);this.code='INPUT_INVALID';}}
const npcCheckedData=new WeakSet(),npcCollectedResources=new WeakMap();
function npcAssert(ok,message){if(!ok)throw new NpcRenderInputError(message);}
function npcKeys(v,keys){npcAssert(v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))
  &&Object.keys(v).sort().join() === [...keys].sort().join(),'NPC closed record');}
function npcSortJson(v){
  if(v===null||['string','number','boolean'].includes(typeof v))return v;
  if(Array.isArray(v))return v.map(npcSortJson);
  npcAssert(v&&typeof v==='object','NPC non-JSON content');return Object.fromEntries(Object.keys(v).sort().map(k=>[k,npcSortJson(v[k])]));
}
function npcCanonical(v){return JSON.stringify(npcSortJson(v));}
function npcEqual(a,b){npcAssert(npcCanonical(a)===npcCanonical(b),'NPC unreviewed content');}
function npcInteger(v,min=0,max=Number.MAX_SAFE_INTEGER){npcAssert(Number.isSafeInteger(v)&&v>=min&&v<=max,'NPC integer range');}
function npcFreeze(v){if(v&&typeof v==='object'){Object.values(v).forEach(npcFreeze);Object.freeze(v);}return v;}
export function validateNpcData(data) {
  if(npcCheckedData.has(data))return data;
  npcKeys(data,['formatVersion','presentation','planStamp','policyStamp','templateId','bodyClip','namePlan','markerClips','screenPlan']);
  npcAssert(data.formatVersion===1,'NPC format');npcKeys(data.presentation,['sceneEpoch','bodyKey']);npcInteger(data.presentation.sceneEpoch);
  npcAssert(typeof data.presentation.bodyKey==='string'&&new RegExp(`^npc:e${data.presentation.sceneEpoch}:v[1-9][0-9]*:body$`).test(data.presentation.bodyKey),'NPC body identity');
  const plan=NPC_RENDER_CATALOG.plans[data.planStamp],t=NPC_RENDER_CATALOG.templates[data.templateId];
  npcAssert(plan&&t&&plan.templates.includes(data.templateId)&&data.policyStamp===plan.policyStamp,'NPC source/plan/template');
  npcAssert(typeof data.bodyClip?.flipX==='boolean','NPC flip');
  npcEqual(data.bodyClip,{...t.bodyClip,flipX:data.bodyClip.flipX});
  npcEqual(data.namePlan,{...t.namePlan,demoSuffix:plan.demo&&data.templateId==='2071000'?plan.demo.nameSuffix:null});
  npcEqual(data.markerClips,NPC_RENDER_CATALOG.markerClips);npcEqual(data.screenPlan,t.screenPlan);
  npcAssert(new TextEncoder().encode(JSON.stringify(data)).length<=262144,'NPC data budget');
  npcAssert(collectNpcResources(data).length<=256,'NPC component resource budget');
  npcFreeze(data);npcCheckedData.add(data);return data;
}
export function collectNpcResources(data) {
  if(npcCollectedResources.has(data))return npcCollectedResources.get(data);
  const frames=[...data.bodyClip.frames,...Object.values(data.markerClips).flatMap(c=>c.frames),
    ...(data.screenPlan?[...data.screenPlan.media.frames,data.screenPlan.banner]:[])];
  const resources=[...new Map(frames.map(f=>[`${f.resource.namespace}/${f.resource.key}`,{resource:f.resource,width:f.width,height:f.height,mime:'image/png'}])).values()];
  npcCollectedResources.set(data,resources);return resources;
}
export function npcClipFrame(clip,phase) {
  npcInteger(phase,0,clip.durationMs-1);let end=0;
  for(let i=0;i<clip.frames.length;i++){end+=clip.frames[i].delayMs;if(phase<end)return i;}
  throw new NpcRenderInputError('NPC clip phase');
}
export function validateNpcAttrs(attrs,data) {
  validateNpcData(data);npcKeys(attrs,['visual-state']);npcAssert(typeof attrs['visual-state']==='string'&&new TextEncoder().encode(attrs['visual-state']).length<=512,'NPC visual-state budget');
  let s;try{s=JSON.parse(attrs['visual-state']);}catch{throw new NpcRenderInputError('NPC state JSON');}
  npcKeys(s,['sequence','bodyPhaseMs','bodyFrame','markerSemantic','markerPhaseMs','markerFrame','mediaPhaseMs','mediaFrame']);npcInteger(s.sequence);
  npcAssert(s.bodyFrame===npcClipFrame(data.bodyClip,s.bodyPhaseMs),'NPC body selection');
  npcAssert(['none','available','in-progress','ready'].includes(s.markerSemantic),'NPC marker semantic');
  if(s.markerSemantic==='none')npcAssert(s.markerPhaseMs===0&&s.markerFrame===null,'NPC none marker');
  else npcAssert(s.markerFrame===npcClipFrame(data.markerClips[s.markerSemantic],s.markerPhaseMs),'NPC marker selection');
  if(data.screenPlan)npcAssert(s.mediaFrame===npcClipFrame(data.screenPlan.media,s.mediaPhaseMs),'NPC media selection');
  else npcAssert(s.mediaPhaseMs===null&&s.mediaFrame===null,'NPC no-media state');
  return npcFreeze(s);
}
export function npcMapTask(data) {
  validateNpcData(data);const p=NPC_RENDER_CATALOG.plans[data.planStamp];
  return {id:'npc-resources',mapId:p.mapId,planStamp:data.planStamp,sceneEpoch:data.presentation.sceneEpoch,
    resources:p.resources.map(({namespace,key,contentVersion,width,height})=>({resource:{namespace,key,contentVersion},width,height,mime:'image/png'}))};
}
