import {mobDefinition} from '../../hosts/logical-definitions.mjs';
/** Resolve monster actions, projectile geometry and incoming candidates after player motion. */
import { admittedSkillBinding, isImmunity, hasOrdinaryCombat } from './mob-skill-content.mjs';
import { freezeDeep, list, number, oneOf, record, requireMob } from './mob-contract.mjs';
import { validateContactMotion, validateContactShape, validateContactPoint } from '../contact/contact-geometry.mjs';
import { beginMobOrdinaryOccupancy, combatMobPosition, disengageMobCombat, decideMobCombat,
  finishMobOrdinaryOccupancy, finishMobSkill, sameMobTargetContext, validateMobTargetContext, mobOrdinaryGeometryReaches, mobSkillGeometryReaches } from './mob-combat-state.mjs';
import { validateMapRuntime, spawnSkillMobs } from '../../map/map-runtime-state.mjs';
import { incomingHitContext, incomingMobSources, stepIncomingHitTick, synchronizeIncomingHitSequence, setIncomingHitAdmission } from '../contact/incoming-hit-state.mjs';
import { applyContactOutcomeToMovement } from '../contact/contact-impulse.mjs';
import { selectMobContactFrame } from '../contact/contact-frame-selection.mjs';

import { drawTileWord, rollSkillProbability } from './mob-skill-random.mjs';

function createMist(runtime, binding, index, cast, point) {
  const {lt,rb,time}=binding.sourceFields, right=cast.facing==='right';
  const box={left:point.worldX+(right ? -rb[0] : lt[0]),right:point.worldX+(right ? -lt[0] : rb[0]),
    top:point.worldY+lt[1],bottom:point.worldY+rb[1]};
  const tiles=[];
  for (let x=box.left;x<box.right;x+=35+drawTileWord(runtime)%20) tiles.push({x,variant:drawTileWord(runtime)%11});
  return {box,tiles,index,serial:cast.serial,remainingMs:time*1000,inside:false};
}

const xy = value => ({ worldX: value.worldX, worldY: value.worldY });
const lexical = (a,b) => a < b ? -1 : a > b ? 1 : 0;
export function ordinaryPlayerWorldRect(player) {
  const r = player.frame.mainRect; if (r === null) return null;
  const p = player.motion.current, right = player.frame.facing === 'right';
  return { left: p.worldX + (right ? -r.right : r.left), right: p.worldX + (right ? -r.left : r.right),
    top: p.worldY + r.top, bottom: p.worldY + r.bottom };
}
export const ordinaryPointInside = (p,r) => r !== null && p.worldX > r.left && p.worldX < r.right && p.worldY > r.top && p.worldY < r.bottom;

