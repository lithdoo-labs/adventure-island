import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCanonicalMobOrdinaryAttackContent } from '../../../scripts/pwa/read-mob-ordinary-attack-content.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../../../scripts/pwa/read-adventure-map-simulation-plan.mjs';
import { buildCanonicalAdventureFieldPlanContent } from '../../../scripts/pwa/read-adventure-field-plan.mjs';
import { buildCanonicalAdventureSkillContent } from '../../../scripts/pwa/read-adventure-skill-content.mjs';
import { assertPublishedPlayerAttackContent } from '../../../scripts/pwa/validate-player-attack-content.mjs';
import { buildCanonicalAdventureAvatarContent } from '../../../scripts/pwa/read-adventure-fsdb.mjs';
import { projectAvatarFromPlan } from '../../../components/ms-avatar/src/plan-projection.mjs';
import { contactContent } from '../../../test/contact-content-harness.mjs';
import { loadSkillPresentationPlan,createPresentationState,advancePresentation,admitSkill,applyAdmission } from '../skill-presentation.mjs';
import { createMapSession } from '../map-session.mjs';
import { createMapCombatRuntime,nextCombatContext } from '../map-combat-runtime.mjs';
import { createContactRandomSequence,createContactRandom } from '../contact-random.mjs';
import { createAttackRandomSequence } from '../player-attack-random.mjs';
import { prepareContactVisuals } from '../contact-runtime.mjs';
import { mobPosition,captureSnapshot,validateMapRuntime } from '../map-runtime-state.mjs';
import { createMovementState } from '../movement-sim.mjs';
import { applySceneEpochToRenderRoot } from '../portal-scene-epoch.mjs';
import { beginMobOrdinaryOccupancy } from '../mob-combat-state.mjs';

const ordinary=await buildCanonicalMobOrdinaryAttackContent();
const plans=await Promise.all(['200010000','200030000','222010401','230030100'].map(async mapId=>{
  const {plan:mobPlan}=await buildCanonicalAdventureMapSimulationPlanContent({mapId,formatVersion:4,ordinaryContent:ordinary});
  return (await buildCanonicalAdventureFieldPlanContent({mapId,mobPlan})).plan;
}));
const content=assertPublishedPlayerAttackContent((await buildCanonicalAdventureSkillContent({playerAttackFormat:2})).entries,{formatVersion:2});
const avatarBuilt=await buildCanonicalAdventureAvatarContent();
const avatar=projectAvatarFromPlan(avatarBuilt.plan,{expressionPlans:avatarBuilt.feedbackPlans});
const skillPlan=await loadSkillPresentationPlan(contactContent,null,{includeDamageGlyphs:true}),visuals=prepareContactVisuals(avatar,skillPlan);
const ctx=(edit={})=>({playerId:'player:adventure',playerSessionToken:'combat-test',sceneEpoch:1,contextRevision:0,...edit});
function setup({words=Array(20).fill(200),plan=plans[0],skillHitCount=0,cache={maxInactiveMaps:3,inactiveTtlMs:300000}}={}){
  const session=createMapSession(cache),candidate=session.prepare(plan,applySceneEpochToRenderRoot(plan.root,1),plan.fieldState.player,1,0,undefined,ctx());
  session.publish(candidate,()=>{});const runtime=session.active.runtime;runtime.attackRngState=createAttackRandomSequence(Array(20).fill(1));
  runtime.mobs.forEach(m=>m.combat.skillHitCount=skillHitCount);
  const owner=createMapCombatRuntime(session,runtime,{contentPlan:content,resultRandom:createContactRandomSequence({id:'result',words}),jitterRandom:createContactRandom({id:'jitter',seed:7})});
  const mob=runtime.mobs.find(m=>runtime.plan.templates.find(t=>t.templateId===m.templateId).ordinaryAttacks.some(a=>a.sourceType===2))??runtime.mobs[0];
  const point=mobPosition(runtime.plan,mob),movement=createMovementState({worldX:point.worldX-50,worldY:point.worldY,facing:'right',segments:runtime.plan.footholdCollisionPlan.segments});
  const presentation=createPresentationState(1);presentation.activeBody.key=avatar.key;
  return {session,runtime,owner,mob,movement,presentation,plan};
}
function args(w,extra={}){return {ready:true,ordinaryPrepared:true,travelPending:false,previousPlayer:w.movement,movement:w.movement,
  presentation:w.presentation,fieldState:{...w.plan.fieldState,player:{...w.plan.fieldState.player,...w.movement,locomotion:'stand'}},avatar,skillPlan,visuals,...extra};}
