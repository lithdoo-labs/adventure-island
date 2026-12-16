import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCanonicalMobOrdinaryAttackContent } from '../../../scripts/pwa/read-mob-ordinary-attack-content.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../../../scripts/pwa/read-adventure-map-simulation-plan.mjs';
import { buildCanonicalAdventureSkillContent } from '../../../scripts/pwa/read-adventure-skill-content.mjs';
import { assertPublishedPlayerAttackContent } from '../../../scripts/pwa/validate-player-attack-content.mjs';
import { projectionHash } from '../../../../../src/content/identity/hash.mjs';
import { planInput } from './mob-plan-fixture.mjs';
import { buildMapSimulationPlan } from '../content-build/map-simulation-plan-build.mjs';
import { validateMapSimulationPlan, M85_MOB_POLICY } from '../map/map-simulation-plan.mjs';
import { M85_PLAYER_ATTACK_POLICY } from '../combat/player/player-attack-policy.mjs';
import { MOB_ORDINARY_POLICY } from '../combat/mob/mob-ordinary-attack-policy.mjs';
import { ordinaryBodyAppearance } from '../combat/mob/mob-ordinary-attack-plan.mjs';
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, copyMapRuntimeSnapshot, restoreSnapshot,
  validateMapRuntime, prepareMapRuntimeDeparture, mobPosition, mobFacing, mobActionFrame } from '../map/map-runtime-state.mjs';
import { createMapAttackState, stepMapAttackTick } from '../combat/map-attack-runtime.mjs';
import { beginPlayerAttack, finishPlayerAttack } from '../combat/player/player-attack-state.mjs';
import { createAttackRandomSequence } from '../combat/player/player-attack-random.mjs';
import { applyMobCombatReaction, beginMobOrdinaryOccupancy, decideMobCombat, disengageMobCombat,
  finishMobOrdinaryOccupancy, mobOrdinaryGeometryReaches } from '../combat/mob/mob-combat-state.mjs';
import { stepMobSimulation, stepMobCombatTick, stepMobCombatTicks } from '../combat/mob/mob-simulation.mjs';
import { createMapStateCache, planTransition, peek, MAP_STATE_CACHE_DEVELOPMENT_CONFIG } from '../map/map-state-cache.mjs';

const ordinary = await buildCanonicalMobOrdinaryAttackContent();
const playerContent = assertPublishedPlayerAttackContent((await buildCanonicalAdventureSkillContent({ playerAttackFormat: 2 })).entries, { formatVersion: 2 });
const ctx = (overrides = {}) => ({ playerId:'player:adventure', playerSessionToken:'session-a', sceneEpoch:1, contextRevision:0, ...overrides });
const player = (worldX=80,worldY=50,mainRect={left:-5,top:-20,right:5,bottom:0}) => ({worldX,worldY,mainRect,facing:'left'});
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

