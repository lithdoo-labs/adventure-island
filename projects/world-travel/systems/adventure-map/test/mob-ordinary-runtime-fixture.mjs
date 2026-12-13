/** Pure geometry fixture: reviewed clip data, synthetic flat stationary placement and edited timing/range. */
import { buildCanonicalMobOrdinaryAttackContent } from '../../../scripts/pwa/read-mob-ordinary-attack-content.mjs';
import { projectionHash } from '../../../../../msc/components/ms-map-adapter/src/hash.mjs';
import { planInput } from './mob-plan-fixture.mjs';
import { buildMapSimulationPlan } from '../content-build/map-simulation-plan-build.mjs';
import { M85_MOB_POLICY, validateMapSimulationPlan } from '../map/map-simulation-plan.mjs';
import { M85_PLAYER_ATTACK_POLICY } from '../combat/player/player-attack-policy.mjs';
import { MOB_ORDINARY_POLICY } from '../combat/mob/mob-ordinary-attack-policy.mjs';
import { ordinaryBodyAppearance } from '../combat/mob/mob-ordinary-attack-plan.mjs';
import { createMapRuntime, createMapInstanceAllocator, mobPosition } from '../map/map-runtime-state.mjs';
import { createAttackRandomSequence } from '../combat/player/player-attack-random.mjs';
import { createIncomingHitState } from '../combat/contact/incoming-hit-state.mjs';
import { createContactRandom, createContactRandomSequence } from '../combat/contact/contact-random.mjs';
import { selectMobContactFrame } from '../combat/contact/contact-frame-selection.mjs';

export const reviewed=await buildCanonicalMobOrdinaryAttackContent();
export const context=(edit={})=>({playerId:'player:adventure',playerSessionToken:'ordinary-fixture',sceneEpoch:1,contextRevision:0,...edit});
export const rect=(left=-5,top=-20,right=5,bottom=0)=>({left,top,right,bottom});
export function player(worldX=10,worldY=50,{mainRect=rect(),previous,facing='left',numberAnchor,discontinuous=false}={}){
  const current={worldX,worldY};return {targetId:'player:adventure',frame:{facing,mainRect,contactRects:[]},
    motion:{previous:previous??current,current,discontinuous},numberAnchor:numberAnchor===undefined?{worldX,worldY:worldY-70}:numberAnchor};
}
export function fixture({family=0,templateId,action,dual=false,count=1,contact=false,noFlip=false,edit=()=>{},words=[101]}={}){
  const input=planInput();input.placements=[input.placements[2]];input.templateSources[2].record.info.bodyAttack=contact?1:0;
  const raw=structuredClone(buildMapSimulationPlan(input));delete raw.compatibilityStamp;
  Object.assign(raw,{formatVersion:4,policy:M85_MOB_POLICY,attackPolicy:M85_PLAYER_ATTACK_POLICY,ordinaryPolicy:MOB_ORDINARY_POLICY,ordinaryContentStamp:reviewed.plan.compatibilityStamp});
  const t=raw.templates[0],original=reviewed.plan.templates.find(t=>templateId?t.templateId===templateId:dual?t.ordinaryAttacks.length===2:t.ordinaryAttacks.some(a=>a.sourceType===family));
  t.artworkId=original.artworkId;t.ordinaryAttacks=structuredClone(dual?original.ordinaryAttacks:[original.ordinaryAttacks.find(a=>action?a.action===action:a.sourceType===family)]);
  t.auxiliaryResources=[];if(noFlip)t.mirroring='fixed';const auxiliary=new Map();
  for(const a of t.ordinaryAttacks){
    edit(a);a.releaseAgeMs=Math.max(20,Math.ceil(a.attackAfterMs/20)*20);a.bodyExitAgeMs=Math.max(Math.ceil(a.bodyDurationMs/20)*20,a.releaseAgeMs+20);
    if(a.projectile){a.projectile.maxDistance=a.geometry.radius;a.projectile.maxAge=Math.ceil(a.projectile.maxDistance/a.projectile.speed*1000/20)*20;}
    t.actions[a.action]=ordinaryBodyAppearance(a.body);t.attack.alpha[a.action]=a.body.frames.map(f=>f.alpha);
    t.contact.actions[a.action]=a.body.frames.map(f=>({sourceFrame:f.sourceFrame,bodyRectStatus:'source',mainRect:rect(),contactRects:[]}));
    for(const c of Object.values(a.clips))for(const f of c.frames)auxiliary.set(f.resource.key,{...f.resource,width:f.width,height:f.height});
  }
  t.auxiliaryResources=[...auxiliary.values()].sort((a,b)=>a.key.localeCompare(b.key));
  const placement=raw.placements[0];raw.placements=Array.from({length:count},(_,sourceOrder)=>({...structuredClone(placement),sourceOrder,placementId:`${raw.mapId}:${sourceOrder}`}));
  const plan=validateMapSimulationPlan({...raw,compatibilityStamp:projectionHash(raw)});
  return createMapRuntime(plan,createMapInstanceAllocator(),{combatContext:context(),attackRngState:createAttackRandomSequence(words)});
}
export const first=r=>r.mobs[0];
export function engage(r){for(const m of r.mobs){m.ai.target=context();m.ai.aggroRemainingMs=12000;}return first(r);}
export function incoming(words=[200],options={}){
  return createIncomingHitState({context:context(),admission:'ready',resultRandom:createContactRandomSequence({id:'result',words}),
    jitterRandom:createContactRandom({id:'jitter',seed:123}),...options});
}
export function sourceInput(r,p=player(),extra={}){
  return {context:context(),tick:r.simulationTimeMs/20,geometryRevision:0,player:p,ready:true,ordinaryPrepared:true,travelPending:false,...extra};
}
export function contacts(r){return r.mobs.map(m=>{
  const pos=mobPosition(r.plan,m),current={worldX:pos.worldX,worldY:pos.worldY},placement=r.plan.placements.find(p=>p.placementId===m.placementId);
  return {instanceId:m.instanceId,sourcePlacementId:m.placementId,sourceOrder:placement.sourceOrder,sceneEpoch:1,active:true,
    frame:selectMobContactFrame(r.plan,m),motion:{previous:current,current,discontinuous:false}};
});}
export function movement(p=player(),extra={}){
  return {...p.motion.current,velocityX:0,velocityY:0,medium:'land',grounded:true,contact:{id:1},ropeContact:null,seat:null,
    mode:'ground',locomotion:'stand',fallTerminalTicks:0,fallLanding:null,...extra};
}
export function preparedInput(r,s,p=player(),extra={}){
  return {...sourceInput(r,p),tick:s.nextTick,geometryRevision:s.geometryRevision,candidates:contacts(r),movement:movement(p),eventSequence:s.eventSequence,...extra};
}
export function setAge(r,age){
  const m=first(r),a=m.ordinaryAttack,def=r.plan.templates[0].ordinaryAttacks[a.actionIndex];a.ageMs=age;m.actionElapsedMs=Math.min(age,def.bodyDurationMs-1);
}
