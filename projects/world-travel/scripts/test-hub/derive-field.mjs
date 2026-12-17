/** Derive the extra map/NPC permission from source; existing M87 maps are untouched. */
import assert from 'node:assert/strict';
import {readFile,writeFile,cp,mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {projectionHash as hash} from '../../../../src/content/identity/hash.mjs';
import {buildCanonicalAdventureFieldPlanContent} from '../pwa/read-adventure-field-plan.mjs';
import {prepareSkillMap} from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import {npcClipBounds,npcResourceId,validateNpcMapPlan} from '../../systems/adventure-map/npc/npc-plan.mjs';
import {upgradeNpcField} from '../m87/derive-content.mjs';
import {readReviewedBaseline} from './reviewed-baseline.mjs';
import {createStaticFieldState} from '../../../../src/presentation/components/ms-field/src/field-state.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourceBytes=await readFile('content/test-hub/free-market-source.json'),source=JSON.parse(sourceBytes);
const base=await readReviewedBaseline(),decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
const old=base.content.filter(e=>e.namespace==='struct.AdventureNpcMapPlan').map(decode),reference=old.find(p=>p.mapId==='222000000');
const oldTemplates=new Map(old.flatMap(p=>p.templates.map(t=>[t.templateId,t])));
const mobPlan=await prepareSkillMap(JSON.parse(await readFile('content/test-hub/free-market-mob-plan.json')));
const route=JSON.parse(await readFile('content/test-hub/routes.json'));
const x=520+route.spawn.offsetX,anchorY=1+route.spawn.offsetY;
const floor=mobPlan.footholdCollisionPlan.segments.filter(f=>f.x2>f.x1&&x>=f.x1&&x<=f.x2)
 .map(f=>({f,y:f.y1+(x-f.x1)*(f.y2-f.y1)/(f.x2-f.x1)})).filter(f=>f.y>=anchorY&&f.y-anchorY<80).sort((a,b)=>a.y-b.y)[0];
assert.ok(floor,'spawn support');
const state=createStaticFieldState({mapId:source.mapId,player:{worldX:x,worldY:Math.trunc(floor.y),layer:floor.f.layer,zM:floor.f.platform}});
const back=JSON.parse(await readFile('content/test-hub/back-layout.json'));
await mkdir('.work/test-hub',{recursive:true});const gameRoot=await mkdtemp(resolve('.work/test-hub/projection-'));
await cp('content/[FSDB]adventure',join(gameRoot,'content/[FSDB]adventure'),{recursive:true});
await writeFile(join(gameRoot,'content/[FSDB]adventure/[group]map.Back/map.910000000.jsonl'),back.derivedBackRows.map(r=>JSON.stringify(r)).join('\n')+'\n');
const objectPath='content/[FSDB]adventure/[group]map.Obj/map.910000000.jsonl';
const objects=(await readFile(objectPath,'utf8')).split('\n').filter(Boolean).map(JSON.parse);
for(const i of route.removedEntranceObjects){const o=objects[i];assert.ok(
 i===38?o.oS==='acc1'&&o.l0==='grassySoil'&&o.l1==='market'&&o.l2==='55'
 :o.oS==='signboard'&&o.l0==='market'&&o.l1==='potal0','out00 decoration source');}
await writeFile(join(gameRoot,objectPath),objects.filter((_,i)=>!route.removedEntranceObjects.includes(i)).map(r=>JSON.stringify(r)).join('\n')+'\n');
const built=await buildCanonicalAdventureFieldPlanContent({gameRoot,repoRoot:gameRoot,mapId:source.mapId,mobPlan,fieldState:state});
const field=structuredClone(built.plan),clip=frames=>({frames,durationMs:frames.reduce((s,f)=>s+f.delayMs,0),bounds:npcClipBounds(frames)});
field.mobPlan=mobPlan;
// The five left-hand portraits are NPCs, including their frames and nameplates.
// Keep the original life indices for the remaining NPCs in both products.
const portraits=new Set(['9310070','9310071','9310072','9310073','9310074']);
const retained=source.placements.filter(p=>!portraits.has(p.fields.id));
const retainedIds=new Set(retained.map(p=>p.fields.id));
const templates=source.templates.filter(t=>retainedIds.has(t.templateId)).map(t=>{
 if(oldTemplates.has(t.templateId))return oldTemplates.get(t.templateId);
 const frames=t.stand.map(({rgbaSha256,...f})=>({...f,delayMs:f.sourceDelay===null?180:Number(f.sourceDelay),
  delayProvenance:f.sourceDelay===null?'PRODUCT-DECISION:180':typeof f.sourceDelay==='string'?'SOURCE_DECIMAL_STRING':'SOURCE_INTEGER'}));
 const info=t.properties.info??{},screen=info.MapleTV?{...reference.templates.find(t=>t.screenPlan).screenPlan,
  mediaOffset:[Number(info.MapleTVadX),Number(info.MapleTVadY)+180],bannerOffset:[Number(info.MapleTVmsgX),Number(info.MapleTVmsgY)+90]}:null;
 return {templateId:t.templateId,sourceStamp:hash(t),bodyClip:clip(frames),
  namePlan:{sourceName:t.name?.name||null,sourceFunc:t.name?.func||null,hideName:info.hideName===1,fontPolicy:'m87-local-cjk-v1',sizePx:12,color:'#ffff00',backgroundAlpha:160,maxCanvas:{width:512,height:64}},
  screenPlan:screen,floatPolicy:info.float?'NO_PROCEDURAL_FLOAT':'GIVEN_FLOOR'};
});
const placements=retained.map(p=>{const f=p.fields,fh=field.footholdCollisionPlan.segments.find(s=>s.id===f.fh);assert.ok(fh&&fh.x2>fh.x1);
 const x=Math.max(fh.x1,Math.min(fh.x2,f.x));return {placementId:`npc:${source.mapId}:life:${p.sourceIndex}`,templateId:f.id,
  sourceIndex:p.sourceIndex,sourceOrder:p.sourceOrder,hidden:f.hide===1,hiddenReason:f.hide===1?'SOURCE_HIDE_1':null,
  worldX:Math.trunc(x)||0,worldY:Math.trunc(fh.y1+(x-fh.x1)*(fh.y2-fh.y1)/(fh.x2-fh.x1))||0,
  layer:fh.layer,platform:fh.platform,flipX:f.f===1,sourcePath:`Map.wz:Map/Map9/${source.mapId}.img/life/${p.sourceIndex}`};});
const frames=templates.flatMap(t=>[...t.bodyClip.frames,...Object.values(reference.markerClips).flatMap(c=>c.frames),...(t.screenPlan?[...t.screenPlan.media.frames,t.screenPlan.banner]:[])]);
const manifest=[...new Map(frames.map(f=>[npcResourceId(f.resource),{...f.resource,width:f.width,height:f.height}])).values()].sort((a,b)=>npcResourceId(a)<npcResourceId(b)?-1:1);
const npc={formatVersion:1,mapId:source.mapId,policyId:reference.policyId,policyStamp:reference.policyStamp,
 sourceStamp:hash(source),adoptionStamp:hash({source:sha(sourceBytes),adoption:source.adoption}),displayConfigStamp:reference.displayConfigStamp,
 source:{mapVersion:field.mapEnvironment.source.contentVersion,footholdHash:field.footholdCollisionPlan.hash,placementVersion:hash(source.placements)},
 placements,templates,markerClips:reference.markerClips,resourceManifest:manifest,demo:null};npc.compatibilityStamp=hash(npc);validateNpcMapPlan(npc);
// Removing out00 includes its pv visual and static-depth membership, without renumbering source rows.
const removedKeys=new Set(field.root.children.filter(n=>n.tag==='ms-portal-visual'&&n.data.provenance.sourceOrder===37).map(n=>n.key));
assert.equal(removedKeys.size,1);field.root.children=field.root.children.filter(n=>!removedKeys.has(n.key));
field.worldDepthPlan.staticUnits=field.worldDepthPlan.staticUnits.filter(u=>!removedKeys.has(u.planKey));
field.portalLogicalIndex.entries=field.portalLogicalIndex.entries.filter(p=>!route.removedPortals.includes(p.name));
field.mapProjectionHash=hash({source:field.mapProjectionHash,removed:[...removedKeys],root:field.root});field.worldDepthPlan.staticProjectionHash=field.mapProjectionHash;
field.hash=hash({source:field.hash,root:field.root,depth:field.worldDepthPlan});
const upgraded=upgradeNpcField(field,npc).field;
for(const [path,value] of [['free-market-plan.json',npc],['free-market-field.json',upgraded]])await writeFile('content/test-hub/'+path,JSON.stringify(value,null,2)+'\n');
const admission={schemaVersion:1,sourceSha256:sha(sourceBytes),npcPlanSha256:sha(await readFile('content/test-hub/free-market-plan.json')),
 mobPlanSha256:sha(await readFile('content/test-hub/free-market-mob-plan.json')),fieldSha256:sha(await readFile('content/test-hub/free-market-field.json')),
 backLayoutSha256:sha(await readFile('content/test-hub/back-layout.json')),routesSha256:sha(await readFile('content/test-hub/routes.json')),
 mobStamp:mobPlan.compatibilityStamp,npcStamp:npc.compatibilityStamp};
await writeFile('content/test-hub/admission.json',JSON.stringify(admission,null,2)+'\n');
console.log(JSON.stringify({spawn:state.player,npcs:placements.length,templates:templates.length,images:manifest.length,rgba:manifest.reduce((s,r)=>s+4*r.width*r.height,0),admission}));