/** Synthetic movement fixtures use validated v4 shapes; real 122-map coverage is separate below. */
function fixture({kind='ground',swim=0,attackType=null,multiAttacks=false,hitMs=200,noFlip=false,contact=false,mapId='222000000',words=[101]}={}) {
  const input=planInput(mapId), index={ground:0,free:1,stationary:2}[kind]; input.placements=[input.placements[index]];
  input.mapEnvironment.swim=swim;
  input.templateSources[index].record.info.bodyAttack=contact?1:0;
  for(const f of input.templateSources[index].frames) if(f.action==='hit1') f.properties.delay=hitMs/2;
  const legacy=buildMapSimulationPlan(input), value=structuredClone(legacy); delete value.compatibilityStamp;
  value.formatVersion=4;value.policy=M85_MOB_POLICY;value.attackPolicy=M85_PLAYER_ATTACK_POLICY;
  value.ordinaryPolicy=MOB_ORDINARY_POLICY;value.ordinaryContentStamp=ordinary.plan.compatibilityStamp;
  const t=value.templates[0];t.artworkId=t.templateId;t.ordinaryAttacks=[];t.auxiliaryResources=[];
  if(noFlip)t.mirroring='fixed';
  if(attackType!==null) {
    const source=ordinary.plan.templates.find(t=>multiAttacks?t.ordinaryAttacks.length===2:t.ordinaryAttacks.some(a=>a.sourceType===attackType));
    const selected=multiAttacks?source.ordinaryAttacks:[source.ordinaryAttacks.find(a=>a.sourceType===attackType)];
    t.artworkId=source.artworkId;t.ordinaryAttacks=structuredClone(selected);const aux=new Map();
    for(const a of t.ordinaryAttacks){t.actions[a.action]=ordinaryBodyAppearance(a.body);t.attack.alpha[a.action]=a.body.frames.map(f=>f.alpha);
      t.contact.actions[a.action]=a.body.frames.map(f=>({sourceFrame:f.sourceFrame,bodyRectStatus:'source',mainRect:{left:-5,top:-20,right:5,bottom:0},contactRects:[]}));
      for(const c of Object.values(a.clips))for(const f of c.frames)aux.set(f.resource.key,{...f.resource,width:f.width,height:f.height});}
    t.auxiliaryResources=[...aux.values()].sort((a,b)=>a.key.localeCompare(b.key));
  }
  const plan=validateMapSimulationPlan({...value,compatibilityStamp:projectionHash(value)});
  const runtime=createMapRuntime(plan,createMapInstanceAllocator(),{combatContext:ctx(),attackRngState:createAttackRandomSequence(words)});
  return runtime;
}
const first = runtime => runtime.mobs[0];
function engage(runtime) {first(runtime).ai.target=ctx();first(runtime).ai.aggroRemainingMs=12000;return first(runtime);}
function tick(runtime,p=player(),extra={}) {
  return stepMobCombatTick(runtime,{atMs:runtime.simulationTimeMs+20,context:ctx(),player:p,protectionActive:false,...extra});
}
function reaction(runtime,{amount=101,terminal=false,count=first(runtime).combat.skillHitCount,direction=1,recoil}={}) {
  const m=first(runtime);
  applyMobCombatReaction(runtime.plan,m,{eventId:'1:1',targetInstanceId:m.instanceId,action:terminal?'die1':'hit1',restart:true,
    direction,recoil:recoil??(amount>100?'replace':terminal?'clear':'preserve'),terminal,clearTargetEffects:terminal},count,ctx());
  validateMapRuntime(runtime);
}
function attackOwner(runtime,skillId='5121004',facing='left') {
  let state=createMapAttackState(runtime,{contentPlan:playerContent,sceneEpoch:1,atMs:runtime.simulationTimeMs});
  const r=beginPlayerAttack(state,{sceneEpoch:1,serial:1,skillId,facing,attackSpeed:6,startedAtMs:state.atMs,elapsedMs:0},{ready:true,crossMapPreparing:false});
  assert.equal(r.accepted,true);return r.state;
}
function playerTick(runtime,state,prepareFeedback) {
  stepMobSimulation(runtime);
  const position=mobPosition(runtime.plan,first(runtime));
  return stepMapAttackTick(runtime,state,{sceneEpoch:1,mapGeneration:runtime.instanceGeneration,atMs:state.atMs+20,
    player:{worldX:position.worldX+100,worldY:position.worldY},cancel:null,eventSequence:state.eventSequenceFloor,numberSlots:8},prepareFeedback);
}

test('v4 initialization is explicit, has bounded empty combat state, and every motion uses one position authority',()=>{
  for(const kind of ['ground','free','stationary'])for(const swim of [0,1]){
    const r=fixture({kind,swim}),m=first(r);validateMapRuntime(r);
    assert.deepEqual(m.ai,{target:null,aggroRemainingMs:0,blockedMs:0,cooldownRemainingMs:0,attackCursor:0,nextAttackSerial:1});
    assert.equal(m.combat.reactionRemainingMs,0);assert.equal(m.ordinaryAttack,null);assert.equal(m.projectile,null);
    assert.equal(Object.hasOwn(m,'worldX'),false);assert.equal(Object.hasOwn(m,'position'),false);
    assert.equal(captureSnapshot(r).formatVersion,4);
  }
});

test('actual committed CR-01 positive nodes refresh aggro immediately; MISS and skill settlement do not',()=>{
  for(const amount of [0,101]) {
    const r=fixture({kind:'stationary',words:[amount,101,0]}),m=first(r);let state=attackOwner(r);
    while(state.atMs<540){const out=playerTick(r,state);assert.equal(out.kind,'stepped');state=out.state;}
    assert.equal(m.combat.skillHitCount,0); // Owner installs an owned replacement roster.
    assert.equal(first(r).ai.aggroRemainingMs,amount?12000:0);assert.equal(first(r).ai.target?.playerSessionToken??null,amount?'session-a':null);
    while(state.atMs<720){const out=playerTick(r,state);assert.equal(out.kind,'stepped');state=out.state;}
    assert.equal(first(r).ai.aggroRemainingMs,12000);assert.equal(first(r).combat.skillHitCount,0);
    while(state.atMs<900){const out=playerTick(r,state);assert.equal(out.kind,'stepped');state=out.state;}
    assert.equal(first(r).ai.aggroRemainingMs,11820); // MISS does not refresh the previous positive node.
    const ended=finishPlayerAttack(state);assert.equal(ended.settlements[0].countAfter,1);
    assert.equal(first(r).ai.aggroRemainingMs,11820); // Pure settlement read view cannot invent another positive node.
  }
});