/** Exact open rectangle slab interval, using CURRENT shape/facing and relative player translation. */
export function ordinaryRelativeSegmentIntersection(previous, current, player) {
  validateContactPoint(previous); validateContactPoint(current); validateContactShape(player.frame); validateContactMotion(player.motion);
  const r = player.frame.mainRect; if (r === null) return null;
  const right = player.frame.facing === 'right';
  const bounds = { left: right ? -r.right : r.left, right: right ? -r.left : r.right, top: r.top, bottom: r.bottom };
  const fromPlayer = player.motion.discontinuous ? player.motion.current : player.motion.previous;
  const a = { x: previous.worldX - fromPlayer.worldX, y: previous.worldY - fromPlayer.worldY };
  const b = { x: current.worldX - player.motion.current.worldX, y: current.worldY - player.motion.current.worldY };
  let enter = 0, exit = 1;
  for (const [axis,low,high] of [['x',bounds.left,bounds.right],['y',bounds.top,bounds.bottom]]) {
    const delta = b[axis] - a[axis];
    if (delta === 0) { if (a[axis] <= low || a[axis] >= high) return null; continue; }
    const first = (low - a[axis]) / delta, last = (high - a[axis]) / delta;
    enter = Math.max(enter, Math.min(first,last)); exit = Math.min(exit, Math.max(first,last));
    if (enter >= exit) return null;
  }
  if (exit <= 0 || enter >= 1) return null;
  const middle = (enter + exit) / 2;
  return { kind: 'ordinary-projectile', enter, exit,
    point: { worldX: previous.worldX + (current.worldX - previous.worldX) * middle,
      worldY: previous.worldY + (current.worldY - previous.worldY) * middle } };
}
function validateOrdinaryInput(runtime, input) {
  record(input, ['context','tick','geometryRevision','player','ready','ordinaryPrepared','travelPending']);
  validateMobTargetContext(input.context);
  requireMob(sameMobTargetContext(runtime.combatContext,input.context), 'stale ordinary context');
  number(input.tick,0,Number.MAX_SAFE_INTEGER,true); number(input.geometryRevision,0,Number.MAX_SAFE_INTEGER,true);
  for (const flag of ['ready','ordinaryPrepared','travelPending']) oneOf(input[flag],[true,false]);
  record(input.player,['targetId','frame','motion','numberAnchor']);
  requireMob(input.player.targetId === input.context.playerId, 'foreign ordinary target');
  validateContactShape(input.player.frame); validateContactMotion(input.player.motion);
  if (input.player.numberAnchor !== null) validateContactPoint(input.player.numberAnchor);
  requireMob(hasOrdinaryCombat(runtime.plan),'ordinary attacks require a combat-enabled map'); validateMapRuntime(runtime);
}
const phaseClocks = new WeakMap();

