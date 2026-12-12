/** All 123 maps / 7626 pairs from the final serialized hub installation. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {collectRenderResources} from '../../../../msc/components/ms-field/src/render-preparation.mjs';
import {assertInstallationBudget} from '../pwa/assert-installation-budget.mjs';
const path='dist/staging/adventure-island/installation-bundle.json',bytes=await readFile(path),p=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
const decode=e=>JSON.parse(Buffer.from(e.body,'base64')),id=e=>e.namespace+'/'+e.key;
const images=new Map(p.content.filter(e=>e.mime==='image/png').map(e=>{const b=Buffer.from(e.body,'base64');return [id(e),{width:b.readUInt32BE(16),height:b.readUInt32BE(20),raw:b.length,version:'sha256:'+sha(b)}];}));
const player=new Set(p.content.filter(e=>e.mime==='image/png'&&['resource.Skill','resource.Effect'].includes(e.namespace)).map(id));
for(const e of p.content.filter(e=>e.namespace==='struct.AdventureAvatarPlan'))for(const d of collectRenderResources(decode(e)))player.add(id(d.resource));
const fields=new Map(p.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>{const f=decode(e);return [f.mapId,f];}));assert.equal(fields.size,123);
const oldRecord=JSON.parse(await readFile('design/references/M8.7-DR07-PUBLICATION-COSTS-VERIFICATION.json'));
const oldCostPath='.work/m87-dr07/final-v2/costs.json',oldCostBytes=await readFile(oldCostPath);assert.equal(sha(oldCostBytes),oldRecord.artifacts[oldCostPath].sha256);
const previous=JSON.parse(oldCostBytes),oldPair=new Map(previous.pairs.map(r=>[[r.a,r.b].sort().join('/'),r]));
const m86Bytes=await readFile('.work/m8.6-dr07/audit-cXHyo6/M8.6-DR07-FINAL.json');assert.equal(sha(m86Bytes),previous.m86BudgetSha256);
const oldMap=new Map(JSON.parse(m86Bytes).maps.map(m=>[m.mapId,m]));
const baseBytes=await readFile('.work/m87-dr07/final-v2/staging/installation-bundle.json');assert.equal(sha(baseBytes),oldRecord.installation.sha256);
const oldFields=JSON.parse(baseBytes).content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(decode);
for(const f of oldFields)assert.deepEqual(fields.get(f.mapId).mobPlan,f.mobPlan,'existing combat plan changed');
const free=fields.get('910000000').mobPlan,village=fields.get('222000000').mobPlan;
for(const k of ['templates','placements','preparedImages','skillPreparationResources','playerStatusResources','attackPolicy','skillContentStamp','ordinaryPolicy'])assert.deepEqual(free[k],village[k],'empty hub combat envelope '+k);
const measure=set=>{let rgba=0,raw=0;for(const key of set){const i=images.get(key);assert.ok(i,key);rgba+=i.width*i.height*4;raw+=i.raw;}return {images:set.size,rgba,raw};};
const maps=[];for(const f of fields.values()){
 const whole=new Set(player),npc=new Set(f.npcPlan.resourceManifest.map(id));
 for(const r of [...collectRenderResources(f).map(d=>d.resource),...f.mobPlan.preparedImages]){assert.equal(images.get(id(r))?.version,r.contentVersion,id(r));whole.add(id(r));}
 const n=measure(npc),w=measure(whole),prior=oldMap.get(f.mapId==='910000000'?'222000000':f.mapId);assert.ok(n.images<=384&&n.rgba<=48*1024*1024);
 assert.ok(prior.manifest.images<=256&&prior.manifest.rgba<=32*1024*1024);assert.ok(prior.activeSkill.images<=256&&prior.activeSkill.rgba<=32*1024*1024);
 assert.ok(w.rgba<=256*1024*1024&&w.raw<=64*1024*1024);maps.push({mapId:f.mapId,whole,npc,scene:w,npcCost:n,skillManifest:prior.manifest,activeSkill:prior.activeSkill});
}
const pairs=[];let peak=null,peakNpc=null;for(let i=0;i<maps.length;i++)for(let j=i;j<maps.length;j++){
 const a=maps[i],b=maps[j],scene=measure(new Set([...a.whole,...b.whole])),npc=measure(new Set([...a.npc,...b.npc]));
 const key=[a.mapId,b.mapId].map(id=>id==='910000000'?'222000000':id).sort().join('/'),prior=oldPair.get(key);assert.ok(prior);
 const skill={images:prior.skillImages,rgba:prior.skillRgba,sourcePair:key};
 assert.ok(scene.rgba<=256*1024*1024&&scene.raw<=64*1024*1024);assert.ok(npc.images<=512&&npc.rgba<=64*1024*1024);assert.ok(skill.images<=320&&skill.rgba<=32*1024*1024);
 const row={a:a.mapId,b:b.mapId,scene,npc,skill};pairs.push(row);if(!peak||scene.rgba>peak.scene.rgba)peak=row;if(!peakNpc||npc.rgba>peakNpc.npc.rgba)peakNpc=row;
}assert.equal(pairs.length,7626);
const report={bundleId:p.bundleId,sha256:sha(bytes),fileBytes:bytes.length,installationBudget:assertInstallationBudget(p),maps:maps.map(({whole,npc,skill,...r})=>r),pairs,
 peakScene:peak,peakNpc,issues:[],skillAccounting:'Old skill envelopes inherited only after exact combat-plan equality; empty Free Market has the identical combat/resource envelope as empty 222000000, so its skill pairs reuse that exact audited domain. Scene and NPC costs are reconstructed from final PNGs.',canvas:'Existing M87 per-Canvas gates retained; new static 2493x340 Back is losslessly split into 1247x340 + 1246x340; exact reconstruction tested. Higher-DPR refusals retained.'};
await mkdir('.work/test-hub',{recursive:true});await writeFile('.work/test-hub/costs.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({maps:maps.length,pairs:pairs.length,peakScene:peak,installation:report.installationBudget,sha256:report.sha256}));