function tick(w,extra={}){const result=w.owner.step(args(w,extra));advancePresentation(w.presentation,{deltaMs:20});return result;}
function engage(w){w.mob.ai.target={...w.runtime.combatContext};w.mob.ai.aggroRemainingMs=12000;}

test('one formal candidate advances map motion, AI, ordinary and incoming exactly once; prepare/failure/stale do not install half a tick',()=>{
  const w=setup();engage(w);const before=JSON.stringify(w.runtime),state=w.owner.state;
  const attack=w.owner.attack,ordinaryFeedback=w.owner.ordinary;
  const prepared=w.owner.prepareTick(args(w));assert.equal(JSON.stringify(w.runtime),before);assert.equal(w.owner.state,state);
  assert.equal(prepared.runtime.simulationTimeMs,20);assert.ok(Object.isFrozen(prepared.runtime.mobs));
  assert.throws(()=>w.owner.prepareTick(args(w),()=>{throw Error('feedback preflight');}),/feedback preflight/);
  assert.equal(JSON.stringify(w.runtime),before);assert.equal(w.owner.state,state);
  assert.equal(w.owner.attack,attack);assert.equal(w.owner.ordinary,ordinaryFeedback);
  const second=w.owner.prepareTick(args(w));second.commit();assert.equal(w.runtime.simulationTimeMs,20);assert.equal(w.owner.state.nextTick,1);
  assert.throws(()=>prepared.commit(),/stale/);assert.throws(()=>second.commit(),/stale/);validateMapRuntime(w.runtime);
});

test('travel/load readiness gates only new starts; an accepted ball and cooldown continue on actual ticks',()=>{
  const w=setup();engage(w);const a=w.runtime.plan.templates.find(t=>t.templateId===w.mob.templateId).ordinaryAttacks.find(a=>a.sourceType===2);
  tick(w,{travelPending:true});assert.equal(w.mob.ordinaryAttack,null);
  tick(w,{ordinaryPrepared:false});assert.equal(w.runtime.mobs.find(m=>m.instanceId===w.mob.instanceId).ordinaryAttack,null);
  // Capture a real adopted projectile start; feedback is initialized before it is accepted.
  for(let i=0;i<150&&!w.runtime.mobs.find(m=>m.instanceId===w.mob.instanceId).projectile;i++)tick(w);
  const m=w.runtime.mobs.find(m=>m.instanceId===w.mob.instanceId);assert.ok(m.ordinaryAttack||m.projectile,a.action);
  const age=m.projectile?.ageMs??m.ordinaryAttack.ageMs,cursor=w.owner.state.resultRandom.cursor;
  tick(w,{ready:false,ordinaryPrepared:false,travelPending:true});const n=w.runtime.mobs.find(n=>n.instanceId===m.instanceId);
  assert.ok(!n.projectile||n.projectile.ageMs>=age);assert.equal(w.owner.state.resultRandom.cursor,cursor);
});

