/** Standalone headless host. All business outcomes stay here, outside LRSS. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Handler} from '../src/runtime.mjs';
import {loadGroundContent,createHeadlessResources} from '../src/adapters/exported-content.mjs';

const directory=resolve(process.argv[2]??'.work/lrss-ground-v0');
const content=await loadGroundContent(directory),baseResources=createHeadlessResources(content);
let rejectNextMap=false;
const resources={...baseResources,async prepareMap(definition){if(rejectNextMap){rejectNextMap=false;throw Error('host preparation failure');}return baseResources.prepareMap(definition);}};
const handler=await Handler.create(content,{ownerId:'ground-demo',resources,position:{x:-45,y:333},movement:{walkSpeed:125,jumpSpeed:555,gravityAcc:2000,fallSpeed:670}});
const originalAvatar=handler.avatar,trace=[],hits=new Map();
function record(stage){trace.push({stage,state:handler.state});}
function resolver(fact){
  if(fact.kind==='player-hit')return {effect:(hits.get(fact.targetId)??0)>=2?'retire':'hit'};
  return {effect:'none'};
}
function tick(intent={}){
  const events=handler.step(intent,resolver);
  // Only committed facts update host business state. Resolver itself is pure.
  for(const e of events){if(e.kind==='player-hit'&&e.effect!=='none')hits.set(e.targetId,(hits.get(e.targetId)??0)+1);trace.push({stage:'committed-fact',event:e});}
}
function reach(predicate,intent={}){
  for(let n=0;n<1500;n++){if(predicate(handler.avatar.state.movement))return;tick(intent);}
  throw Error('Natural traversal did not reach its target');
}
function walkTo(x){const right=handler.avatar.state.movement.worldX<x;reach(m=>right?m.worldX>=x:m.worldX<=x,right?{right:true}:{left:true});reach(m=>Math.abs(m.velocityX)<1);}
try{
  record('spawn');const firstLife=handler.map.state.mobs[0].id;
  await handler.useSkill('5121003');record('morph-installed');
  for(let cast=0;cast<3;cast++){
    await handler.useSkill('5121005');for(let i=0;i<250&&handler.avatar.state.execution;i++)tick();
    assert.equal(handler.avatar.state.execution,null);
  }
  for(let i=0;i<250&&handler.map.state.mobs.length;i++)tick();
  assert.equal(handler.map.state.mobs.length,0);record('retired');
  assert.ok(trace.some(r=>r.event?.kind==='mob-ordinary-hit'),'positive hit must lead to ordinary attack');
  const nextLife=handler.spawnMob(content.maps['222000000'].slots[0].slotId);assert.notEqual(nextLife,firstLife);record('new-life');
  await handler.selectBody('avatar:default');handler.configureMovement({walkSpeed:180,jumpSpeed:555,gravityAcc:2000,fallSpeed:670});
  // Source stepping ledge, then the well rim: actual inputs only, no relocate.
  walkTo(-610);tick({jumpPressed:true});reach(m=>m.grounded);assert.ok(handler.avatar.state.movement.worldY<290);
  tick({jumpPressed:true,right:true});reach(m=>m.worldX>=-508,{right:true});reach(m=>m.grounded&&Math.abs(m.velocityX)<1);
  assert.equal(handler.avatar.state.movement.worldY,248);record('walked-and-jumped-to-well');const before=handler.state;rejectNextMap=true;
  await assert.rejects(handler.enterPortal('portal:222000000:row:6'),/host preparation failure/);assert.deepEqual(handler.state,before);record('failed-portal-unchanged');
  await handler.enterPortal('portal:222000000:row:6');assert.equal(handler.avatar.state.movement.grounded,false);record('target-arrival');
  reach(m=>m.mode==='climb'||m.grounded,{left:true,up:true});
  if(handler.avatar.state.movement.mode!=='climb'){walkTo(-51);tick({jumpPressed:true,up:true});reach(m=>m.mode==='climb',{up:true});}
  reach(m=>m.worldY<=-460,{up:true});record('climbed-to-exit');
  await handler.enterPortal('portal:222000001:row:3');record('returned');assert.equal(handler.avatar.state.continuity,2);
  assert.equal(handler.avatar,originalAvatar);assert.equal(handler.map.state.mobs[0].id,nextLife);assert.equal(handler.state.movementProfile.walkSpeed,180);
  const report={formatVersion:1,status:'passed',profile:content.profileId,steps:trace,
    traversal:'Actual walk, jumps and Rope inputs; two Portal commits, no relocate.',
    limitations:['headless resource leases in this standalone example','no Water or full-game migration']};
  await writeFile(resolve(directory,'demo-trace.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:report.status,traceEntries:trace.length,playerHits:hits.get(firstLife),newLife:nextLife,avatarIdentityPreserved:true}));
}finally{handler.close();}