test('rejected feedback preflight discards new RNG, aggro and reaction; duplicate player tick is stale',()=>{
  const r=fixture({kind:'stationary'});let state=attackOwner(r,'5121005');
  while(state.atMs<260){state=playerTick(r,state).state;}
  const before=structuredClone(first(r).ai),rng=structuredClone(r.attackRngState);
  const out=playerTick(r,state,(_draft,result)=>{if(result.outcomes.length)throw new Error('preflight failed');});
  assert.equal(out.kind,'error');assert.deepEqual(first(r).ai,before);assert.deepEqual(r.attackRngState,rng);assert.equal(first(r).combat.reactionRemainingMs,0);
  const saved=structuredClone(r.mobs);const stale=stepMapAttackTick(r,out.state,{sceneEpoch:1,mapGeneration:1,atMs:out.state.atMs});
  assert.equal(stale.kind,'stale');assert.deepEqual(r.mobs,saved);
});

test('late player attack owners cannot reacquire a target after revision/token/scene change',()=>{
  for(const context of [ctx({contextRevision:1}),ctx({playerSessionToken:'other'}),ctx({sceneEpoch:2})]) {
    const r=fixture({kind:'stationary'}),state=attackOwner(r,'5121005');stepMobSimulation(r);r.combatContext=context;
    const before=structuredClone(r.mobs),rng=structuredClone(r.attackRngState);
    const result=stepMapAttackTick(r,state,{sceneEpoch:1,mapGeneration:1,atMs:20});
    assert.equal(result.kind,'stale');assert.deepEqual(r.mobs,before);assert.deepEqual(r.attackRngState,rng);
    if(context.contextRevision===1)assert.doesNotThrow(()=>createMapAttackState(r,{contentPlan:playerContent,sceneEpoch:1,atMs:20}));
  }
});

test('ground and water-ground chase the clamped route at existing speed, stop within 16px, and never integrate twice',()=>{
  for(const swim of [0,1]){
    const r=fixture({swim}),m=engage(r),before=mobPosition(r.plan,m);const rng=structuredClone(r.attackRngState);
    tick(r,player(80,200));near(mobPosition(r.plan,first(r)).worldX,before.worldX);
    tick(r,player(80,200));near(mobPosition(r.plan,first(r)).worldX,before.worldX+1.2*(swim?.9:1));
    for(let i=0;i<80;i++)tick(r,player(80,200));
    const p=mobPosition(r.plan,first(r));near(p.worldX,64);assert.notEqual(p.worldY,200);assert.equal(first(r).action,'stand');
    assert.deepEqual(r.attackRngState,rng);
  }
});

test('free air/water pursuit uses shared acceleration/drag and bounds, retains patrol RNG, and brakes inside 16px',()=>{
  for(const swim of [0,1]){
    const r=fixture({kind:'free',swim}),m=engage(r),random=m.motion.rngState;
    tick(r,player(180,180));tick(r,player(180,180));
    const speed=Math.hypot(first(r).motion.velocityX,first(r).motion.velocityY);near(speed,(swim?70:100)/.25*.02);
    for(let i=0;i<35;i++)tick(r,player(180,180));
    assert.equal(first(r).motion.rngState,random);assert.ok(Math.hypot(first(r).motion.velocityX,first(r).motion.velocityY)<=(swim?70:100)+1e-9);
    const p=mobPosition(r.plan,first(r)),before=Math.hypot(first(r).motion.velocityX,first(r).motion.velocityY);
    tick(r,player(p.worldX,p.worldY));tick(r,player(p.worldX,p.worldY));
    assert.ok(Math.hypot(first(r).motion.velocityX,first(r).motion.velocityY)<before);
    assert.ok(first(r).motion.worldX>=-100&&first(r).motion.worldX<=200);
    assert.ok(first(r).motion.worldY>=-100&&first(r).motion.worldY<=200);
  }
});

