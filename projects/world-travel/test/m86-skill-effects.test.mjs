import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prepareReferenceSkills } from '../scripts/m86/prepare-reference-skills.mjs';
import { createSkillSessionOwner } from '../scripts/m86/reference-skills.mjs';
import { advanceControlledMovement } from '../scripts/m86/skill-effects.mjs';
import { createMovementStateForMap } from '../../../src/simulation/movement/movement-step.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../scripts/pwa/read-adventure-map-simulation-plan.mjs';
import { buildCanonicalAdventureFieldPlanContent } from '../scripts/pwa/read-adventure-field-plan.mjs';
import { sourceGameRoot } from '../scripts/source-build/test-support.mjs';
import { createContactRandom, drawContactAmount } from '../systems/adventure-map/combat/contact/contact-random.mjs';
import { createMapInstanceAllocator, createMapRuntime, mobPosition } from '../systems/adventure-map/map/map-runtime-state.mjs';
import { beginMobOrdinaryOccupancy } from '../systems/adventure-map/combat/mob/mob-combat-state.mjs';
import { stepMobSimulation } from '../systems/adventure-map/combat/mob/mob-simulation.mjs';
import { stepMobOrdinaryAttacks } from '../systems/adventure-map/combat/mob/mob-ordinary-attack-runtime.mjs';
import { selectMobContactFrame } from '../systems/adventure-map/combat/contact/contact-frame-selection.mjs';
import { incomingMobSources } from '../systems/adventure-map/combat/contact/incoming-hit-state.mjs';

const path = process.env.M86_COMPLETE_CANDIDATE;
const real = { skip: !path && 'requires complete DR-02 candidate' };
const maps = path && (await prepareReferenceSkills(path)).maps;
const physics = JSON.parse(await readFile(new URL('../content/[FSDB]adventure/[struct]physics.Default/physics.default.json', import.meta.url)));
const floor = { segments: [{ id:1, layer:1, platform:0, x1:-500, x2:500, y1:0, y2:0 }] };
const ropeCollisionPlan = { segments: [] };
const prepared = { movementConfig:physics, ropeCollisionPlan };
const localRect = { left:-40, right:40, top:-95, bottom:0 };
const body = (x,y) => ({ left:x-40, right:x+40, top:y-95, bottom:y });
const empty = { segments: [] };
function one(mode, held, scale, extra = {}) {
  const wet = mode.startsWith('water');
  const ground = mode.endsWith('ground');
  const mapEnvironment = { swim: Number(wet) };
  const footholdCollisionPlan = ground ? floor : empty;
  const movement = { ...createMovementStateForMap({ worldX:0, worldY:0, mapEnvironment,
    segments:footholdCollisionPlan.segments }), ...extra };
  if (mode === 'water-ground') Object.assign(movement, { grounded:true, mode:'ground',
    contact:{footholdId:1, layer:1, platform:0} });
  if (mode === 'rope' || mode === 'ladder') Object.assign(movement, { mode:'climb', ropeContact:{
    x:0, y1:-50, y2:50, page:1, uf:0, l:Number(mode === 'ladder') } });
  const state = { movement, rect:body(0,0) };
  advanceControlledMovement(state, { mapId:'test', mapEnvironment, footholdCollisionPlan }, prepared,
    { motion:{held, jumpPressed:held.includes('jump')} }, { activeMotionScale:scale, allowActiveMovement:scale !== 0 });
  return state.movement;
}
for (const mode of ['ground','air','water-ground','water','rope','ladder']) {
  test(mode + ' scales active drive and preserves neutral physics under stun', () => {
    const climb = ['rope','ladder'].includes(mode);
    const axis = climb ? 'worldY' : 'velocityX';
    const held = climb ? ['up'] : ['right'];
    const full = one(mode,held,1), slow = one(mode,held,0.8);
    assert.notEqual(full[axis],0);
    assert.ok(Math.abs(slow[axis] - full[axis]*0.8) < 0.0001);
    const drift = { velocityX:45, velocityY:60 };
    assert.deepEqual(one(mode,['left','down','jump'],0,drift), one(mode,[],1,drift));
    assert.deepEqual(one(mode,[],0.8,drift), one(mode,[],1,drift));
    if (!climb) assert.equal(slow.velocityY,full.velocityY);
  });
}
test('slow scales both swim keys and preserves water jump, ground jump and detach impulses', () => {
  for (const direction of ['up','down']) {
    assert.ok(Math.abs(one('water',[direction],0.8).velocityY - one('water',[direction],1).velocityY*0.8) < 1e-8);
  }
  for (const mode of ['ground','water','rope','ladder']) {
    const held = mode === 'ground' || mode === 'water' ? ['jump'] : ['jump','left'];
    assert.deepEqual(one(mode,held,0.8),one(mode,held,1));
  }
});