/** Phases 3/4 only, on the owner's PRIVATE draft after motion and committed player attacks. */
export function stepMobOrdinaryAttacks(runtime,input) {
  validateOrdinaryInput(runtime,input);
  requireMob(phaseClocks.get(runtime) !== runtime.simulationTimeMs, 'ordinary phase already executed for this tick');
  const worldRect = ordinaryPlayerWorldRect(input.player), candidates = [], starts = [], sourceEffects = [], retiredProjectiles = [], skillReleases = [];
  const plan = runtime.plan, placements = new Map(plan.placements.map(p=>[p.placementId,p]));
  for (const mob of runtime.mobs) if (mob.summon) placements.set(mob.placementId,mob.summon.placement);
  const mobs = [...runtime.mobs].sort((a,b)=>placements.get(a.placementId).sourceOrder-placements.get(b.placementId).sourceOrder||lexical(a.placementId,b.placementId));
  const candidate = (mob,definition,serial,intersection,sourcePoint) => {
    const p=placements.get(mob.placementId);
    candidates.push({kind:'ordinary',tick:input.tick,geometryRevision:input.geometryRevision,sceneEpoch:input.context.sceneEpoch,
      contextRevision:input.context.contextRevision,targetSessionToken:input.context.playerSessionToken,
      sourceInstanceId:mob.instanceId,sourcePlacementId:mob.placementId,sourceOrder:p.sourceOrder,castSerial:serial,
      action:definition.action,sourceType:definition.sourceType,intersection,sourcePoint:{...sourcePoint},
      numberAnchor:input.player.numberAnchor?{...input.player.numberAnchor}:null});
  };
  for (const mob of mobs) {
    if (mob.combat.life !== 'alive') continue;
    const source = xy(combatMobPosition(plan,mob)), ai=mob.ai;
    if (!sameMobTargetContext(ai.target,input.context) || ai.aggroRemainingMs===0
      || Math.hypot(input.player.motion.current.worldX-source.worldX,input.player.motion.current.worldY-source.worldY)>plan.ordinaryPolicy.disengageDistancePx) {
      if (ai.target || mob.ordinaryAttack || mob.projectile) disengageMobCombat(plan,mob);
      continue;
    }
    const template=plan.templates.find(t=>t.templateId===mob.templateId), oldBall=mob.projectile;
    const cast=mob.skill?.cast;
    if(cast){
      const binding=admittedSkillBinding(template,cast.bindingIndex);
      if(cast.ageMs===mobDefinition(binding).events[0].atMs && input.ready && !input.travelPending
          && mobSkillGeometryReaches(binding,source,cast.facing,worldRect)){
        if (isImmunity(binding)) {
          if (!mob.skill.immunityMs) {
            mob.skill.immunityMs=binding.sourceFields.time*1000;
            if (template.skillBindings.length>1) {
              mob.skill.immunityIndex=cast.bindingIndex;
              mob.skill.immunitySerial=cast.serial;
            }
          }
        }
        else if (binding.family==='summon') spawnSkillMobs(runtime,mob,binding);
        else if (binding.family==='mist') {
          if (rollSkillProbability(runtime,binding.probabilityPercent)) mob.skill.mist=createMist(runtime,binding,cast.bindingIndex ?? 0,cast,source);
        }
        else skillReleases.push({binding,templateId:mob.templateId,instanceId:mob.instanceId,serial:cast.serial});
      }
      continue;
    }
    if (!mob.ordinaryAttack && !oldBall && ai.cooldownRemainingMs===0 && mob.combat.pose==='patrol'
      && mob.combat.reactionRemainingMs===0 && !mob.combat.recoil && input.ready && !input.travelPending && worldRect!==null) {
      const p=placements.get(mob.placementId), px=input.player.motion.current.worldX;
      const facing=px<source.worldX?'left':px>source.worldX?'right':mob.motion.kind==='free'?mob.motion.facing:p.facing;
      const bindings=template.skillBindings ?? [];
      let index=-1;
      for (let offset=0;offset<bindings.length;offset++) {
        const i=((mob.skill.cursor ?? 0)+offset)%bindings.length;
        if (!(i===0 ? mob.skill.cooldownMs : mob.skill.extraCooldowns?.[i-1])
          && mobSkillGeometryReaches(bindings[i],source,facing,worldRect)) {index=i;break;}
      }
      const binding=bindings[index], skillReady=Boolean(binding);
      if(skillReady && (!mob.skill.ordinaryFirst || !input.ordinaryPrepared || !template.ordinaryAttacks.some(a=>mobOrdinaryGeometryReaches(a,source,facing,worldRect)))){
        requireMob(mob.skill.nextSerial<Number.MAX_SAFE_INTEGER,'skill serial exhausted');
        mob.skill.cast={serial:mob.skill.nextSerial++,ageMs:0,facing,target:{...ai.target}};
        mob.skill.ordinaryFirst=true;
        if (bindings.length>1) {
          mob.skill.cast.bindingIndex=index;
          mob.skill.cursor=(index+1)%bindings.length;
          mob.skill.extraCooldowns ??= Array(bindings.length-1).fill(0);
        }
        if (index===0) mob.skill.cooldownMs=binding.cooldownMs;
        else mob.skill.extraCooldowns[index-1]=binding.cooldownMs;
        mob.combat.pose='skill';mob.action=binding.action;mob.actionElapsedMs=0;
        if(mob.motion.kind==='free')mob.motion.velocityX=mob.motion.velocityY=0;
        continue;
      }
      for (let offset=0;input.ordinaryPrepared && offset<template.ordinaryAttacks.length;offset++) {
        const index=(ai.attackCursor+offset)%template.ordinaryAttacks.length, definition=template.ordinaryAttacks[index];
        if (!mobOrdinaryGeometryReaches(definition,source,facing,worldRect)) continue;
        const a=beginMobOrdinaryOccupancy(plan,mob,index,facing);
        if(mob.skill)mob.skill.ordinaryFirst=false;
        starts.push({sourceInstanceId:mob.instanceId,castSerial:a.serial,action:definition.action,facing,ageMs:0});break;
      }
    }
    const a=mob.ordinaryAttack;
    if (a) {
      const definition=template.ordinaryAttacks[a.actionIndex];
      if (!a.effectResolved && definition.effectStartAgeMs!==null && a.ageMs>=definition.effectStartAgeMs) {
        a.effectResolved=true;sourceEffects.push({sourceInstanceId:mob.instanceId,castSerial:a.serial,action:definition.action,
          facing:a.facing,sourcePoint:{...source},ageMs:0});
      }
      if (!a.releaseResolved && a.ageMs>=definition.releaseAgeMs) {
        a.releaseResolved=true;
        if (worldRect!==null) {
          if (definition.sourceType<2) {
            if (mobOrdinaryGeometryReaches(definition,source,a.facing,worldRect)) candidate(mob,definition,a.serial,
              {kind:definition.sourceType===0?'ordinary-rectangle':'ordinary-circle'},source);
          } else {
            const g=definition.geometry, origin={worldX:source.worldX+g.sp[0]*(a.facing==='right'?-1:1),worldY:source.worldY+g.sp[1]};
            if (ordinaryPointInside(origin,worldRect)) candidate(mob,definition,a.serial,
              {kind:'ordinary-projectile-birth',enter:0,exit:0,point:{...origin}},source);
            else {
              const dx=(worldRect.left+worldRect.right)/2-origin.worldX,dy=(worldRect.top+worldRect.bottom)/2-origin.worldY,length=Math.hypot(dx,dy);
              requireMob(length>0,'invalid projectile aim');
              mob.projectile={castSerial:a.serial,target:{...a.target},origin,previousPosition:{...origin},position:{...origin},direction:{x:dx/length,y:dy/length},
                speed:definition.projectile.speed,distanceRemaining:definition.projectile.maxDistance,ageMs:0,maxAgeMs:definition.projectile.maxAge,facing:a.facing};
            }
          }
        }
      }
    }
    if (oldBall) {
      const index=(ai.attackCursor+template.ordinaryAttacks.length-1)%template.ordinaryAttacks.length, definition=template.ordinaryAttacks[index];
      requireMob(definition.projectile && definition.projectile.speed===oldBall.speed && definition.projectile.maxAge===oldBall.maxAgeMs,'projectile definition/cursor mismatch');
      const distance=Math.min(oldBall.speed*plan.ordinaryPolicy.tickMs/1000,oldBall.distanceRemaining);
      oldBall.previousPosition={...oldBall.position};oldBall.distanceRemaining=Math.max(0,oldBall.distanceRemaining-distance);oldBall.ageMs+=plan.ordinaryPolicy.tickMs;
      const travelled=definition.projectile.maxDistance-oldBall.distanceRemaining;
      oldBall.position={worldX:oldBall.origin.worldX+oldBall.direction.x*travelled,worldY:oldBall.origin.worldY+oldBall.direction.y*travelled};
      const intersection=ordinaryRelativeSegmentIntersection(oldBall.previousPosition,oldBall.position,input.player);
      if (intersection) candidate(mob,definition,oldBall.castSerial,intersection,source);
      if (intersection || oldBall.distanceRemaining===0 || oldBall.ageMs>=oldBall.maxAgeMs) {
        retiredProjectiles.push({sourceInstanceId:mob.instanceId,castSerial:oldBall.castSerial,reason:intersection?'hit-attempt':'expired'});mob.projectile=null;
      }
    }
  }
  phaseClocks.set(runtime,runtime.simulationTimeMs);
  return freezeDeep({candidates,starts,sourceEffects,retiredProjectiles,...(plan.formatVersion===5 && {skillReleases})});
}