test('stationary targets wait without moving, and all motion types disengage after a continuous blocked 2000ms',()=>{
  for(const kind of ['stationary','ground','free']){
    const r=fixture({kind}),m=engage(r);m.combat.skillHitCount=2;
    const target=kind==='ground'?player(25,300):kind==='free'?player(30,10,null):player(150,50);
    if(kind==='free') { // Current legal goal cannot reduce the remaining distance outside the bounds.
      m.motion.worldX=200;m.motion.worldY=200;
    }
    const p=kind==='free'?player(300,300):target;
    for(let i=0;i<99;i++)tick(r,p);
    assert.equal(first(r).ai.blockedMs,1980);assert.ok(first(r).ai.target);
    tick(r,p);assert.equal(first(r).ai.target,null);assert.equal(first(r).combat.skillHitCount,2);
    assert.equal(first(r).combat.life,'alive');
    if(kind==='stationary')near(first(r).motion.offsetX,0);
  }
});

test('blocked gates pause for protection, cooldown, empty main box and hit/attack, and reach/positive nodes reset it',()=>{
  for(const gate of ['protection','cooldown','empty','hit','attack']){
    const r=fixture({kind:'stationary',attackType:gate==='attack'?0:null,hitMs:4000}),m=engage(r);m.ai.blockedMs=600;
    if(gate==='cooldown')m.ai.cooldownRemainingMs=1000;
    if(gate==='hit'){reaction(r,{amount:1});first(r).ai.blockedMs=600;}
    if(gate==='attack')beginMobOrdinaryOccupancy(r.plan,m,0,'right');
    tick(r,player(500,300,gate==='empty'?null:undefined),{protectionActive:gate==='protection'});
    assert.equal(first(r).ai.blockedMs,600,gate);
  }
  const contact=fixture({kind:'stationary',contact:true});engage(contact).ai.blockedMs=600;
  const p=mobPosition(contact.plan,first(contact));tick(contact,player(p.worldX,p.worldY));assert.equal(first(contact).ai.blockedMs,0);
  const r=fixture({kind:'stationary'});engage(r).ai.blockedMs=600;reaction(r,{amount:1});assert.equal(first(r).ai.blockedMs,0);
  const ground=fixture();engage(ground).ai.blockedMs=600;
  tick(ground,player(80,300),{protectionActive:true});assert.equal(first(ground).ai.blockedMs,600);
  tick(ground,player(80,300));assert.equal(first(ground).ai.blockedMs,0);
});

test('lease, strict >600 distance and context invalidation clear target without healing or teleporting',()=>{
  for(const reason of ['lease','distance','token','revision','scene','closed']) {
    const r=fixture({kind:'stationary'}),m=engage(r);m.combat.skillHitCount=2;m.motion.offsetX=10;const p=mobPosition(r.plan,m);
    if(reason==='lease')m.ai.aggroRemainingMs=20;
    const context=reason==='closed'?null:ctx(reason==='token'?{playerSessionToken:'other'}:reason==='revision'?{contextRevision:1}:reason==='scene'?{sceneEpoch:2}:{});
    const result=tick(r,player(p.worldX+(reason==='distance'?600.01:0),p.worldY),{context});
    assert.equal(first(r).ai.target,null,reason);assert.equal(result.disengaged.length,1);assert.equal(first(r).combat.skillHitCount,2);near(first(r).motion.offsetX,10);
  }
  const edge=fixture({kind:'stationary'});engage(edge);const p=mobPosition(edge.plan,first(edge));tick(edge,player(p.worldX+600,p.worldY,null));assert.ok(first(edge).ai.target);
});

test('free disengage invalidates the old roaming goal; patrol RNG resumes at the next legal selection',()=>{
  const r=fixture({kind:'free'}),m=engage(r),seed=m.motion.rngState;m.motion.goalRemainingMs=2000;
  tick(r,player(1000,1000));assert.equal(first(r).motion.goalRemainingMs,0);assert.equal(first(r).motion.rngState,seed);
  tick(r,player());assert.notEqual(first(r).motion.rngState,seed);assert.ok(first(r).motion.goalRemainingMs>0);
});