const token = 'dr04-effects';
function session(plan, point, options = {}) {
  const owner = createSkillSessionOwner(maps,plan,{ playerId:'player:adventure',token,
    rect:body(point.worldX,point.worldY), ...options });
  const tick = input => { const ticket = owner.prepare([input ?? {}]); owner.commit(ticket); return ticket.ticks[0]; };
  return { owner, tick };
}
test('real slow release affects the next committed ground step and a rejected ticket can be retried',real,async () => {
  const plan = maps.get('222010100'), p = plan.placements.find(p => p.templateId === '5100005');
  const movement = createMovementStateForMap({ ...p,segments:plan.footholdCollisionPlan.segments,mapEnvironment:plan.mapEnvironment });
  const field = (await buildCanonicalAdventureFieldPlanContent({...sourceGameRoot(),mapId:plan.mapId})).plan;
  const options = { movement,motionPlans:new Map([[plan.mapId,field]]) };
  const slowed = session(plan,movement,options), baseline = session(plan,movement,options);
  slowed.tick({positiveHit:p.placementId}); baseline.tick();
  assert.equal(slowed.tick().controls.activeMotionScale,1); baseline.tick();
  const input = {motion:{held:['right']}}, prior = slowed.owner.state;
  assert.throws(() => slowed.owner.prepare([input,{expectedTime:-1}]), /stale/);
  assert.equal(slowed.owner.state,prior);
  assert.equal(slowed.tick(input).controls.activeMotionScale,0.8); baseline.tick(input);
  assert.ok(slowed.owner.state.movement.velocityX > 0);
  assert.ok(slowed.owner.state.movement.velocityX < baseline.owner.state.movement.velocityX);
  assert.equal(slowed.owner.state.rect.left - prior.rect.left,slowed.owner.state.movement.worldX - prior.movement.worldX);
});
test('stun discards portal requests, permits accepted travel and rebuilds the destination motion',real,async () => {
  const plan = maps.get('200020000'), p = plan.placements.find(p => p.templateId === '3000001');
  const movement = createMovementStateForMap({ ...p,segments:plan.footholdCollisionPlan.segments,mapEnvironment:plan.mapEnvironment });
  const target = maps.get('222010100'), request = { mapId:target.mapId, point:{x:20,y:100,sourceIndex:0} };
  const fields = new Map(await Promise.all([plan,target].map(async p =>
    [p.mapId,(await buildCanonicalAdventureFieldPlanContent({...sourceGameRoot(),mapId:p.mapId})).plan])));
  for(let seed=1;seed<=24;seed++) {
    const s = session(plan,movement,{ seed,movement,motionPlans:fields });
    s.tick({positiveHit:p.placementId}); s.tick();
    if (!s.owner.state.session.slots.stun) continue;
    const before=s.owner.state.movement;
    s.tick({portalRequest:request,motion:{held:['left','jump'],jumpPressed:true}});
    assert.equal(s.owner.state.mapId,plan.mapId); assert.equal(s.owner.state.movement.facing,before.facing);
    assert.equal(s.tick({acceptedTravel:request}).controls.allowPortal,false);
    assert.equal(s.owner.state.mapId,target.mapId);
    assert.equal(s.owner.state.movement.worldY,s.owner.state.arrival.y);
    assert.equal(s.owner.state.movement.velocityX,0);
    s.tick(); assert.equal(s.owner.state.contact.sceneEpoch,1);
    return;
  }
  assert.fail('expected a successful stun');
});

test('mist MISS keeps the real water rope attached; a positive result releases it with one unscaled impulse',real,async () => {
  const plan=maps.get('230040200'), field=(await buildCanonicalAdventureFieldPlanContent({...sourceGameRoot(),mapId:plan.mapId})).plan;
  const rope=field.ropeCollisionPlan.segments[0], point={worldX:rope.x,worldY:Math.floor((rope.y1+rope.y2)/2)};
  const p=plan.placements.find(p=>p.templateId==='8141300');
  const movement={...createMovementStateForMap({...point,mapEnvironment:plan.mapEnvironment,segments:[]}),
    mode:'climb',locomotion:'climb',ropeContact:{...rope,ropeId:rope.id}};
  const covered=new Set();
  for(let seed=1;seed<=5000 && covered.size<2;seed++) {
    const rng=createContactRandom({id:'seed-preview',seed:(seed ^ 0x31dd5741) >>> 0});
    const kind=drawContactAmount(rng).amount ? 'damage' : 'miss';
    if(covered.has(kind)) continue;
    const s=session(plan,point,{seed,movement,motionPlans:new Map([[plan.mapId,field]])});
    s.tick({positiveHit:p.placementId,pose:{owner:p.placementId,x:point.worldX,y:point.worldY,facing:'left'}});
    for(let i=0;i<37;i++) s.tick();
    const before=s.owner.state.movement, event=s.tick().events.find(e=>e.kind==='mist-contact');
    if(!event) continue;
    covered.add(kind);
    const after=s.owner.state.movement;
    assert.equal(event.outcome.kind,kind); assert.equal(after.tickIndex,before.tickIndex+1);
    assert.equal(after.worldX,before.worldX); assert.equal(after.worldY,before.worldY);
    assert.equal(s.owner.state.contact.protectionRemainingMs,1480);
    if(kind==='miss') {
      assert.deepEqual(after.ropeContact,before.ropeContact); assert.equal(after.velocityY,0);
      assert.equal(event.outcome.impulseRequest,null);
    } else {
      assert.equal(after.ropeContact,null); assert.equal(after.mode,'swim');
      assert.equal(Math.abs(after.velocityX),270); assert.equal(after.velocityY,-270);
    }
  }
  assert.equal(covered.size,2);
});

