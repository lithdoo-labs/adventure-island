/** Stage player and monster combat on the map's shared 20 ms simulation clock. */
import { hasOrdinaryCombat } from './mob-skill-content.mjs';
import { MAX_CATCH_UP_TICKS } from '../../../../lrss/movement/simulation-scheduler.mjs';
import { requireMob } from './mob-contract.mjs';
import { createContactRandom } from './contact-random.mjs';
import { rollSkillProbability } from './mob-skill-random.mjs';
import { createIncomingHitState, incomingHitContext, resetIncomingHitContext } from './incoming-hit-state.mjs';
import { buildContactTickInput, contactMobPositions } from './contact-runtime.mjs';
import { prepareMapBusinessCandidate, stepMapAttackTick } from './map-attack-runtime.mjs';
import { prepareMapRuntimeDeparture } from './map-runtime-state.mjs';
import { stepMobSimulation } from './mob-simulation.mjs';
import { disengageMobCombat, sameMobTargetContext, validateMobTargetContext } from './mob-combat-state.mjs';
import { createPlayerAttackRuntime, admitPlayerAttack, cancelPlayerAttackRuntime, stepPlayerAttackRuntime } from './player-attack-runtime.mjs';
import { prepareMobIncomingTick } from './mob-ordinary-attack-runtime.mjs';
import { createMobOrdinaryFeedback, stepMobOrdinaryFeedback, clearMobOrdinaryFeedback, pruneMobOrdinaryFeedback } from './mob-ordinary-feedback.mjs';

export function nextCombatContext(context,sceneEpoch=context.sceneEpoch) {
  validateMobTargetContext(context);
  const next={...context,sceneEpoch,contextRevision:context.contextRevision+1};validateMobTargetContext(next);return next;
}

// Releases are already ordered by placement. A live slot ignores every same-family application.
function tickSlot(slot) {
  if (!slot || slot.remainingMs <= 20) return null;
  return Object.freeze({ ...slot, remainingMs: slot.remainingMs - 20, elapsedMs: slot.elapsedMs + 20 });
}

function advanceControls(prior, releases, runtime) {
  const next = { seal: tickSlot(prior.seal), slow: tickSlot(prior.slow), stun: tickSlot(prior.stun), applicationSequence: prior.applicationSequence };
  next.playerEffects = prior.playerEffects.map(tickSlot).filter(Boolean);
  next.dispelReleased = false;
  for (const { binding, templateId, instanceId, serial } of releases ?? []) {
    const { family, skillId, level, durationMs, activeMotionScale, probabilityPercent } = binding;
    if (family === 'banish') {
      if (!next.banish && rollSkillProbability(runtime, probabilityPercent)) next.banish=binding;
      continue;
    }
    if (family === 'dispel') {
      if (!rollSkillProbability(runtime, probabilityPercent)) continue;
      requireMob(Number.isSafeInteger(next.applicationSequence + 1), 'skill application sequence exhausted');
      next.dispelReleased = true;
      next.playerEffects.push(Object.freeze({ family, affected: binding.clips.affected,
        applicationSequence: ++next.applicationSequence, elapsedMs: 0, remainingMs: binding.clips.affected.frames[0].durationMs }));
      continue;
    }
    requireMob(family === 'slow' || family === 'stun' || family === 'seal', 'unsupported control release');
    if (next[family] || !rollSkillProbability(runtime, probabilityPercent)) continue;
    requireMob(Number.isSafeInteger(next.applicationSequence + 1), 'control application sequence exhausted');
    const sourceFact = Object.freeze({ mapId: runtime.plan.mapId, generation: runtime.instanceGeneration, templateId, instanceId, serial });
    next[family] = Object.freeze({ family, skillId, level, applicationSequence: ++next.applicationSequence,
      elapsedMs: 0, remainingMs: durationMs, durationMs, activeMotionScale, sourceFact, affected: binding.clips.affected });
  }
  return next;
}