test('same-map publication failure preserves target/cast/ball/RNG; success cancels and rebinds without resetting casualties',()=>{
  const w=setup({skillHitCount:2});engage(w);for(let i=0;i<12;i++)tick(w);
  const source=w.runtime.mobs.find(m=>m.instanceId===w.mob.instanceId);
  const before=JSON.stringify(w.runtime),incoming=w.owner.state,change={kind:'teleport',context:nextCombatContext(w.owner.context)};
  const ticket=w.owner.prepareTransition(change);assert.equal(JSON.stringify(w.runtime),before);
  assert.throws(()=>w.owner.publishTransition(ticket,()=>{throw Error('replace failed');}),/replace failed/);
  assert.equal(JSON.stringify(w.runtime),before);assert.equal(w.owner.state,incoming);
  w.owner.publishTransition(ticket,()=>{});const m=w.runtime.mobs.find(m=>m.instanceId===source.instanceId);
  assert.equal(m.combat.skillHitCount,2);assert.equal(m.ordinaryAttack,null);assert.equal(m.projectile,null);
  assert.equal(w.owner.context.contextRevision,1);assert.equal(m.ai.target.contextRevision,1);
  assert.equal(w.owner.state.resultRandom,incoming.resultRandom);assert.equal(w.owner.state.protectionRemainingMs,incoming.protectionRemainingMs);
  assert.equal(w.owner.state.numbers.length,0);assert.throws(()=>w.owner.publishTransition(ticket,()=>assert.fail()),/stale/);
  tick(w);assert.equal(w.runtime.simulationTimeMs,260);
});

test('cross-map source normalization installs after target acceptance; return restores frozen v4 memory under fresh scene/revision',()=>{
  const w=setup({skillHitCount:2});engage(w);tick(w);const id=w.mob.instanceId;
  let m=w.runtime.mobs.find(m=>m.instanceId===id);
  const oldContext=w.owner.context,ticket=w.owner.prepareTransition({kind:'scene',context:nextCombatContext(oldContext,2)});
  const b=w.session.prepare(plans[1],applySceneEpochToRenderRoot(plans[1].root,2),plans[1].fieldState.player,2,100,ticket.runtime,ticket.context);
  const original=JSON.stringify(w.runtime),state=w.owner.state;
  assert.throws(()=>w.owner.publishTransition(ticket,()=>{throw Error('target rejected');}),/target rejected/);assert.equal(JSON.stringify(w.runtime),original);assert.equal(w.owner.state,state);
  w.owner.publishTransition(ticket,()=>w.session.publish(b,()=>{}));assert.equal(w.owner.state,null);
  const context=nextCombatContext(ticket.context,3),back=w.session.prepare(plans[0],applySceneEpochToRenderRoot(plans[0].root,3),plans[0].fieldState.player,3,200,undefined,context);
  assert.equal(back.cacheResult,'restored');const returned=back.next.runtime;m=returned.mobs.find(m=>m.instanceId===id);
  assert.equal(returned.simulationTimeMs,20);assert.equal(m.combat.skillHitCount,2);assert.equal(m.ordinaryAttack,null);assert.equal(m.projectile,null);
  assert.equal(m.ai.target.sceneEpoch,3);assert.equal(m.ai.target.contextRevision,2);assert.equal(m.ai.target.playerSessionToken,oldContext.playerSessionToken);
  assert.ok(m.ai.cooldownRemainingMs>=1000);assert.notEqual(back.next.bindings[id].bodyKey,w.session.active.bindings[id]?.bodyKey);
});

test('stale departure is rejected before publication; Frame close invalidates pending work and drops targets/balls',()=>{
  const w=setup();engage(w);tick(w);const ticket=w.owner.prepareTransition({kind:'teleport',context:nextCombatContext(w.owner.context)});
  tick(w);assert.throws(()=>w.owner.publishTransition(ticket,()=>assert.fail('must reject first')),/stale/);
  const pending=w.owner.prepareTick(args(w));w.owner.close();assert.equal(w.owner.state,null);assert.equal(w.runtime.combatContext,null);
  assert.ok(w.runtime.mobs.every(m=>m.ai.target===null&&m.ordinaryAttack===null&&m.projectile===null));
  assert.throws(()=>pending.commit(),/closed/);w.session.close(300);assert.equal(w.session.active,null);
});

