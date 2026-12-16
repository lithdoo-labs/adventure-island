/** Exercise the highest-risk combat encounters within the fourth batch. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { deepFixture } from './deep-mobs.mjs';
import { prepareSkillField } from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import { stepMobOrdinaryAttacks,prepareMobIncomingTick } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-runtime.mjs';
import { stepMobSimulation } from '../../systems/adventure-map/combat/mob/mob-simulation.mjs';
import { applyMobCombatReaction } from '../../systems/adventure-map/combat/mob/mob-combat-state.mjs';
import { createMapInstanceAllocator,createMapRuntime,validateMapRuntime,mobPosition,
  captureSnapshot,restoreSnapshot } from '../../systems/adventure-map/map/map-runtime-state.mjs';
import { projectControlFeedback, projectCasterEffects } from '../../systems/adventure-map/presentation/combat/mob-skill-feedback.mjs';
import { buildMobProjection } from '../../systems/adventure-map/presentation/field/mob-render-projection.mjs';
import { createIncomingHitState } from '../../systems/adventure-map/combat/contact/incoming-hit-state.mjs';
import { createContactRandom,createContactRandomSequence } from '../../systems/adventure-map/combat/contact/contact-random.mjs';
import { advanceControls } from '../../systems/adventure-map/combat/map-combat-phases.mjs';
import { collectMobRenderResources } from '../../../../src/presentation/components/ms-mob/src/validate.mjs';

const root = resolve(process.argv[2]);
const {maps,catalog}=await deepFixture(root);
const context={playerId:'player:adventure',playerSessionToken:'deep',sceneEpoch:1,contextRevision:0};
const fresh=(plan,seed=17)=>createMapRuntime(plan,createMapInstanceAllocator(),{combatContext:context,skillSeed:seed});
const empty=()=>({playerEffects:[],applicationSequence:0});
function step(r,o,aim,travelPending=false) {
  o.ai.target={...context};
  o.ai.aggroRemainingMs=12000;
  const {worldX,worldY}=aim??mobPosition(r.plan,o);
  const point={worldX,worldY};
  const player={targetId:context.playerId,frame:{facing:'left',mainRect:{left:-5,top:-50,right:5,bottom:0},contactRects:[]},
    motion:{previous:point,current:point,discontinuous:false},numberAnchor:null};
  stepMobSimulation(r);
  return stepMobOrdinaryAttacks(r,{context,tick:r.simulationTimeMs/20,player,geometryRevision:0,ready:true,ordinaryPrepared:true,travelPending});
}
function project(runtime){
  const ranks={},bindings={};
  for(const [i,m] of runtime.mobs.entries()){
    ranks[m.instanceId]=i+1;
    bindings[m.instanceId]={bodyKey:'body'+i,hostKey:'host'+i,sceneEpoch:1,actorVisualId:'actor'+i};
  }
  return buildMobProjection({runtime,plan:runtime.plan,bindings,ranks,sceneEpoch:1}).nodes;
}
function rollback(plan) {
  const r=fresh(plan), owner=r.mobs[0];
  owner.ai.target={...context};owner.ai.aggroRemainingMs=12000;
  owner.skill.ordinaryFirst=Boolean(plan.templates[0].skillBindings.length);
  stepMobSimulation(r);
  const {worldX,worldY}=mobPosition(plan,owner),point={worldX,worldY};
  const state=createIncomingHitState({context,admission:'ready',
    resultRandom:createContactRandomSequence({id:'result',words:[200]}),
    jitterRandom:createContactRandom({id:'jitter',seed:123})});
  const input={context,tick:state.nextTick,geometryRevision:state.geometryRevision,candidates:[],
    player:{targetId:context.playerId,frame:{facing:'left',mainRect:{left:-5,top:-50,right:5,bottom:0},contactRects:[]},
      motion:{previous:point,current:point,discontinuous:false},numberAnchor:null},
    ready:true,ordinaryPrepared:true,travelPending:false,movement:{...point,velocityX:0,velocityY:0,
      medium:'land',grounded:true,contact:{id:1},ropeContact:null,seat:null,mode:'ground',
      locomotion:'stand',fallTerminalTicks:0,fallLanding:null},eventSequence:state.eventSequence};
  const discarded=prepareMobIncomingTick(r,state,input);
  assert.equal(r.skillRandom.areaCursor,undefined);
  assert.equal(owner.ordinaryAttack,null);
  const retry=prepareMobIncomingTick(r,state,input);
  retry.commitSources();
  assert.deepEqual(r.mobs[0].ordinaryAttack.areas,discarded.runtime.mobs[0].ordinaryAttack.areas);
  assert.throws(()=>discarded.commitSources());
  assert.equal(r.skillRandom.cursor,0);
  assert.equal(r.skillRandom.areaCursor,plan.templates[0].ordinaryAttacks[0].geometry.attackCount);
}

function concurrentAreas(plan) {
  const r=fresh(plan);
  // Both WZ placements patrol the same platform. Stand between the casters.
  const [a,b]=r.mobs.slice(8,10);
  const first=mobPosition(plan,a),second=mobPosition(plan,b);
  b.ai.target={...context};
  b.ai.aggroRemainingMs=12000;
  step(r,a,{worldX:Math.round((first.worldX+second.worldX)/2),worldY:first.worldY});
  assert.ok(a.ordinaryAttack?.areas.length && b.ordinaryAttack?.areas.length);
  const kept=structuredClone(b.ordinaryAttack.areas);
  const effects=projectCasterEffects(r);
  assert.equal(new Set(effects.map(e=>e.node.key)).size,a.ordinaryAttack.areas.length+kept.length);
  applyMobCombatReaction(plan,a,{eventId:'stun',targetInstanceId:a.instanceId,
    action:'hit1',restart:true,direction:1,recoil:'clear',terminal:false,clearTargetEffects:false,stunMs:1000},1,context);
  step(r,b);
  assert.deepEqual(b.ordinaryAttack.areas,kept);
  assert.equal(projectCasterEffects(r).length,kept.length);
  validateMapRuntime(r);
}

function area(plan) {
  rollback(plan);
  if (plan.mapId==='220070301') concurrentAreas(plan);
  const def=plan.templates[0].ordinaryAttacks[0];
  for (const mode of ['hit','escape','pending','stun','retire']) {
    const r=fresh(plan),o=r.mobs[0];
    o.skill.ordinaryFirst=true;
    if (!plan.templates[0].skillBindings.length) o.skill.ordinaryFirst=false;
    step(r,o);
    const a=o.ordinaryAttack;
    assert.ok(a?.areas.length);
    const locked=structuredClone(a.areas);
    assert.equal(projectCasterEffects(r).length,locked.length);
    const hits=[];
    for(let age=20;age<=Math.max(def.releaseAgeMs,def.clips.areaWarning.durationMs)+20;age+=20) {
      if (mode==='stun' && age===40) applyMobCombatReaction(plan,o,{eventId:'stun',targetInstanceId:o.instanceId,
        action:'hit1',restart:true,direction:1,recoil:'clear',terminal:false,clearTargetEffects:false,stunMs:1000},1,context);
      if (mode==='retire' && age===def.releaseAgeMs) {
        applyMobCombatReaction(plan,o,{eventId:'retire',targetInstanceId:o.instanceId,action:'die1',
          restart:true,direction:1,recoil:'clear',terminal:true,clearTargetEffects:true},3,context);
        assert.equal(projectCasterEffects(r).length,0);
        stepMobSimulation(r);
        assert.equal(o.ordinaryAttack,null);
        break;
      }
      const target={...locked[0]};
      if(mode==='escape')target.worldY-=220;
      const events=step(r,o,target,mode==='pending');
      hits.push(...events.candidates.map(c=>[age,c.sourceType]));
      const effects=projectCasterEffects(r);
      if(mode==='stun' && age>=40) {
        assert.ok(!effects.some(e=>e.node.key.startsWith('m104:1:'+o.instanceId+':'+a.serial+':')));
        continue;
      }
      assert.deepEqual(o.ordinaryAttack.areas,locked);
      const warned=age<def.clips.areaWarning.durationMs;
      assert.equal(effects.length,warned||def.clips.effect?locked.length:0);
      for(const [i,e] of effects.entries()) {
        assert.equal(+e.node.attrs['world-x'],locked[i].worldX);
        assert.ok(e.node.key.includes(warned?'areaWarning':'effect'));
      }
    }
    assert.deepEqual(hits,mode==='hit'?[[def.releaseAgeMs,3]]:[]);
    validateMapRuntime(r);
    const back=restoreSnapshot(plan,captureSnapshot(r),{combatContext:context}).runtime;
    assert.equal(back.mobs[0].ordinaryAttack,null);
    assert.equal(projectCasterEffects(back).length,0);
  }
}
function gatekeeper(plan) {
  for (const index of [0,1]) {
    const r=fresh(plan),o=r.mobs[0];
    o.skill.ordinaryFirst=true;
    o.ai.attackCursor=index;
    const action='attack'+(index+1);
    const {starts}=step(r,o);
    assert.equal(starts[0].action,action);
    assert.equal(o.ai.attackCursor,1-index);
    project(r);
    const events=[];
    for (let t=20;t<=1820;t+=20) {
      const {sourceEffects,candidates}=step(r,o);
      for(const effect of sourceEffects) events.push([t,'effect',effect.action]);
      for(const candidate of candidates) events.push([t,'hit',candidate.action]);
    }
    assert.deepEqual(events,[[720,'effect',action],[1800,'hit',action]]);
    validateMapRuntime(r);
  }
}

function skills(plan) {
  for(const [index,b] of plan.templates[0].skillBindings.entries()) {
    let applied=false;
    for(let seed=1;seed<50&&!applied;seed++){
      const r=fresh(plan,seed),o=r.mobs[0];
      if(index){o.skill.cursor=index;o.skill.extraCooldowns=[0,0,0];}
      step(r,o);
      assert.equal(o.action,b.action);
      project(r);
      projectCasterEffects(r);
      const {skillReleases:releases,candidates}=step(r,o);
      assert.equal(releases[0].binding,b);assert.equal(candidates.length,0);
      let state=advanceControls(empty(),releases,r);
      const slot=()=>state[b.family]??state.playerEffects.find(x=>x.family===b.family);
      if(!slot())continue;
      applied=true;
      assert.equal(slot().remainingMs,b.durationMs);
      const visual={kind:'morph',actions:{stand:[{top:-48,height:48}]}};
      const projectAt=elapsedMs=>projectControlFeedback({...slot(),elapsedMs},context,'body',visual,
        {action:'stand','frame-index':0},{worldX:5,worldY:120}).node;
      assert.equal(projectAt(0).attrs['world-y'],'72');
      if (b.family==='poison') {
        assert.deepEqual([0,60,80,140,340,350,360].map(t=>+projectAt(t).attrs['frame-index']),[0,0,1,2,4,0,0]);
      }
      const random=r.skillRandom;
      state=advanceControls(state,releases,r);
      assert.equal(slot().remainingMs,b.durationMs-20);
      assert.equal(r.skillRandom,random);
      for(let age=40;age<b.durationMs;age+=20) state=advanceControls(state,[],r);
      assert.equal(slot().remainingMs,20);
      state=advanceControls(state,[],r);
      assert.equal(slot(),undefined);
      assert.equal(r.skillRandom,random);
    }
    assert.ok(applied,b.family);
  }
}

const browserPlans=[];
for(const [id,raw] of maps) {
  const {mobPlan:plan}=await prepareSkillField({mobPlan:raw,movementConfig:{source:{contentVersion:raw.motionConfig.physicsVersion}}},
    {async record(db,ns,key){assert.equal(key,'m10.deep-combat');return {value:catalog};}});
  if (!['220060400','220070301','220070400'].includes(id)) continue;
  const r=fresh(plan);
  const nodes=project(r);
  const resources=collectMobRenderResources(nodes[0].children[0].data);
  const bytes=resources.reduce((n,f)=>n+4*f.width*f.height,0);
  const total=plan.preparedImages.reduce((n,f)=>n+4*f.width*f.height,0);
  browserPlans.push({id,resources,data:nodes[0].children[0].data});
  console.log({id,instances:nodes.length,images:resources.length,bytes,total});
  if (plan.templates[0].ordinaryAttacks[0].sourceType===3) area(plan);
  if (id==='220060400') gatekeeper(plan);
  skills(plan);
  console.log(id,'passed');
}

if(process.argv.includes('--browser')) {
  const {verifyDeepBrowser}=await import('./deep-browser.mjs');
  await verifyDeepBrowser(root,browserPlans);
}