export function createMapCombatRuntime(session,runtime,{contentPlan,incomingState,resultRandom,jitterRandom,eventSequence=0,atMs=0,controls}={}) {
  requireMob(hasOrdinaryCombat(runtime.plan) && runtime.combatContext,'formal combat requires a combat-enabled map and context');
  if(!incomingState && (!resultRandom||!jitterRandom)){
    const seeds=globalThis.crypto.getRandomValues(new Uint32Array(2));
    resultRandom??=createContactRandom({id:'contact:result',seed:seeds[0]});jitterRandom??=createContactRandom({id:'contact:jitter',seed:seeds[1]});
  }
  let incoming=incomingState??createIncomingHitState({context:runtime.combatContext,resultRandom,jitterRandom,eventSequence});
  requireMob(sameMobTargetContext(incomingHitContext(incoming),runtime.combatContext),'foreign combat incoming context');
  let attack=createPlayerAttackRuntime(runtime,{contentPlan,sceneEpoch:runtime.combatContext.sceneEpoch,atMs,eventSequence});
  let ordinary=createMobOrdinaryFeedback(runtime),sequence=eventSequence,revision=0,closed=false;
  // Previous committed decision only; never cache a prepared/rejected candidate's intent.
  let pursuitIntents=[];
  let { slow=null, stun=null, seal=null, applicationSequence=0 } = controls ?? {};
  let playerEffects=controls?.arrivalEffects ?? [];
  const transitions=new WeakMap(),open=()=>requireMob(!closed,'combat runtime closed');
  const active=()=>{open();requireMob(session.active?.runtime===runtime,'retired combat map');};
  function reduceTick(draft, prior, args) {
    const baseIncoming=args.bodyChanged ? resetIncomingHitContext(prior.state,{kind:'body'}) : prior.state;
    const previousMobs=contactMobPositions(draft);
    stepMobSimulation(draft,20,{combatIntents:prior.pursuitIntents.filter(i=>sameMobTargetContext(i.target,draft.combatContext))});
    const privateSession={active:{runtime:draft},settleAttack:(state,input,feedback)=>stepMapAttackTick(draft,state,input,feedback)};
    const outgoing=stepPlayerAttackRuntime(privateSession,prior.attack,{presentation:args.presentation,player:args.fieldState.player,eventSequence:prior.eventSequence,
      atMs:prior.attack.state.atMs+20,morphExpired:args.morphExpired});
    const legacy=buildContactTickInput({...args,state:baseIncoming,runtime:draft,previousMobs});
    const source=prepareMobIncomingTick(draft,baseIncoming,{context:draft.combatContext,tick:legacy.tick,geometryRevision:legacy.geometryRevision,
      player:legacy.player,candidates:legacy.candidates,ready:args.ready,ordinaryPrepared:args.ordinaryPrepared,
      travelPending:args.travelPending??false,movement:args.movement,eventSequence:outgoing.eventSequence});
    source.commitSources();
    const control=advanceControls(prior,source.ordinary.skillReleases,draft);
    if (source.mistHit) {
      const affected=source.mistHit.clips.affected;
      control.playerEffects.push({family:'mist',affected,applicationSequence:++control.applicationSequence,elapsedMs:0,
        remainingMs:affected.frames.reduce((ms,f)=>ms+f.durationMs,0)});
    }
    const nextOrdinary=stepMobOrdinaryFeedback(prior.ordinary,source.runtime,{ordinary:source.ordinary,outcome:source.outcome,player:legacy.player,tick:legacy.tick});
    const dispelMorph=control.dispelReleased && args.presentation.activeBody.kind==='morph';
    const nextAttack=dispelMorph && outgoing.owner.state.cast ? {...outgoing.owner,dispelledCast:true} : outgoing.owner;
    const result={...control,dispelMorph,state:dispelMorph ? resetIncomingHitContext(source.state,{kind:'body'}) : source.state,
      movement:source.movement,outcome:source.outcome,reason:source.reason,ordinary:nextOrdinary,
      source:source.ordinary,attack:nextAttack,eventSequence:source.state.eventSequence,error:outgoing.error,
      pursuitIntents:source.ai.intents};
    return {result:Object.freeze(result), runtime:source.runtime.skillRandom === draft.skillRandom
      ? source.runtime : Object.freeze({...source.runtime,skillRandom:draft.skillRandom})};
  }
  const owner={
    get state(){return closed?null:incoming;},get attack(){return attack;},get ordinary(){return ordinary;},get eventSequence(){return sequence;},
    get context(){return runtime.combatContext;},get slow(){return slow;},get stun(){return stun;},get seal(){return seal;},
    get playerEffects(){return playerEffects;},
    admit(cast,admission){active();attack=admitPlayerAttack(attack,cast,admission);revision++;return attack;},
    bodyChanged(){
      active();const nextIncoming=resetIncomingHitContext(incoming,{kind:'body'});
      if (attack.dispelledCast) {incoming=nextIncoming;revision++;return;}
      const candidate=session.prepareBusiness(draft=>{
        const next=cancelPlayerAttackRuntime(attack,{runtime:draft});next.ticket.commit();
        return {attack:next,ordinary:pruneMobOrdinaryFeedback(ordinary,draft)};
      });candidate.commit();incoming=nextIncoming;attack=candidate.result.attack;ordinary=candidate.result.ordinary;pursuitIntents=[];revision++;
    },
    prepareTick(args,preflight){
      return owner.prepareTicks(1,()=>args,(result,draft)=>{preflight?.(result,draft);});
    },
    /** One publication per scheduler drain. Each player step sees the previous private tick. */
    prepareTicks(count,playerStep,afterTick){
      active();
      requireMob(Number.isInteger(count)&&count>=1&&count<=MAX_CATCH_UP_TICKS,'invalid combat tick batch');
      const stamp=revision, inputs=[];
      const fingerprint=args=>JSON.stringify([args.movement,args.presentation,args.fieldState]);
      let executed=0;
      const candidate=session.prepareBusiness(draft=>{
        let result={state:incoming,attack,ordinary,eventSequence:sequence,pursuitIntents,slow,stun,seal,applicationSequence,playerEffects};
        while(executed<count){
          const args=playerStep(result,executed);
          inputs.push([args,fingerprint(args)]);
          const tick=reduceTick(draft,result,args);
          result=tick.result;
          executed++;
          if(afterTick?.(result,tick.runtime)===false)break;
        }
        return result;
      });
      let consumed=false;
      const assertCurrent=()=>{active();requireMob(!consumed&&revision===stamp&&inputs.every(([args,base])=>fingerprint(args)===base),
        'stale combat tick');candidate.assertCurrent();};
      const publish=callback=>{
        assertCurrent();
        candidate.publish(callback);
        const result=candidate.result;
        attack=result.attack;ordinary=result.ordinary;incoming=result.state;sequence=result.eventSequence;
        slow=result.slow;stun=result.stun;seal=result.seal;applicationSequence=result.applicationSequence;playerEffects=result.playerEffects;
        pursuitIntents=result.pursuitIntents;revision++;consumed=true;
        return {...result,kind:'committed'};
      };
      return {runtime:candidate.runtime,...candidate.result,executed,prepareRender:candidate.prepareRender,assertCurrent,publish,commit:()=>publish(()=>{})};
    },
    step(args,preflight){return owner.prepareTick(args,preflight).commit();},
    /** Build source cancellation and incoming context reset without installing either. */
    prepareTransition({kind,context=nextCombatContext(runtime.combatContext)}){
      active();requireMob(kind==='scene'||kind==='teleport','invalid combat transition');
      const nextIncoming=resetIncomingHitContext(incoming,{kind,context}),stamp=revision;
      const work=draft=>{
        const cancelled=cancelPlayerAttackRuntime(attack,{numbers:true,runtime:draft});cancelled.ticket.commit();
        const normalized=prepareMapRuntimeDeparture(draft);draft.mobs=normalized.runtime.mobs;
        let nextAttack=cancelled,nextOrdinary=clearMobOrdinaryFeedback(ordinary);
        if(kind==='teleport'){
          const old=draft.combatContext;draft.combatContext={...context};
          for(const mob of draft.mobs)if(sameMobTargetContext(mob.ai.target,old))mob.ai.target={...context};
          nextAttack=createPlayerAttackRuntime(draft,{contentPlan,sceneEpoch:context.sceneEpoch,atMs:attack.state.atMs,
            eventSequence:sequence,lastCastSerial:attack.state.lastCastSerial});
          nextOrdinary=createMobOrdinaryFeedback(draft);
        }
        return {attack:nextAttack,ordinary:nextOrdinary};
      };
      // Cross-map publication replaces the active session before source normalization installs.
      const candidate=kind==='scene'?prepareMapBusinessCandidate(runtime,work):session.prepareBusiness(work);
      const ticket=Object.freeze({kind,context:Object.freeze({...context}),state:nextIncoming,runtime:candidate.runtime,
        attack:candidate.result.attack,ordinary:candidate.result.ordinary,
        controls:Object.freeze({seal,stun,slow,applicationSequence})});
      transitions.set(ticket,{candidate,stamp});return ticket;
    },
    assertTransition(ticket){active();const value=transitions.get(ticket);requireMob(value?.stamp===revision,'stale combat transition');value.candidate.assertCurrent();},
    publishTransition(ticket,publish){
      owner.assertTransition(ticket);const {candidate}=transitions.get(ticket);
      candidate.publish(()=>publish(ticket.state));incoming=ticket.state;attack=ticket.attack;ordinary=ticket.ordinary;
      pursuitIntents=[];playerEffects=[];revision++;transitions.delete(ticket);if(ticket.kind==='scene')closed=true;
    },
    close(){
      if(closed)return;closed=true;slow=stun=seal=null;revision++;
      for(const mob of runtime.mobs)disengageMobCombat(runtime.plan,mob);
      runtime.combatContext=null;ordinary=clearMobOrdinaryFeedback(ordinary);incoming=null;attack=null;pursuitIntents=[];
    },
  };
  return Object.freeze(owner);
}