test('no firstAttack or automatic ordinary start; all three ordinary families and noFlip use logical range reach',()=>{
  for(const type of [0,1,2]){
    const r=fixture({kind:'stationary',attackType:type,noFlip:true});
    tick(r,player(10,50));assert.equal(first(r).ai.target,null);assert.equal(first(r).ordinaryAttack,null);
    const m=engage(r),a=r.plan.templates[0].ordinaryAttacks[0],source=mobPosition(r.plan,m);
    const g=a.geometry;const x=source.worldX+(g.kind==='rectangle'?-g.rb[0]/2:-g.sp[0]),y=source.worldY+(g.kind==='rectangle'?(g.lt[1]+g.rb[1])/2:g.sp[1]);
    assert.equal(mobOrdinaryGeometryReaches(a,source,'right',{left:x-1,right:x+1,top:y-1,bottom:y+1}),true);
    assert.equal(mobFacing(r.plan,m),'left');tick(r,player(x,y));assert.equal(first(r).ordinaryAttack,null);
  }
});

test('nonlethal reaction preserves ordinary age, facing, release flags and serial while recoil integrates once',()=>{
  const r=fixture({attackType:0,hitMs:2000}),m=engage(r);beginMobOrdinaryOccupancy(r.plan,m,0,'right');
  stepMobSimulation(r);const before=mobPosition(r.plan,m).worldX,serial=m.ordinaryAttack.serial;
  reaction(r,{amount:101,direction:-1});
  assert.equal(m.combat.pose,'attack');assert.equal(m.action,'attack1');assert.equal(m.ordinaryAttack.ageMs,20);assert.equal(m.ordinaryAttack.serial,serial);assert.equal(mobFacing(r.plan,m),'right');
  stepMobSimulation(r);near(mobPosition(r.plan,m).worldX,before-2.52);assert.equal(m.ordinaryAttack.ageMs,40);assert.equal(m.combat.reactionRemainingMs,1980);
  assert.equal(m.combat.recoil.elapsedMs,20);assert.equal(m.ordinaryAttack.releaseResolved,false);
  const recoil=structuredClone(m.combat.recoil);reaction(r,{amount:1});assert.deepEqual(m.combat.recoil,recoil);assert.equal(m.ordinaryAttack.ageMs,40);
  while(m.ordinaryAttack.ageMs<r.plan.templates[0].ordinaryAttacks[0].bodyExitAgeMs)stepMobSimulation(r);
  assert.equal(mobActionFrame(r.plan,m).frameIndex,m.action==='attack1'?r.plan.templates[0].actions.attack1.frames.length-1:-1);
  const remaining=m.combat.reactionRemainingMs;assert.equal(finishMobOrdinaryOccupancy(r.plan,m),true);
  assert.equal(m.combat.pose,'hit');assert.equal(m.actionElapsedMs,2000-remaining);assert.equal(m.ai.cooldownRemainingMs,1000);validateMapRuntime(r);
});

test('short hit and recoil have independent lifetimes; terminal cancellation clears attacks before retirement',()=>{
  const r=fixture({kind:'stationary',attackType:0,hitMs:40}),m=engage(r);beginMobOrdinaryOccupancy(r.plan,m,0,'left');
  reaction(r,{amount:101});stepMobSimulation(r);stepMobSimulation(r);
  assert.equal(m.combat.reactionRemainingMs,0);assert.ok(m.combat.recoil);assert.equal(m.combat.pose,'attack');
  const serial=m.ai.nextAttackSerial;reaction(r,{terminal:true,count:3,amount:101,recoil:'preserve'});
  assert.equal(m.ordinaryAttack,null);assert.equal(m.projectile,null);assert.equal(m.ai.target,null);assert.equal(m.ai.cooldownRemainingMs,0);assert.equal(m.ai.nextAttackSerial,serial);
  assert.equal(m.combat.pose,'die');assert.equal(m.combat.skillHitCount,3);
  while(m.combat.life==='dying')stepMobSimulation(r);
  assert.equal(m.combat.life,'retired');assert.equal(m.action,null);assert.equal(m.combat.recoil,null);validateMapRuntime(r);
});

test('actual player nodes can hit an attacking body; third CR-01 settlement cancels its pending source state',()=>{
  const r=fixture({kind:'stationary',attackType:0,words:[101]});const m=engage(r);m.combat.skillHitCount=2;beginMobOrdinaryOccupancy(r.plan,m,0,'left');
  let state=attackOwner(r,'5121005');while(state.atMs<280){const result=playerTick(r,state);assert.equal(result.kind,'stepped');state=result.state;}
  assert.equal(first(r).combat.life,'dying');assert.equal(first(r).combat.skillHitCount,3);assert.equal(first(r).ordinaryAttack,null);assert.equal(first(r).ai.target,null);
});