test('actual M8.5 circle release, body frame and M8.6 mist compete for one outcome on map 230040200',real,async () => {
  const plan = maps.get('230040200');
  const ordinaryPlan = (await buildCanonicalAdventureMapSimulationPlanContent({mapId:plan.mapId,formatVersion:4})).plan;
  const context = {playerId:'player:adventure',playerSessionToken:token,sceneEpoch:0,contextRevision:0};
  const runtime = createMapRuntime(ordinaryPlan,createMapInstanceAllocator(),{combatContext:context});
  const [mist, source] = plan.placements.filter(p=>p.templateId==='8141300');
  const mob = runtime.mobs.find(m=>m.placementId===source.placementId);
  mob.ai.target = context; mob.ai.aggroRemainingMs = 12000;
  beginMobOrdinaryOccupancy(ordinaryPlan,mob,0,'left');
  const feet = mobPosition(ordinaryPlan,mob);
  const point = {worldX:feet.worldX,worldY:feet.worldY};
  const player = { targetId:context.playerId, frame:{mainRect:localRect,facing:'left',contactRects:[]},
    motion:{current:point,previous:point,discontinuous:false},numberAnchor:{...point,worldY:point.worldY-95} };
  let ordinary;
  for(let tick=1;tick<=48;tick++) {
    stepMobSimulation(runtime);
    ordinary = stepMobOrdinaryAttacks(runtime,{ context,tick,geometryRevision:0,player,ready:true,
      ordinaryPrepared:true,travelPending:false }).candidates;
  }
  assert.equal(ordinary.length,1); assert.equal(ordinary[0].sourceType,1);
  const contact = {instanceId:mob.instanceId,sourcePlacementId:source.placementId,sourceOrder:source.sourceOrder,
    sceneEpoch:0,active:true,frame:selectMobContactFrame(ordinaryPlan,mob),motion:player.motion};
  const frame = { tick:48,sceneEpoch:0,geometryRevision:0,player,sources:incomingMobSources(runtime),context,
    candidates:[contact],ordinaryCandidates:ordinary };
  for(const winner of ['ordinary','contact','mob-mist']) {
    const incomingFrame = {...frame,
      candidates:winner === 'mob-mist' ? [] : [contact],ordinaryCandidates:winner === 'ordinary' ? ordinary : []};
    let covered=false;
    for(let seed=1;seed<=24 && !covered;seed++) {
      const s=session(plan,point,{seed});
      for(let i=0;i<10;i++) s.tick();
      s.tick({positiveHit:mist.placementId,pose:{owner:mist.placementId,x:point.worldX,y:point.worldY,facing:'left'}});
      for(let i=0;i<37;i++) s.tick();
      const prior=s.owner.state;
      const preview=s.owner.prepare([{incomingFrame}]);
      if (!preview.ticks[0].events.some(e=>e.kind==='mist')) continue;
      if (winner === 'ordinary') {
        const death=s.owner.prepare([{retire:[source.placementId],incomingFrame}]);
        assert.equal(death.ticks[0].events.find(e=>e.outcome).outcome.sourceKind,'mob-mist');
        const closed=s.owner.prepare([{incomingFrame,travelPending:true}]);
        assert.equal(closed.state.contact.resultRandom.cursor,prior.contact.resultRandom.cursor);
        const noAnchor=s.owner.prepare([{incomingFrame:{...incomingFrame,player:{...player,numberAnchor:null},
          ordinaryCandidates:ordinary.map(c=>({...c,numberAnchor:null}))}}]);
        assert.equal(noAnchor.state.contact.eventSequence,0);
      }
      assert.throws(()=>s.owner.prepare([{incomingFrame:{...incomingFrame,tick:47}}]),/stale/);
      assert.equal(s.owner.state,prior);
      const retry=s.owner.prepare([{incomingFrame}]); assert.deepEqual(preview.state,retry.state);
      s.owner.commit(retry);
      const state=s.owner.state, room=state.rooms[plan.mapId], outcomes=retry.ticks[0].events.filter(e=>e.outcome);
      assert.equal(outcomes.length,1); assert.equal(outcomes[0].outcome.sourceKind,winner);
      assert.deepEqual(outcomes[0].outcome.numberAnchor,player.numberAnchor);
      assert.equal(state.contact.eventSequence,1); assert.equal(state.contact.numbers.length,1);
      assert.equal(state.contact.protectionRemainingMs,1480);
      assert.equal(room.areas[0].inside,true);
      assert.equal(room.effects.some(e=>e.branch==='affected'),winner==='mob-mist');
      assert.throws(()=>s.owner.commit(preview),/stale/);
      for(let i=0;i<75;i++) s.tick();
      assert.equal(s.owner.state.contact.protectionRemainingMs,0);
      assert.equal(s.owner.state.contact.eventSequence,1);
      covered=true;
    }
    assert.ok(covered,'expected a successful mist release for '+winner);
  }
});
