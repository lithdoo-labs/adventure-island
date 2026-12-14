/** Final-byte NPC increment over pinned, byte-identical M86 world/combat envelopes. */
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { collectRenderResources } from '../../../../src/presentation/components/ms-field/src/render-preparation.mjs';
import { RenderResourceService,RENDER_RESOURCE_DEFAULTS } from '../../../../src/presentation/components/ms-field/src/render-resource-service.mjs';
import { npcBodyData } from '../../systems/adventure-map/npc/npc-projection.mjs';
import { createNpcRuntime,captureNpcSnapshot } from '../../systems/adventure-map/npc/npc-runtime-state.mjs';
import { validateNpcData } from '../../../../src/presentation/components/ms-npc/src/validate.mjs';
import { reserveNpcTasks,declareNpcTarget,releaseNpcTasks } from '../../../../src/presentation/components/ms-npc/src/admission.mjs';
import { assertInstallationBudget } from '../pwa/assert-installation-budget.mjs';
const directory=process.argv[2]??'.work/m87-dr07/final-v1',sha=b=>createHash('sha256').update(b).digest('hex'),decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
const oldBytes=await readFile('.work/m8.6-dr07/audit-cXHyo6/staging/installation-bundle.json'),base=JSON.parse(oldBytes);
assert.equal(sha(oldBytes),'2eb372957727aea5b4cc03cc61c2d14cafb5d772bea157ca472dbe8b7e374567');
const budgetBytes=await readFile('.work/m8.6-dr07/audit-cXHyo6/M8.6-DR07-FINAL.json');
assert.equal(sha(budgetBytes),'b87e38fe8681031c5e520b8f982c8720d9cdf16012070091a8e29974bfa7ab38');
const baseline=JSON.parse(budgetBytes),finalBytes=await readFile(join(directory,'staging/installation-bundle.json')),payload=JSON.parse(finalBytes);
const installation=JSON.parse(await readFile(join(directory,'installation.json')));assert.equal(sha(finalBytes),installation.sha256);
const installationBudget=assertInstallationBudget(payload),id=e=>e.namespace+'/'+e.key,index=new Map(payload.content.map(e=>[id(e),e]));
let inherited=0;
for(const e of base.content)if(!['struct.AdventureFieldPlan','resource.Presentation'].includes(e.namespace)){assert.deepEqual(index.get(id(e)),e);inherited++;}
const oldFields=new Map(base.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>{const f=decode(e);return [f.mapId,f];}));
const fields=payload.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(decode).sort((a,b)=>a.mapId<b.mapId?-1:1);
const imageIndex=new Map();for(const e of payload.content.filter(e=>e.mime==='image/png')){
  const b=Buffer.from(e.body,'base64');assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  imageIndex.set(id(e),{resource:{namespace:e.namespace,key:e.key,contentVersion:'sha256:'+sha(b)},width:b.readUInt32BE(16),height:b.readUInt32BE(20),raw:b.length,body:e.body});}