function projectileAtBirth(runtime) {
  const m=first(runtime),a=runtime.plan.templates[0].ordinaryAttacks[0];
  m.ordinaryAttack.ageMs=a.releaseAgeMs;m.actionElapsedMs=Math.min(a.releaseAgeMs,a.bodyDurationMs-1);m.ordinaryAttack.releaseResolved=true;
  const p=mobPosition(runtime.plan,m);m.projectile={castSerial:m.ordinaryAttack.serial,target:ctx(),origin:{...p},previousPosition:{...p},position:{...p},
    direction:{x:1,y:0},speed:a.projectile.speed,distanceRemaining:a.projectile.maxDistance,ageMs:0,maxAgeMs:a.projectile.maxAge,facing:m.ordinaryAttack.facing};
  validateMapRuntime(runtime);
}

test('snapshot v4 normalizes a private departure, cancels body/ball with cooldown and retains reaction/count/RNG',()=>{
  const r=fixture({kind:'free',attackType:2,hitMs:2000}),m=engage(r);m.combat.skillHitCount=2;beginMobOrdinaryOccupancy(r.plan,m,0,'right');projectileAtBirth(r);reaction(r,{amount:101});
  const original=structuredClone(r.mobs),rng=structuredClone(r.attackRngState);const candidate=prepareMapRuntimeDeparture(r),s=candidate.snapshot;
  assert.deepEqual(r.mobs,original);assert.equal(candidate.runtime.mobs[0].ordinaryAttack,null);assert.equal(candidate.runtime.mobs[0].projectile,null);assert.equal(candidate.runtime.mobs[0].ai.cooldownRemainingMs,1000);
  assert.equal(s.formatVersion,4);assert.equal(s.mobs[0].ai.targetSessionToken,'session-a');assert.equal(s.mobs[0].combat.pose,'hit');assert.equal(s.mobs[0].combat.skillHitCount,2);assert.deepEqual(s.attackRngState,rng);
  for(const key of ['ordinaryAttack','projectile','sceneEpoch','contextRevision','eventId'])assert.equal(JSON.stringify(s).includes(`"${key}"`),false,key);
  assert.ok(Object.isFrozen(s.mobs[0].ai));
  const restored=restoreSnapshot(r.plan,s,{combatContext:ctx({sceneEpoch:8,contextRevision:9})});assert.equal(restored.kind,'restored');
  assert.deepEqual(first(restored.runtime).ai.target,ctx({sceneEpoch:8,contextRevision:9}));assert.equal(first(restored.runtime).projectile,null);assert.equal(first(restored.runtime).ordinaryAttack,null);
  assert.deepEqual(first(restored.runtime).combat.recoil,m.combat.recoil);assert.equal(first(restored.runtime).ai.cooldownRemainingMs,1000);
  const foreign=restoreSnapshot(r.plan,s,{combatContext:ctx({playerSessionToken:'session-b'})}).runtime;
  assert.equal(first(foreign).ai.target,null);assert.equal(first(foreign).ai.aggroRemainingMs,0);assert.equal(first(foreign).combat.skillHitCount,2);assert.equal(first(foreign).combat.pose,'hit');
});

test('complete snapshots reject corrupt AI/reaction/motion, unknown fields, legacy versions and partial populations',()=>{
  for(const kind of ['ground','free','stationary']){
    const r=fixture({kind});reaction(r,{amount:101});const s=captureSnapshot(r);
    const mutations=[s=>{s.formatVersion=3;},s=>{s.formatVersion=2;},s=>{s.formatVersion=1;},s=>{s.mobs=[];},s=>{s.mobs.push(s.mobs[0]);},
      s=>{s.mobs[0].ai.targetSessionToken='';},s=>{s.mobs[0].ai.targetSessionToken=null;},s=>{s.mobs[0].ai.aggroRemainingMs=12020;},
      s=>{s.mobs[0].ai.attackCursor=8;},s=>{s.mobs[0].ai.nextAttackSerial=0;},s=>{s.mobs[0].ai.target={...ctx()};},
      s=>{s.mobs[0].combat.reactionRemainingMs++;},s=>{s.mobs[0].combat.pose='attack';},s=>{s.mobs[0].ordinaryAttack=null;},
      s=>{s.mobs[0].combat.recoil.elapsedMs=325;},s=>{s.mobs[0].combat.life='dying';}];
    if(kind==='free')mutations.push(s=>{s.mobs[0].motion.worldX=100000;},s=>{s.mobs[0].motion.velocityY=1;});
    if(kind==='ground')mutations.push(s=>{s.mobs[0].motion.distancePx=-1;});
    for(const mutate of mutations){const bad=structuredClone(s);mutate(bad);assert.equal(restoreSnapshot(r.plan,bad,{combatContext:ctx()}).kind,'invalid-snapshot');assert.throws(()=>copyMapRuntimeSnapshot(r.plan,bad));}
    assert.deepEqual(captureSnapshot(r),s);
  }
});