test('third real V settlement wins over a due ordinary release in the same formal tick, and dying casualties survive return',()=>{
  const w=setup({skillHitCount:2});engage(w);tick(w);
  const id=w.mob.instanceId;while(w.presentation.elapsedMs<600)tick(w,{ready:false,ordinaryPrepared:false});
  const m=w.runtime.mobs.find(m=>m.instanceId===id),position=mobPosition(w.runtime.plan,m);
  assert.equal(m.ordinaryAttack.ageMs,580);
  w.movement=createMovementState({worldX:position.worldX+100,worldY:position.worldY,facing:'left',segments:w.runtime.plan.footholdCollisionPlan.segments});
  applyAdmission(w.presentation,admitSkill(w.presentation,{button:'west',locomotion:'stand',plan:skillPlan,facing:'left'}),skillPlan);
  w.owner.bodyChanged();
  const admission=admitSkill(w.presentation,{button:'north',locomotion:'stand',plan:skillPlan,facing:'left'});assert.equal(admission.accepted,true);
  applyAdmission(w.presentation,admission,skillPlan);w.owner.admit(w.presentation.activeCast,{ready:true,crossMapPreparing:false});
  const rng=w.owner.state.resultRandom;let last;
  while(w.presentation.elapsedMs<880)last=tick(w,{ready:false,ordinaryPrepared:false});
  const dead=w.runtime.mobs.find(m=>m.instanceId===id);assert.equal(dead.combat.life,'dying');assert.equal(dead.combat.skillHitCount,3);
  assert.equal(dead.ordinaryAttack,null);assert.equal(dead.projectile,null);assert.equal(dead.ai.target,null);
  assert.equal(last.source.candidates.some(c=>c.sourceInstanceId===id),false);assert.equal(w.owner.state.resultRandom,rng);
  assert.ok(!w.owner.ordinary.effects.some(e=>e.sourceInstanceId===id));
  const ticket=w.owner.prepareTransition({kind:'scene',context:nextCombatContext(w.owner.context,2)});
  const b=w.session.prepare(plans[1],applySceneEpochToRenderRoot(plans[1].root,2),plans[1].fieldState.player,2,1000,ticket.runtime,ticket.context);
  w.owner.publishTransition(ticket,()=>w.session.publish(b,()=>{}));
  const back=w.session.prepare(plans[0],applySceneEpochToRenderRoot(plans[0].root,3),plans[0].fieldState.player,3,1100,undefined,nextCombatContext(ticket.context,3));
  const restored=back.next.runtime.mobs.find(m=>m.instanceId===id);assert.equal(restored.combat.life,'dying');assert.equal(restored.combat.skillHitCount,3);
});

test('committed pursuit crosses formal candidates; rejected decisions cannot replace it',async()=>{
  const plan=plans[2];
  const w=setup({plan});engage(w);const id=w.mob.instanceId,position=()=>mobPosition(w.runtime.plan,w.runtime.mobs.find(m=>m.instanceId===id));const start=position();
  w.movement=createMovementState({worldX:start.worldX+240,worldY:start.worldY,facing:'left',segments:w.runtime.plan.footholdCollisionPlan.segments});
  tick(w,{ready:false});assert.equal(position().worldX,start.worldX,'initial owner has no uncommitted intent');
  const before=position().worldX,pending=w.owner.prepareTick(args(w,{ready:false}));assert.ok(mobPosition(w.runtime.plan,pending.runtime.mobs.find(m=>m.instanceId===id)).worldX>before);assert.equal(position().worldX,before);
  assert.throws(()=>w.owner.prepareTick(args(w,{ready:false}),()=>{throw Error('reject-pursuit');}),/reject-pursuit/);assert.equal(position().worldX,before);
  pending.commit();assert.ok(position().worldX>before);assert.throws(()=>pending.commit(),/stale/);
  const oldGoal=w.movement;w.movement=createMovementState({worldX:position().worldX-240,worldY:start.worldY,facing:'right',segments:w.runtime.plan.footholdCollisionPlan.segments});
  assert.throws(()=>w.owner.prepareTick(args(w,{ready:false}),()=>{throw Error('reject-opposite');}),/reject-opposite/);w.movement=oldGoal;
  const p=position().worldX;tick(w,{ready:false});assert.ok(position().worldX>p,'rejected opposite goal did not install');
});

