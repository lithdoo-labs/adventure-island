import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,cp,rm,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {Handler,assertClearance} from '../src/runtime.mjs';
import {loadGroundContent,createHeadlessResources} from '../src/adapters/exported-content.mjs';

const directory=resolve(process.env.LRSS_CONTENT_DIR??'.work/lrss-ground-v0');
const content=await loadGroundContent(directory);
const movement={walkSpeed:125,jumpSpeed:555,gravityAcc:2000,fallSpeed:670};
const start={x:-45,y:333};
async function create(t,options={},input=content){
  const h=await Handler.create(input,{movement,position:start,resources:createHeadlessResources(input),...options});
  t.after(()=>{if(h.avatar.state.active)h.close();});return h;
}
function ticks(h,n,resolver,intent={}){const events=[];for(let i=0;i<n;i++)events.push(...h.step(intent,resolver));return events;}
function gate(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const ready=()=>({release(){}});
const hit=()=>({effect:'hit'});
const portal='portal:222000000:row:6',returnPortal='portal:222000001:row:3';
async function depart(h){h.relocate({x:-508,y:244});return h.enterPortal(portal);}

function until(h,predicate,intent={},limit=1500){
  for(let n=0;n<limit;n++){if(predicate(h.avatar.state))return n;h.step(intent);}
  assert.fail('Movement condition not reached: '+JSON.stringify(h.avatar.state));
}
function walkTo(h,x){const right=h.avatar.state.movement.worldX<x;until(h,a=>right?a.movement.worldX>=x:a.movement.worldX<=x,right?{right:true}:{left:true});ticks(h,8);}
function syntheticClimbContent(overrides={}){
  const c=structuredClone(content),map=c.maps['222000000'];map.slots=[];
  map.footholds=[{id:1,layer:1,platform:0,x1:-100,y1:0,x2:100,y2:0,prev:0,next:0}];
  map.ropes=[{stableId:'rope:test:0',sourceOrder:0,id:1,x:0,y1:-100,y2:100,l:0,uf:0,page:4,...overrides}];return c;
}

test('source ropes and Avatar climbing clips support a natural village/well round trip without relocation',async t=>{
  const h=await create(t),avatar=h.avatar,life=h.map.state.mobs[0].id;
  assert.equal(h.map.definition.ropes[0].x,-3467);
  assert.equal(content.maps['222000001'].ropes[0].x,-51);
  walkTo(h,-610);h.step({jumpPressed:true});until(h,a=>a.movement.grounded);assert.ok(h.avatar.state.movement.worldY<290,'land on the source stepping ledge');
  h.step({jumpPressed:true,right:true});until(h,a=>a.movement.worldX>=-508,{right:true});ticks(h,8);
  until(h,a=>a.movement.grounded);assert.equal(h.avatar.state.movement.worldY,248);
  await h.enterPortal(portal);assert.equal(h.avatar.state.movement.ropeContact,null);
  until(h,a=>a.movement.mode==='climb'||a.movement.grounded,{left:true,up:true});
  if(h.avatar.state.movement.mode!=='climb'){
    walkTo(h,-51);h.step({jumpPressed:true,up:true});until(h,a=>a.movement.mode==='climb',{up:true});
  }
  assert.equal(h.avatar.state.movement.worldX,-51);
  ticks(h,20,undefined,{up:true});const moving=h.avatar.state;assert.equal(moving.action.name,'rope');
  ticks(h,20);assert.equal(h.avatar.state.movement.worldY,moving.movement.worldY);assert.deepEqual(h.avatar.state.action,moving.action);
  until(h,a=>a.movement.worldY<=-460,{up:true});await h.enterPortal(returnPortal);
  assert.equal(h.map.id,'222000000');assert.equal(h.avatar,avatar);assert.equal(h.map.state.mobs[0].id,life);
  assert.equal(h.avatar.state.continuity,2,'only the two Portal commits break continuity');assert.equal(h.avatar.state.movement.ropeContact,null);
  assert.equal(h.avatar.state.movement.velocityY,0);h.step();assert.notEqual(h.avatar.state.movement.mode,'climb');
});

test('ladder capture, opposite keys, idle/top hold and bottom release preserve tick and clip semantics',async t=>{
  const h=await create(t,{position:{x:0,y:0}},syntheticClimbContent({l:1}));h.step({up:true});
  assert.equal(h.avatar.state.action.name,'ladder');assert.equal(h.avatar.state.movement.layer,4);
  const grabbed=h.avatar.state;h.step({up:true,down:true});assert.equal(h.avatar.state.movement.worldY,grabbed.movement.worldY);assert.deepEqual(h.avatar.state.action,grabbed.action);
  h.step({up:true});assert.equal(h.avatar.state.movement.worldY,-3);assert.equal(h.avatar.state.action.elapsedMs,20);
  const clock=h.avatar.state.movement.tickIndex;h.step({right:true,jumpPressed:false});assert.equal(h.avatar.state.movement.tickIndex,clock+1);assert.equal(h.avatar.state.movement.worldX,0);
  until(h,a=>a.movement.worldY===-100,{up:true});const top=h.avatar.state;ticks(h,5,undefined,{up:true});assert.deepEqual(h.avatar.state.action,top.action);
  until(h,a=>a.movement.mode!=='climb',{down:true});assert.equal(h.avatar.state.movement.worldY,101);assert.equal(h.avatar.state.movement.ropeContact,null);
});

test('rope top exits follow uf and directional jump-off uses latest coefficients for one tick',async t=>{
  const c=syntheticClimbContent({uf:1}),h=await create(t,{position:{x:0,y:0}},c);h.step({up:true});
  until(h,a=>a.movement.mode!=='climb',{up:true});assert.equal(h.avatar.state.movement.worldY,-105);
  assert.equal(h.avatar.state.movement.ropeContact,null);
  const j=await create(t,{position:{x:0,y:0}},c);j.step({up:true});j.step({jumpPressed:true});assert.equal(j.avatar.state.movement.mode,'climb','vertical jump alone stays attached');
  j.configureMovement({...movement,walkSpeed:180,jumpSpeed:600});const before=j.avatar.state.movement;
  j.step({left:true,jumpPressed:true});const after=j.avatar.state.movement;
  assert.equal(after.ropeContact,null);assert.equal(after.facing,'left');assert.ok(after.worldX<before.worldX&&after.worldY<before.worldY);
  assert.ok(after.velocityX<-200&&after.velocityY<0);assert.equal(after.tickIndex,before.tickIndex+1);assert.equal(after.simulationTimeMs,before.simulationTimeMs+20);
});

test('only falling Up captures in air; horizontal probe and body capability gate capture',async t=>{
  const c=syntheticClimbContent();const h=await create(t,{position:{x:0,y:-40}},c);
  h.step({down:true});assert.notEqual(h.avatar.state.movement.mode,'climb');h.step({up:true});assert.equal(h.avatar.state.movement.mode,'climb');
  const far=await create(t,{position:{x:11,y:0}},c);far.step({up:true});assert.notEqual(far.avatar.state.movement.mode,'climb');
  const rising=await create(t,{position:{x:0,y:0}},c);rising.step({jumpPressed:true,up:true});assert.notEqual(rising.avatar.state.movement.mode,'climb');
  const morph=await create(t,{position:{x:0,y:0},bodyId:'morph:1001'},c);morph.step({up:true});assert.equal(morph.avatar.state.action.name,'stand');
  const state=h.state;await assert.rejects(h.selectBody('morph:1001'),/does not support/);assert.deepEqual(h.state,state);
  const down=await create(t,{position:{x:0,y:0}},syntheticClimbContent({y1:2}));down.step({down:true});assert.equal(down.avatar.state.movement.worldY,2);
});

test('real exported inputs create one Avatar and source-backed stationary Mob with separate identity',async t=>{
  const h=await create(t),actors=h.queryActors();assert.equal(actors.length,2);
  assert.equal(h.map.state.mobs[0].movement.contact.footholdId,312);
  assert.notEqual(actors[1].id,h.map.state.mobs[0].slotId);
  assert.throws(()=>{h.avatar.state.movement.worldX=0;},TypeError);
  assert.equal('avatar' in h.map.snapshot(),false);
  ticks(h,100);assert.equal(h.map.state.mobs[0].target,null,'firstAttack is disabled');
});

test('fixed-step walk, jump, landing and host profile changes are deterministic and render-independent',async t=>{
  const a=await create(t,{ownerId:'replay'}),b=await create(t,{ownerId:'replay'});
  for(const h of [a,b]){
    ticks(h,8,undefined,{right:true});assert.ok(h.avatar.state.movement.worldX>start.x);
    h.step({jumpPressed:true});assert.equal(h.avatar.state.movement.grounded,false);
    const before=h.avatar.state.movement;h.configureMovement({...movement,jumpSpeed:900,walkSpeed:180});
    assert.deepEqual(h.avatar.state.movement,before,'configuration does not rewrite actual momentum');
    h.step();assert.ok(h.avatar.state.movement.velocityY>before.velocityY,'gravity continues; no new jump impulse');
    ticks(h,120);assert.equal(h.avatar.state.movement.grounded,true);
    h.step({down:true});assert.equal(h.avatar.state.action.name,'prone');
  }
  assert.deepEqual(a.state,b.state);
});

test('unsupported skill/body state fails before taking action ownership',async t=>{
  const h=await create(t);await assert.rejects(h.useSkill('unknown'),/Unregistered/);
  await assert.rejects(h.useSkill('5121005'),/another body/);assert.equal(h.avatar.state.execution,null);
  await h.useSkill('5121003');assert.equal(h.avatar.state.bodyId,'morph:1001');
  await h.useSkill('5121005');await assert.rejects(h.useSkill('5121005'),/occupied/);
});

test('270ms player node commits once; only positive hit acquires ordinary-attack target',async t=>{
  const h=await create(t);await h.useSkill('5121003');await h.useSkill('5121005');
  assert.equal(ticks(h,13,hit).length,0);assert.equal(h.map.state.mobs[0].target,null);
  const first=h.step({},hit);assert.equal(first.filter(e=>e.kind==='player-hit').length,1);
  assert.equal(first[0].nodeMs,270);assert.equal(h.map.state.mobs[0].target,h.avatar.id);
  const rest=ticks(h,80,hit);assert.equal(rest.filter(e=>e.kind==='player-hit').length,0);
  assert.ok(rest.some(e=>e.kind==='mob-ordinary-hit'),'ordinary attack follows natural committed player hit');
  assert.equal(rest.find(e=>e.kind==='mob-ordinary-hit').committedAtMs-first[0].committedAtMs,400,'new attack must not consume the tick that admitted it');
});

test('no-op, geometric miss and cancellation do not create aggro',async t=>{
  const h=await create(t);await h.selectBody('morph:1001');await h.useSkill('5121005');
  const noop=ticks(h,60);assert.equal(noop.find(e=>e.kind==='player-hit').effect,'none');assert.equal(h.map.state.mobs[0].target,null);
  h.relocate(start,'left');await h.useSkill('5121005');const miss=ticks(h,60,hit);
  assert.ok(miss.some(e=>e.outcome==='geometry-miss'));assert.equal(h.map.state.mobs[0].target,null);
  h.relocate(start,'right');await h.useSkill('5121005');ticks(h,10,hit);h.cancelSkill();
  assert.equal(ticks(h,20,hit).filter(e=>e.kind==='player-hit').length,0);
});

test('resolver throw, illegal reaction and reentrant mutation commit no partial tick',async t=>{
  const h=await create(t);await h.selectBody('morph:1001');await h.useSkill('5121005');ticks(h,13);
  for(const resolver of [()=>{throw Error('business failure');},()=>({effect:'hit',reaction:{invalid:true}}),()=>{h.configureMovement(movement);return {effect:'hit'};},async()=>({effect:'hit'})]){
    const before=h.state;assert.throws(()=>h.step({},resolver));assert.deepEqual(h.state,before);
  }
  assert.equal(h.step({},hit).filter(e=>e.kind==='player-hit').length,1,'failed candidate did not consume the node');
});

test('selection is stable, limited to six, and multi-target resolution is atomic',async t=>{
  const input=structuredClone(content),map=input.maps['222000000'],slot=map.slots[0];
  map.slots=Array.from({length:8},(_,i)=>({...structuredClone(slot),slotId:`fixture:${i}`,order:i}));
  const h=await create(t,{},input);await h.selectBody('morph:1001');await h.useSkill('5121005');ticks(h,13);
  const before=h.state;let count=0;assert.throws(()=>h.step({},()=>{if(++count===5)throw Error('fifth target');return {effect:'hit'};}));
  assert.deepEqual(h.state,before);const events=h.step({},hit).filter(e=>e.kind==='player-hit');
  assert.deepEqual(events.map(e=>e.targetId),h.map.state.mobs.slice(0,6).map(m=>m.id));
  assert.equal(h.map.state.mobs.filter(m=>m.target).length,6);
});

test('retiring Mob holds Slot until death action completes; next life is new',async t=>{
  const h=await create(t),old=h.map.state.mobs[0];await h.selectBody('morph:1001');await h.useSkill('5121005');
  ticks(h,14,()=>({effect:'retire'}));assert.equal(h.map.state.mobs[0].life,'retiring');
  assert.throws(()=>h.spawnMob(old.slotId),/occupied/);ticks(h,150);assert.equal(h.map.state.mobs.length,0);
  const next=h.spawnMob(old.slotId);assert.notEqual(next,old.id);assert.equal(h.queryActors().some(a=>a.id===old.id),false);
});

test('spawn verifies full standing footprint and clearance; rejected initial spawn releases preparations',async()=>{
  const input=structuredClone(content);input.maps['222000000'].slots[0].spawnAnchor.x=88;
  let released=0;const resources={prepareBody:async()=>({release(){released++;}}),prepareMap:async()=>({release(){released++;}})};
  await assert.rejects(Handler.create(input,{resources,movement,position:start}),/footprint/);assert.equal(released,2);
  assert.throws(()=>assertClearance({footholds:[{x1:0,x2:0,y1:-50,y2:0}]},{x:0,y:0},[-20,-60,20,0]),/clearance/);
  assert.doesNotThrow(()=>assertClearance({footholds:[{x1:-50,x2:50,y1:-10,y2:-10}]},{x:0,y:0},[-20,-60,20,0]),'one-way platforms are not ceilings');
});

test('new body requests supersede older preparations and preserve latest motion/config',async t=>{
  const base=createHeadlessResources(content),pending=[];let hold=false,released=0;
  const resources={...base,prepareBody:async body=>{if(!hold)return base.prepareBody(body);const g=gate();pending.push(g);return g.promise;}};
  const h=await create(t,{resources});hold=true;
  const old=h.selectBody('morph:1001'),newer=h.selectBody('avatar:default');
  ticks(h,4,undefined,{right:true});h.configureMovement({...movement,walkSpeed:200});const motion=h.avatar.state.movement;
  pending[1].resolve(ready());assert.equal(await newer,true);
  pending[0].resolve({release(){released++;}});assert.equal(await old,false);assert.equal(released,1);
  assert.deepEqual(h.avatar.state.movement,motion);assert.equal(h.state.movementProfile.walkSpeed,200);
  const failed=h.selectBody('morph:1001');pending[2].reject(Error('decode failed'));await assert.rejects(failed,/decode failed/);assert.equal(h.avatar.state.bodyId,'avatar:default');
});

test('required body geometry failure retains valid body and releases prepared lease',async t=>{
  const input=structuredClone(content);input.bodies['morph:1001'].movementBox=[-10000,-2000,10000,0];
  let released=0;const resources=createHeadlessResources(input);resources.prepareBody=async()=>({release(){released++;}});
  const h=await create(t,{resources},input),before=h.avatar.state;await assert.rejects(h.selectBody('morph:1001'),/clearance/);
  assert.deepEqual(h.avatar.state,before);assert.equal(released,1);
});

test('real Portal transaction preserves Avatar identity, returns map facts, and does not invent support',async t=>{
  const h=await create(t),avatar=h.avatar,mobId=h.map.state.mobs[0].id;
  ticks(h,5);const sourceClock=h.map.state.timeMs;
  await depart(h);assert.equal(h.avatar,avatar);assert.equal(h.map.id,'222000001');
  assert.equal(h.avatar.state.movement.worldX,22);assert.equal(h.avatar.state.movement.worldY,-286);
  assert.equal(h.avatar.state.movement.grounded,false);assert.equal(h.avatar.state.movement.contact,null);
  ticks(h,4);h.configureMovement({...movement,walkSpeed:220});h.relocate({x:-31,y:-463});await h.enterPortal(returnPortal);
  assert.equal(h.avatar,avatar);assert.equal(h.map.state.mobs[0].id,mobId);assert.equal(h.map.state.timeMs,sourceClock);
  assert.equal(h.map.state.mobs[0].action.elapsedMs,sourceClock,'return preserves the stationary logical action phase');
  assert.equal(h.avatar.state.movement.worldX,-508);assert.equal(h.avatar.state.movement.worldY,244);
  assert.equal(h.state.movementProfile.walkSpeed,220);assert.equal(h.avatar.state.movement.velocityX,0);
});

test('Portal failure, cancellation and supersession cannot replace the current residency',async t=>{
  const base=createHeadlessResources(content),pending=[];let hold=false,released=0;
  const resources={...base,prepareMap:async map=>{if(!hold)return base.prepareMap(map);const g=gate();pending.push(g);return g.promise;}};
  const h=await create(t,{resources});h.relocate({x:-508,y:244});hold=true;const before=h.state;
  const failed=h.enterPortal(portal);assert.throws(()=>h.step(),/pending/);pending[0].reject(Error('map bytes unavailable'));await assert.rejects(failed);assert.deepEqual(h.state,before);
  const old=h.enterPortal(portal);h.cancelPortal();const fresh=h.enterPortal(portal);
  h.configureMovement({...movement,walkSpeed:190});pending[1].resolve({release(){released++;}});assert.equal(await old,false);assert.equal(h.map.id,'222000000');
  pending[2].resolve(ready());assert.equal(await fresh,true);assert.equal(released,1);assert.equal(h.state.movementProfile.walkSpeed,190);
});

test('out-of-profile and distant portals reject without preparing content',async t=>{
  const h=await create(t);await assert.rejects(h.enterPortal(portal),/activation area/);
  await assert.rejects(h.enterPortal('portal:222000000:row:7'),/outside profile/);
});

test('snapshot compatibility, duplicate population and Avatar injection fail before mutation',async t=>{
  const h=await create(t),snapshot=h.map.snapshot(),before=h.state;
  for(const bad of [{...snapshot,compatibilityStamp:'changed'},{...snapshot,avatar:{}},{...snapshot,mobs:[snapshot.mobs[0],snapshot.mobs[0]]}]){
    assert.throws(()=>h.restoreMap(bad));assert.deepEqual(h.state,before);
  }
  ticks(h,2);const motion=h.avatar.state.movement;h.restoreMap(snapshot);assert.deepEqual(h.avatar.state.movement,motion);
});

test('close invalidates in-flight body preparation and releases late resources',async t=>{
  const resources=createHeadlessResources(content),h=await create(t,{resources});const g=gate();let released=0;
  resources.prepareBody=()=>g.promise;const request=h.selectBody('morph:1001');h.close();g.resolve({release(){released++;}});
  assert.equal(await request,false);assert.equal(released,1);assert.throws(()=>h.step(),/closed/);
});

test('package byte tampering is rejected by the independent content adapter',async t=>{
  const dir=await mkdtemp(resolve('.work/runtime-package-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  await cp(directory,dir,{recursive:true});const manifest=JSON.parse(await readFile(join(dir,'player/manifest.json'),'utf8'));
  await writeFile(join(dir,'player',manifest.files[0].path),'tampered');await assert.rejects(loadGroundContent(dir),/digest mismatch/);
});

test('resource version metadata cannot disagree with the verified package files',async t=>{
  const dir=await mkdtemp(resolve('.work/runtime-resource-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  await cp(directory,dir,{recursive:true});const path=join(dir,'morph/manifest.json'),manifest=JSON.parse(await readFile(path,'utf8'));
  manifest.resources[0].contentVersion='sha256:'+'0'.repeat(64);await writeFile(path,JSON.stringify(manifest));
  await assert.rejects(loadGroundContent(dir),/Resource version mismatch/);
});

test('runtime dependency surface has no product subsystem, filesystem or renderer',async()=>{
  for(const name of ['src/runtime.mjs','src/contracts.mjs','src/movement/movement-sim.mjs','src/movement/movement-dynamics.mjs','src/movement/foothold-collision-plan.mjs']){
    const source=await readFile(name,'utf8');assert.doesNotMatch(source,/from\s+['"](?:node:|.*projects\/)|\bdocument\.|\bwindow\.|\breadFile\(/);
  }
});

test('headless preparation rejects unknown or mismatched content identities',async()=>{
  const resources=createHeadlessResources(content);
  await assert.rejects(resources.prepareBody({id:'missing'}),/Unprepared/);
  await assert.rejects(resources.prepareMap({...content.maps['222000000'],compatibilityStamp:'different'}),/Unprepared/);
});

test('unsupported environment and business attributes do not silently enter the ground runtime',async()=>{
  const input=structuredClone(content);input.maps['222000000'].environment.swim=1;
  await assert.rejects(Handler.create(input,{resources:createHeadlessResources(input),movement,position:start}),/Water/);
  await assert.rejects(Handler.create(content,{resources:createHeadlessResources(content),movement:{...movement,HP:100},position:start}),/coefficient/);
});
