/** M8.5 formal business owner. One private 20ms candidate; no rendering or extra wall clock. */
import { requireMob } from './mob-contract.mjs';
import { createContactRandom } from './contact-random.mjs';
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

export function createMapCombatRuntime(session,runtime,{contentPlan,incomingState,resultRandom,jitterRandom,eventSequence=0,atMs=0}={}) {
  requireMob(runtime.plan.formatVersion===4 && runtime.combatContext,'formal combat requires map v4 context');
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
  const transitions=new WeakMap(),open=()=>requireMob(!closed,'combat runtime closed');
  const active=()=>{open();requireMob(session.active?.runtime===runtime,'retired combat map');};
  const owner={
    get state(){return closed?null:incoming;},get attack(){return attack;},get ordinary(){return ordinary;},get eventSequence(){return sequence;},
    get context(){return runtime.combatContext;},
    admit(cast,admission){active();attack=admitPlayerAttack(attack,cast,admission);revision++;return attack;},
    bodyChanged(){
      active();const nextIncoming=resetIncomingHitContext(incoming,{kind:'body'});
      const candidate=session.prepareBusiness(draft=>{
        const next=cancelPlayerAttackRuntime(attack,{runtime:draft});next.ticket.commit();
        return {attack:next,ordinary:pruneMobOrdinaryFeedback(ordinary,draft)};
      });candidate.commit();incoming=nextIncoming;attack=candidate.result.attack;ordinary=candidate.result.ordinary;pursuitIntents=[];revision++;
    },
    /** Caller supplies the already computed player movement, exactly once per actual scheduler tick. */
    prepareTick(args,preflight){
      active();const stamp=revision,basePlayer=JSON.stringify({movement:args.movement,presentation:args.presentation,field:args.fieldState});
      const baseIncoming=args.bodyChanged?resetIncomingHitContext(incoming,{kind:'body'}):incoming;
      const candidate=session.prepareBusiness(draft=>{
        const previousMobs=contactMobPositions(draft);
        stepMobSimulation(draft,20,{combatIntents:pursuitIntents.filter(i=>sameMobTargetContext(i.target,draft.combatContext))});
        const privateSession={active:{runtime:draft},settleAttack:(state,input,feedback)=>stepMapAttackTick(draft,state,input,feedback)};
        const outgoing=stepPlayerAttackRuntime(privateSession,attack,{presentation:args.presentation,player:args.fieldState.player,eventSequence:sequence,
          atMs:attack.state.atMs+20,morphExpired:args.morphExpired});
        const legacy=buildContactTickInput({...args,state:baseIncoming,runtime:draft,previousMobs});
        const source=prepareMobIncomingTick(draft,baseIncoming,{context:draft.combatContext,tick:legacy.tick,geometryRevision:legacy.geometryRevision,
          player:legacy.player,candidates:legacy.candidates,ready:args.ready,ordinaryPrepared:args.ordinaryPrepared,
          travelPending:args.travelPending??false,movement:args.movement,eventSequence:outgoing.eventSequence});
        const nextOrdinary=stepMobOrdinaryFeedback(ordinary,source.runtime,{ordinary:source.ordinary,outcome:source.outcome,player:legacy.player,tick:legacy.tick});
        const result={state:source.state,movement:source.movement,outcome:source.outcome,reason:source.reason,ordinary:nextOrdinary,
          source:source.ordinary,attack:outgoing.owner,eventSequence:source.state.eventSequence,error:outgoing.error,
          pursuitIntents:source.ai.intents};
        preflight?.(result,source.runtime);source.commitSources();return Object.freeze(result);
      });
      let consumed=false;
      const assertCurrent=()=>{active();requireMob(!consumed&&revision===stamp
        &&JSON.stringify({movement:args.movement,presentation:args.presentation,field:args.fieldState})===basePlayer,'stale combat tick');candidate.assertCurrent();};
      return {runtime:candidate.runtime,...candidate.result,assertCurrent,commit(){assertCurrent();candidate.commit();
        attack=candidate.result.attack;ordinary=candidate.result.ordinary;incoming=candidate.result.state;sequence=candidate.result.eventSequence;
        pursuitIntents=candidate.result.pursuitIntents;revision++;consumed=true;
        return {...candidate.result,kind:'committed'};}};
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
        attack:candidate.result.attack,ordinary:candidate.result.ordinary});
      transitions.set(ticket,{candidate,stamp});return ticket;
    },
    assertTransition(ticket){active();const value=transitions.get(ticket);requireMob(value?.stamp===revision,'stale combat transition');value.candidate.assertCurrent();},
    publishTransition(ticket,publish){
      owner.assertTransition(ticket);const {candidate}=transitions.get(ticket);
      candidate.publish(()=>publish(ticket.state));incoming=ticket.state;attack=ticket.attack;ordinary=ticket.ordinary;
      pursuitIntents=[];revision++;transitions.delete(ticket);if(ticket.kind==='scene')closed=true;
    },
    close(){
      if(closed)return;closed=true;revision++;
      for(const mob of runtime.mobs)disengageMobCombat(runtime.plan,mob);
      runtime.combatContext=null;ordinary=clearMobOrdinaryFeedback(ordinary);incoming=null;attack=null;pursuitIntents=[];
    },
  };
  return Object.freeze(owner);
}