const measure=set=>{let rgba=0,raw=0;for(const key of set){const i=imageIndex.get(key);assert.ok(i,key);rgba+=4*i.width*i.height;raw+=i.raw;}return {images:set.size,rgba,raw};};
const union=(a,b)=>new Set([...a,...b]),player=new Set(payload.content.filter(e=>e.mime==='image/png'&&['resource.Skill','resource.Effect'].includes(e.namespace)).map(id));
for(const e of payload.content.filter(e=>e.namespace==='struct.AdventureAvatarPlan'))for(const d of collectRenderResources(decode(e)))player.add(id(d.resource));
const baseRows=new Map(baseline.maps.map(m=>[m.mapId,m])),maps=[],sets=[];
function canvasFact(p,ratio){let canvases=0,rgba=0,scratch=0;const rejections=[];
  for(const placement of p.placements.filter(p=>!p.hidden)){
    const t=p.templates.find(t=>t.templateId===placement.templateId),dims=[['body',t.bodyClip.bounds.right-t.bodyClip.bounds.left,t.bodyClip.bounds.bottom-t.bodyClip.bounds.top]];
    const markers=Object.values(p.markerClips).map(c=>[c.bounds.right-c.bounds.left,c.bounds.bottom-c.bounds.top]).sort((a,b)=>b[0]*b[1]-a[0]*a[1]);dims.push(['marker',...markers[0]]);
    if(!t.namePlan.hideName&&t.namePlan.sourceName!==null)dims.push(['name',512,64]);
    if(t.screenPlan)dims.push(['media',t.screenPlan.media.bounds.right-t.screenPlan.media.bounds.left,t.screenPlan.media.bounds.bottom-t.screenPlan.media.bounds.top],['banner',t.screenPlan.banner.width,t.screenPlan.banner.height]);
    let sample=0;
    for(const [layer,w,h] of dims){const width=Math.round(Math.ceil(w)*ratio),height=Math.round(Math.ceil(h)*ratio);
      if(width>2048||height>2048||width*height>4194304)rejections.push({placementId:placement.placementId,layer,width,height,code:'RESOURCE_LIMIT'});
      canvases++;rgba+=4*width*height;sample+=4*Math.max(300*150,width*height);}
    scratch=Math.max(scratch,sample);
  }
  return {ratio,canvases,retained:rgba,preparation:rgba*2+scratch,scratch,rejections};
}
for(const field of fields){
  const old=oldFields.get(field.mapId),m=baseRows.get(field.mapId),p=field.npcPlan;assert.deepEqual(field.mobPlan,old.mobPlan);
  assert.equal(field.root.children.length,old.root.children.length);
  for(let i=0;i<old.root.children.length;i++){
    const a=field.root.children[i],b=old.root.children[i];assert.deepEqual({...a,attrs:{...a.attrs,'stack-rank':'same'}},{...b,attrs:{...b.attrs,'stack-rank':'same'}});
  }
  const npc=new Set(p.resourceManifest.map(r=>{const img=imageIndex.get(id(r));assert.ok(img);assert.equal(img.resource.contentVersion,r.contentVersion);assert.equal(img.width,r.width);assert.equal(img.height,r.height);return id(r);}));
  const prior=new Set(player);
  for(const d of collectRenderResources({...field,npcPlan:null}))prior.add(id(d.resource));
  for(const r of field.mobPlan.preparedImages)prior.add(id(r));
  assert.deepEqual(measure(prior),m.scene,'reconstructed M86 resource closure '+field.mapId);
  const full=union(prior,npc),visible=p.placements.filter(p=>!p.hidden);let dataBytes=0,maxDataBytes=0;
  for(const placement of visible){const data=npcBodyData(p,placement,{sceneEpoch:Number.MAX_SAFE_INTEGER,bodyKey:'npc:e9007199254740991:v9007199254740991:body'});validateNpcData(data);
    const bytes=Buffer.byteLength(JSON.stringify(data));assert.ok(bytes<=262144);dataBytes+=bytes+256;maxDataBytes=Math.max(maxDataBytes,bytes);}
  const images=measure(npc),scene=measure(full);assert.ok(images.images<=384&&images.rgba<=48*1024*1024);assert.ok(scene.rgba<=RENDER_RESOURCE_DEFAULTS.maxDecodedBytes&&scene.raw<=RENDER_RESOURCE_DEFAULTS.maxRawBytes);
  const dynamic=m.render.dynamics+visible.length;assert.ok(dynamic<=1024);let capacity=4;while(capacity<dynamic)capacity*=2;
  const rank=(capacity+1)*(field.worldDepthPlan.staticUnits.length+1)-1;assert.ok(rank<=2147483646);
  const canvas=[1,2,4].map((ratio,i)=>{const n=canvasFact(p,ratio),old=m.canvas[i];return {...n,canvases:old.canvases+n.canvases,
    retained:old.retained+n.retained,preparation:old.preparation+n.preparation,scratch:old.scratch+n.scratch,
    rejections:[...old.rejections,...n.rejections]};});assert.equal(canvas[0].rejections.length,0);
  const snapshotBytes=Buffer.byteLength(JSON.stringify(captureNpcSnapshot(p,createNpcRuntime(p))))+16384+visible.length*256;
  maps.push({mapId:field.mapId,npc:images,scene,visible:visible.length,npcDataBytes:dataBytes,maxNpcDataBytes:maxDataBytes,
    renderNodes:m.render.renderNodes+2*visible.length,dataBytes:m.render.dataBytes+dataBytes+512,dynamics:dynamic,rank,
    npcSnapshotUpperBytes:snapshotBytes,npcPlanBytes:Buffer.byteLength(JSON.stringify(p)),canvas});sets.push({npc,full,p});
}
assert.equal(maps.length,122);const columns=baseline.pairColumns,pairs=[];let peak=null,peakNpc=null;
for(let i=0;i<maps.length;i++)for(let j=i;j<maps.length;j++){
  const a=maps[i],b=maps[j],s=sets[i],t=sets[j],npc=measure(union(s.npc,t.npc)),scene=measure(union(s.full,t.full));
  assert.ok(npc.images<=512&&npc.rgba<=64*1024*1024);assert.ok(scene.rgba<=268435456&&scene.raw<=67108864);
  const old=baseline.pairs.find(row=>row[0]===a.mapId&&row[1]===b.mapId);assert.ok(old);assert.equal(scene.rgba,old[columns.indexOf('rgba')]+npc.rgba);
  const client={},source={},target={},task=(p,epoch)=>({id:'npc-resources',mapId:p.mapId,sceneEpoch:epoch,planStamp:p.compatibilityStamp,
    resources:p.resourceManifest.map(({namespace,key,contentVersion,width,height})=>({resource:{namespace,key,contentVersion},width,height}))});
  reserveNpcTasks(client,source,[task(s.p,0)],a.mapId);
  if(i!==j){const cancel=declareNpcTarget(client,source,task(t.p,1));reserveNpcTasks(client,target,[task(t.p,1)],b.mapId);releaseNpcTasks(client,target);cancel();}releaseNpcTasks(client,source);
  const row={a:a.mapId,b:b.mapId,scene,npc,renderNodes:a.renderNodes+b.renderNodes,dataBytes:a.dataBytes+b.dataBytes,
    skillImages:old[columns.indexOf('skillImages')],skillRgba:old[columns.indexOf('skillRGBA')],
    canvas:a.canvas.map((c,k)=>({ratio:c.ratio,canvases:c.canvases+b.canvas[k].canvases,retained:c.retained+b.canvas[k].retained,
      preparation:c.preparation+b.canvas[k].preparation,scratch:c.scratch+b.canvas[k].scratch,rejected:Boolean(c.rejections.length||b.canvas[k].rejections.length)}))};
  assert.ok(row.skillImages<=320&&row.skillRgba<=32*1024*1024);pairs.push(row);
  if(!peak||scene.rgba>peak.scene.rgba)peak={i,j,...row};if(!peakNpc||npc.rgba>peakNpc.npc.rgba)peakNpc=row;
}
assert.equal(pairs.length,7503);
async function probe(){let reads=0;const service=new RenderResourceService({resource:async(_,ns,key)=>{reads++;const img=imageIndex.get(ns+'/'+key);return {bytes:Buffer.from(img.body,'base64'),contentVersion:img.resource.contentVersion,mime:'image/png'};}});
  const open=set=>[...set].map(key=>{const i=imageIndex.get(key);return service.acquire(i.resource,{width:i.width,height:i.height,exactSize:true,decodeBitmap:async()=>({width:i.width,height:i.height,close(){}})});});
  const a=open(sets[peak.i].full);await Promise.all(a.map(l=>l.ready));const b=open(sets[peak.j].full);await Promise.all(b.map(l=>l.ready));
  assert.equal(service.bytes,peak.scene.rgba);const cold={reads,decodes:service.decodes,bytes:service.bytes};
  b.forEach(l=>l.release());const hot=open(sets[peak.j].full);await Promise.all(hot.map(l=>l.ready));assert.equal(reads,cold.reads);assert.equal(service.decodes,cold.decodes);
  [...a,...hot].forEach(l=>l.release());service.configure({idleTtlMs:0});assert.equal(service.diagnostics().refs,0);assert.equal(service.bytes,0);
  // Isolated service limit probe: do not change production/default or skill-domain budgets.
  service.configure({idleTtlMs:60000,maxDecodedBytes:measure(sets[peak.i].full).rgba});const source=open(sets[peak.i].full);await Promise.all(source.map(l=>l.ready));
  const rejected=open(sets[peak.j].full),results=await Promise.allSettled(rejected.map(l=>l.ready));assert.ok(results.some(r=>r.status==='rejected'&&r.reason.code==='RESOURCE_LIMIT'));rejected.forEach(l=>l.release());
  assert.ok(source.every(l=>l.bitmap));service.configure({maxDecodedBytes:268435456});const recovery=open(sets[peak.j].full);await Promise.all(recovery.map(l=>l.ready));
  [...source,...recovery].forEach(l=>l.release());service.configure({idleTtlMs:0});assert.equal(service.diagnostics().refs,0);
  return {kind:'header-size accounting decoder; actual browser decode is installer evidence',cold,hotZeroReadDecode:true,releaseRefs:0,globalRejectionPreservesSource:true,recovery:true};
}
const resourceProbe=await probe();const report={schemaVersion:1,bundleId:payload.bundleId,sha256:installation.sha256,installationBudget,
  m86BudgetSha256:sha(budgetBytes),inheritedNonFieldNonScriptEntries:inherited,versions:{npc:1,depth:2,mob:5,skill:2,player:3},
  resourceProbe,fontRasterBoundPerFrame:{entries:256,bytes:8*1024*1024,sharedBetweenSourceAndTarget:true},
  npcInactiveCacheUpperBytes:[...maps].sort((a,b)=>(b.npcSnapshotUpperBytes+b.npcPlanBytes)-(a.npcSnapshotUpperBytes+a.npcPlanBytes)).slice(0,3).reduce((s,m)=>s+m.npcSnapshotUpperBytes+m.npcPlanBytes,0),
  canvasAccounting:'retained logical Canvas RGBA; conservative preparation includes 2x NPC surfaces and one sequential map-task sample scratch. Driver GPU/heap is not inferred. Higher-DPR refusals are retained.',
  peakScene:{a:peak.a,b:peak.b,...peak.scene},peakNpc,issues:[],maps,pairs};
await writeFile(join(directory,'costs.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({maps:maps.length,pairs:pairs.length,issues:0,peakScene:report.peakScene,installationBudget,resourceProbe}));