test('active state rejects inconsistent cast phase, target, serial and projectile fields',()=>{
  const r=fixture({kind:'stationary',attackType:2});engage(r);beginMobOrdinaryOccupancy(r.plan,first(r),0,'right');projectileAtBirth(r);
  for(const mutate of [r=>{first(r).ordinaryAttack.target.contextRevision++;},r=>{first(r).ordinaryAttack.serial=first(r).ai.nextAttackSerial;},
    r=>{first(r).actionElapsedMs++;},r=>{first(r).projectile.direction.x=0;},r=>{first(r).projectile.position.worldX++;},
    r=>{first(r).projectile.distanceRemaining=NaN;},r=>{first(r).projectile.castSerial++;}]){
    const bad={...r,mobs:structuredClone(r.mobs)};mutate(bad);assert.throws(()=>validateMapRuntime(bad));
  }
  first(r).ai.nextAttackSerial=Number.MAX_SAFE_INTEGER;disengageMobCombat(r.plan,first(r));engage(r).ai.cooldownRemainingMs=0;
  assert.throws(()=>beginMobOrdinaryOccupancy(r.plan,first(r),0,'left'),/serial exhausted/);
});

test('accepted occupancy alone advances cursor/serial, and cancelling a remaining ball preserves patrol phase',()=>{
  const r=fixture({kind:'stationary',attackType:0,multiAttacks:true}),m=engage(r);
  beginMobOrdinaryOccupancy(r.plan,m,0,'left');assert.equal(m.ai.attackCursor,1);assert.equal(m.ai.nextAttackSerial,2);
  assert.throws(()=>beginMobOrdinaryOccupancy(r.plan,m,1,'right'),/closed/);assert.equal(m.ai.nextAttackSerial,2);
  disengageMobCombat(r.plan,m);engage(r).ai.cooldownRemainingMs=0;
  beginMobOrdinaryOccupancy(r.plan,m,1,'right');assert.equal(m.ai.attackCursor,0);assert.equal(m.ordinaryAttack.serial,2);assert.equal(m.ai.nextAttackSerial,3);
  const ball=fixture({kind:'stationary',attackType:2}),b=engage(ball);beginMobOrdinaryOccupancy(ball.plan,b,0,'right');projectileAtBirth(ball);
  b.ordinaryAttack=null;b.combat.pose='patrol';b.action='stand';b.actionElapsedMs=70;
  const snapshot=captureSnapshot(ball);assert.equal(snapshot.mobs[0].actionElapsedMs,70);assert.equal(snapshot.mobs[0].ai.cooldownRemainingMs,1000);assert.ok(b.projectile);
});

test('bounded batch equals actual per-tick inputs and failures retain only previously committed ticks',()=>{
  const a=fixture({kind:'free',swim:1}),b=fixture({kind:'free',swim:1});engage(a);engage(b);
  const inputs=Array.from({length:16},(_,i)=>({atMs:(i+1)*20,context:ctx(),player:player(160-i*2,100),protectionActive:false}));
  const outputs=inputs.map(input=>stepMobCombatTick(a,input));assert.deepEqual(stepMobCombatTicks(b,inputs),outputs);assert.deepEqual(captureSnapshot(b),captureSnapshot(a));
  const before=structuredClone(b.mobs);assert.throws(()=>stepMobCombatTick(b,inputs.at(-1)),/exactly 20/);assert.deepEqual(b.mobs,before);
  const bad={atMs:340,context:ctx(),player:player(NaN,0),protectionActive:false};assert.throws(()=>stepMobCombatTick(b,bad));assert.deepEqual(b.mobs,before);assert.equal(b.simulationTimeMs,320);
  assert.throws(()=>stepMobCombatTicks(b,Array(17).fill(bad)));
  const direct=fixture({kind:'stationary'});engage(direct);
  const input={context:ctx(),player:player(150,50),protectionActive:false};
  decideMobCombat(direct,input);const blocked=first(direct).ai.blockedMs;
  assert.throws(()=>decideMobCombat(direct,input),/already taken/);assert.equal(first(direct).ai.blockedMs,blocked);
  assert.throws(()=>stepMobCombatTicks(b,[{...inputs[0],atMs:340},{...bad,atMs:360}]));assert.equal(b.simulationTimeMs,340);
});