/** Atomic after-motion candidate. Nothing here integrates physics or advances player/outgoing clocks. */
export function prepareMobIncomingTick(runtime,state,input) {
  record(input,['context','tick','geometryRevision','player','candidates','ready','ordinaryPrepared','travelPending','movement','eventSequence']);
  list(input.candidates,128);
  requireMob(sameMobTargetContext(incomingHitContext(state),input.context),'stale incoming owner context');
  validateMapRuntime(runtime);
  const baseState=setIncomingHitAdmission(synchronizeIncomingHitSequence(state,input.eventSequence),input.ready?'ready':'loading');
  const base={skillRandom:runtime.skillRandom,mobs:JSON.stringify(runtime.mobs),random:JSON.stringify(runtime.attackRngState),context:{...runtime.combatContext},
    player:JSON.stringify(input.player),movement:JSON.stringify(input.movement),
    time:runtime.simulationTimeMs,plan:runtime.plan,generation:runtime.instanceGeneration};
  const draft={...runtime,mobs:structuredClone(runtime.mobs),combatContext:runtime.combatContext?{...runtime.combatContext}:null};
  const ai=decideMobCombat(draft,{context:input.context,player:{...input.player.motion.current,facing:input.player.frame.facing,
    mainRect:input.player.frame.mainRect},protectionActive:baseState.protectionRemainingMs>0});
  const ordinary=stepMobOrdinaryAttacks(draft,{context:input.context,tick:input.tick,geometryRevision:input.geometryRevision,
    player:input.player,ready:input.ready,ordinaryPrepared:input.ordinaryPrepared,travelPending:input.travelPending});
  const contacts=input.candidates.map(c=>{
    const mob=draft.mobs.find(m=>m.instanceId===c.instanceId);if(!mob)return c;
    const current=xy(combatMobPosition(draft.plan,mob));
    return {...c,active:c.active&&mob.combat.life==='alive',frame:selectMobContactFrame(draft.plan,mob),
      motion:{...c.motion,current,previous:c.motion.discontinuous?current:c.motion.previous}};
  });
  const rect=ordinaryPlayerWorldRect(input.player);
  let entry;
  for (const mob of draft.mobs) {
    const area=mob.skill?.mist;
    if (!area) continue;
    const box=area.box, inside=Boolean(rect && rect.left<box.right && rect.right>box.left && rect.top<box.bottom && rect.bottom>box.top);
    if (inside && !area.inside && !entry && input.ready && !input.travelPending) {
      entry={selected:{sourcePlacementId:mob.placementId,instanceId:mob.instanceId,motion:{current:combatMobPosition(draft.plan,mob)}},
        intersection:{left:Math.max(rect.left,box.left),right:Math.min(rect.right,box.right),top:Math.max(rect.top,box.top),bottom:Math.min(rect.bottom,box.bottom)},
        binding:admittedSkillBinding(draft.plan.templates.find(t=>t.templateId===mob.templateId),area.index)};
    }
    area.inside=inside;
  }
  const result=stepIncomingHitTick(baseState,{tick:input.tick,sceneEpoch:input.context.sceneEpoch,geometryRevision:input.geometryRevision,
    context:input.context,player:input.player,candidates:contacts,ordinaryCandidates:ordinary.candidates,sources:incomingMobSources(draft)},entry);
  const movement=applyContactOutcomeToMovement(input.movement,result.outcome);
  for (const mob of draft.mobs) {
    finishMobOrdinaryOccupancy(draft.plan,mob);
    if(mob.skill?.cast){
      const binding=admittedSkillBinding(draft.plan.templates.find(t=>t.templateId===mob.templateId),mob.skill.cast.bindingIndex);
      if(mob.skill.cast.ageMs===mobDefinition(binding).bodyExitAgeMs)finishMobSkill(draft.plan,mob);
    }
  }
  validateMapRuntime(draft);
  for (const mob of draft.mobs) freezeDeep(mob);Object.freeze(draft.mobs);Object.freeze(draft.combatContext);Object.freeze(draft);
  let consumed=false;
  const assertCurrent=()=>requireMob(!consumed && runtime.plan===base.plan && runtime.instanceGeneration===base.generation
    && runtime.skillRandom===base.skillRandom && runtime.simulationTimeMs===base.time && sameMobTargetContext(runtime.combatContext,base.context)
    && JSON.stringify(input.player)===base.player && JSON.stringify(input.movement)===base.movement
    && JSON.stringify(runtime.mobs)===base.mobs && JSON.stringify(runtime.attackRngState)===base.random,'stale ordinary/incoming source candidate');
  return Object.freeze({...result,runtime:draft,movement,ordinary,ai,mistHit:result.outcome?.sourceKind==='mob-mist' ? entry.binding : null,assertCurrent,
    commitSources(){assertCurrent();if (draft.skillRandom) runtime.skillRandom=draft.skillRandom;runtime.mobs=structuredClone(draft.mobs);runtime.combatContext={...draft.combatContext};consumed=true;}});
}
