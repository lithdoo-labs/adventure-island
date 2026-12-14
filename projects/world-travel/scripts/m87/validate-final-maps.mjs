import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { prepareAdventureField } from '../../systems/adventure-map/map/prepare-field-content.mjs';
import { createMapSession,MAP_SESSION_DEFAULT_CONFIG } from '../../systems/adventure-map/map/map-session.mjs';
import { applySceneEpochToRenderRoot } from '../../systems/adventure-map/presentation/field/portal-scene-epoch.mjs';
import { stepMobSimulation } from '../../systems/adventure-map/combat/mob/mob-simulation.mjs';
import { validateFieldTree } from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import { applyProjectionPatches } from '../../systems/adventure-map/presentation/render-node-patches.mjs';
const directory=process.argv[2]??'.work/m87-dr07/final-v1',bytes=await readFile(join(directory,'staging/installation-bundle.json'));
const installation=JSON.parse(await readFile(join(directory,'installation.json')));assert.equal(createHash('sha256').update(bytes).digest('hex'),installation.sha256);
const payload=JSON.parse(bytes),decode=e=>JSON.parse(Buffer.from(e.body,'base64')),index=new Map(payload.content.map(e=>[e.namespace+'/'+e.key,e]));
const content={record:async(_,ns,key)=>{assert.ok(index.has(ns+'/'+key));return {value:decode(index.get(ns+'/'+key))};}};
const fields=[];for(const e of payload.content.filter(e=>e.namespace==='struct.AdventureFieldPlan'))fields.push(await prepareAdventureField(decode(e),content));
assert.equal(fields.length,122);
async function enter(session,field,time){const epoch=session.nextEpoch(),seed=await session.prepareSkillSeed(field.mobPlan);
  const c=session.prepare(field,applySceneEpochToRenderRoot(field.root,epoch),field.fieldState.player,epoch,time,session.active?.runtime,
    {playerId:'player:adventure',playerSessionToken:'m87-final',sceneEpoch:epoch,contextRevision:0},seed);
  session.publish(c,root=>assert.equal(validateFieldTree(root).ok,true));return c;}
const rows=[];
for(const [i,field] of fields.entries()){
  const session=createMapSession(MAP_SESSION_DEFAULT_CONFIG),initial=await enter(session,field,0);
  const ticket=session.prepareBusiness(draft=>stepMobSimulation(draft));const r=ticket.prepareRender(field.fieldState.player,[],[]);
  const tree={...initial.renderRoot,children:applyProjectionPatches(initial.renderRoot.children,r.nodes)};
  ticket.publish(()=>assert.equal(validateFieldTree(tree).ok,true));
  const phase=session.active.npc.state,keys=Object.values(session.active.npc.bindings).map(b=>b.bodyKey);
  assert.equal(phase.placements.length,field.npcPlan.placements.filter(p=>!p.hidden).length);
  const target=fields[(i+1)%fields.length];await enter(session,target,20);const returning=await enter(session,field,40);
  assert.equal(returning.cacheResult,'restored');assert.equal(session.active.npc.cacheResult,'restored');assert.deepEqual(session.active.npc.state,phase);
  assert.ok(Object.values(session.active.npc.bindings).every(b=>!keys.includes(b.bodyKey)));
  session.close(60);assert.equal(session.diagnostics().cached.length,0);rows.push({mapId:field.mapId,visible:phase.placements.length,restored:true,freshVisuals:true});
}
// NPC sidecar missing/invalid never discards a valid Mob v5 cache entry.
const a=fields.find(f=>f.mapId==='222000000'),b=fields.find(f=>f.mapId==='200000000');
const {npcCapability,npcPlan,...old}=a,{npcCompatibilityStamp,npcOrderKeys,...depth}=a.worldDepthPlan;
const legacy={...old,worldDepthPlan:{...depth,formatVersion:1}},session=createMapSession(MAP_SESSION_DEFAULT_CONFIG);
await enter(session,legacy,0);const generation=session.active.runtime.instanceGeneration;await enter(session,b,20);await enter(session,a,40);
assert.equal(session.active.runtime.instanceGeneration,generation);assert.equal(session.active.npc.cacheResult,'absent');assert.equal(session.active.npc.state.demoPhaseMs,0);session.close(50);
const cacheSession=createMapSession(MAP_SESSION_DEFAULT_CONFIG);
for(let i=0;i<6;i++)await enter(cacheSession,fields[i],i*20);
assert.equal(cacheSession.diagnostics().cached.length,3);assert.ok(cacheSession.diagnostics().cached.every(e=>e.npc));
const oldKeys=cacheSession.diagnostics().cached.map(e=>e.mapId);await enter(cacheSession,fields[0],300200);assert.equal(cacheSession.active.npc.cacheResult,'absent');
assert.equal(cacheSession.diagnostics().cached.length,1);cacheSession.close(300220);
const report={bundleId:payload.bundleId,sha256:installation.sha256,entered:rows.length,ticked:rows.length,restored:rows.length,
  independentNpcMissPreservesMob:true,sharedCacheSlots:3,ttlMs:300000,lruEvictedMaps:oldKeys,ttlExpired:true,maps:rows};
await writeFile(join(directory,'maps.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,maps:undefined}));