test('Portal rejection preserves pursuit; accepted context change clears old intents and redecides',async()=>{
  const plan=plans[2];
  const w=setup({plan});engage(w);const id=w.mob.instanceId,position=()=>mobPosition(w.runtime.plan,w.runtime.mobs.find(m=>m.instanceId===id));const start=position();
  w.movement=createMovementState({worldX:start.worldX+240,worldY:start.worldY,facing:'left',segments:w.runtime.plan.footholdCollisionPlan.segments});tick(w,{ready:false});
  const ticket=w.owner.prepareTransition({kind:'teleport'});assert.throws(()=>w.owner.publishTransition(ticket,()=>{throw Error('portal-reject');}),/portal-reject/);
  const p=position().worldX;tick(w,{ready:false});assert.ok(position().worldX>p,'failed publication retains previous intent');
  const next=w.owner.prepareTransition({kind:'teleport'}),pending=w.owner.prepareTick(args(w,{ready:false}));w.owner.publishTransition(next,()=>{});assert.throws(()=>pending.commit(),/stale/);
  const q=position().worldX;w.movement=createMovementState({worldX:q-240,worldY:start.worldY,facing:'right',segments:w.runtime.plan.footholdCollisionPlan.segments});tick(w,{ready:false});assert.equal(position().worldX,q,'old-context intent cleared');tick(w,{ready:false});assert.ok(position().worldX<q,'new context recomputes goal');
  w.owner.bodyChanged();const z=position().worldX;tick(w,{ready:false});assert.equal(position().worldX,z,'body reset clears pending movement decision');
});

test('formal simultaneous ordinary/contact geometry selects one incoming and preserves exact 75-tick protection',async()=>{
  const {buildContactTickInput,contactMobPositions}=await import('../contact-runtime.mjs');const {contactPairIntersection}=await import('../contact-geometry.mjs');
  const plan=plans[3];const w=setup({plan});engage(w);const id=w.mob.instanceId,def=w.runtime.plan.templates.find(t=>t.templateId===w.mob.templateId).ordinaryAttacks[0],p=mobPosition(w.runtime.plan,w.mob);
  w.movement=createMovementState({worldX:p.worldX+5,worldY:p.worldY,facing:'left',segments:w.runtime.plan.footholdCollisionPlan.segments});
  const near=w.movement;w.movement=createMovementState({worldX:p.worldX+80,worldY:p.worldY,facing:'left',segments:w.runtime.plan.footholdCollisionPlan.segments});tick(w);w.movement=near;const active=w.runtime.mobs.find(m=>m.instanceId===id);assert.ok(active.ordinaryAttack);active.ordinaryAttack.ageMs=def.releaseAgeMs-20;active.actionElapsedMs=Math.min(def.releaseAgeMs-20,def.bodyDurationMs-1);
  const previousMobs=contactMobPositions(w.runtime),prepared=w.owner.prepareTick(args(w));const legacy=buildContactTickInput({...args(w),state:w.owner.state,runtime:prepared.runtime,previousMobs});const same=legacy.candidates.find(c=>c.instanceId===id);
  assert.ok(same.frame.eligible&&contactPairIntersection(legacy.player.frame,legacy.player.motion,same.frame,same.motion),'same source has actual eligible contact geometry');
  assert.ok(prepared.source.candidates.some(c=>c.sourceInstanceId===id));assert.equal(prepared.outcome.sourceKind,'ordinary');assert.equal(prepared.outcome.sourceInstanceId,id);prepared.commit();assert.equal(w.owner.state.protectionRemainingMs,1480);const first=prepared.outcome;
  for(let i=1;i<75;i++){const r=tick(w);assert.equal(r.outcome,null,'protection remains closed on intervening tick '+i);}
  const next=tick(w);assert.ok(next.outcome);assert.equal(next.outcome.tick-first.tick,75);assert.equal(w.owner.state.eventSequence,2);assert.equal(w.owner.state.resultRandom.cursor,2);
});