test('inactive v4 cache retains frozen timers, complete dead populations, TTL/LRU and generation identity',()=>{
  let cache=createMapStateCache(MAP_STATE_CACHE_DEVELOPMENT_CONFIG);const sources=[];
  for(let i=0;i<4;i++){
    const r=fixture({kind:'stationary',mapId:`22200000${i}`});reaction(r,{terminal:true,count:3,amount:1});
    if(i%2===0)while(first(r).combat.life==='dying')stepMobSimulation(r);
    sources.push(r);cache=planTransition(cache,{sourcePlan:r.plan,sourceSnapshot:captureSnapshot(r),targetMapId:'999999999'},i*100);
  }
  assert.equal(cache.entries.length,3);assert.equal(peek(cache,sources[0].plan.mapId,sources[0].plan.compatibilityStamp,400).kind,'miss');
  const r=sources[3],hit=peek(cache,r.plan.mapId,r.plan.compatibilityStamp,10000);assert.equal(hit.kind,'hit');
  const snapshot=JSON.stringify(hit.entry.snapshot);const restored=restoreSnapshot(r.plan,hit.entry.snapshot,{combatContext:ctx({sceneEpoch:20})});
  assert.equal(restored.kind,'restored');assert.equal(first(restored.runtime).combat.life,'dying');assert.equal(first(restored.runtime).combat.skillHitCount,3);
  assert.equal(first(restored.runtime).instanceId,first(r).instanceId);assert.equal(JSON.stringify(hit.entry.snapshot),snapshot);
  assert.equal(peek(cache,r.plan.mapId,r.plan.compatibilityStamp,300300).kind,'miss');
});

test('all 122 actual maps initialize, tick and round-trip complete v4 snapshots without changing compatibility/content',async()=>{
  const ids=(await import('../content-build/mob-ordinary-attack-adoption.mjs')).M85_MAP_IDS;let total=0;
  for(const mapId of ids){
    const built=await buildCanonicalAdventureMapSimulationPlanContent({mapId,formatVersion:4,ordinaryContent:ordinary});
    const r=createMapRuntime(built.plan,createMapInstanceAllocator(),{combatContext:ctx()});
    tick(r,player(0,0));const saved=captureSnapshot(r),restored=restoreSnapshot(built.plan,saved,{combatContext:ctx({sceneEpoch:2})});
    assert.equal(restored.kind,'restored');assert.deepEqual(captureSnapshot(restored.runtime),saved);total+=saved.mobs.length;
  }
  assert.ok(total>2000);
});

test('Snatch pulls on low damage, stops short, and blocks pursuit for 50 ticks',()=>{
  for (const kind of ['ground','free','stationary']) {
    const runtime=fixture({kind}), mob=first(runtime);
    const pos=()=>mobPosition(runtime.plan,mob);
    const start=pos();
    applyMobCombatReaction(runtime.plan,mob,{eventId:'1:1',targetInstanceId:mob.instanceId,action:'hit1',
      restart:true,direction:1,recoil:'preserve',terminal:false,clearTargetEffects:false,
      motion:{kind:'pull',x:110,y:50,stop:50},stunMs:1000},1,ctx());
    for (let n=1;n<=49;n++) {
      stepMobSimulation(runtime);
      assert.equal(mob.combat.pose,'hit');
      assert.equal(mob.combat.stunMs,1000-20*n);
    }
    near(pos().worldX,kind==='stationary'?start.worldX:60);
    assert.equal(mob.combat.recoil,null);
    stepMobSimulation(runtime);
    assert.equal(mob.combat.stunMs,undefined);
    assert.equal(mob.combat.pose,'patrol');
    validateMapRuntime(runtime);
  }
});

test('fist displacements stay on the supported route and clear after one step',()=>{
  const runtime=fixture(),mob=first(runtime);
  applyMobCombatReaction(runtime.plan,mob,{eventId:'1:1',targetInstanceId:mob.instanceId,action:'hit1',
    restart:true,direction:-1,recoil:'replace',terminal:false,clearTargetEffects:false,
    motion:{kind:'punch',dx:-27}},1,ctx());
  stepMobSimulation(runtime);
  near(mobPosition(runtime.plan,mob).worldX,10);
  assert.equal(mob.combat.recoil,null);
  assert.equal(mob.combat.stunMs,undefined);
});
