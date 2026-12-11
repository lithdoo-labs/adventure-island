import { mobPlacement } from "./mob-placement.mjs";
/** Player-session contact ownership. No renderer, wall clock or map-cache state. */
import { createContactState, setContactAdmission, synchronizeContactSequence, resetContactContext, stepContactTick } from './contact-state.mjs';
import { createContactRandom } from './contact-random.mjs';
import { selectMobContactFrame, selectPlayerContactFrame } from './contact-frame-selection.mjs';
import { applyContactOutcomeToMovement } from './contact-impulse.mjs';
import { mobPosition } from './map-runtime-state.mjs';
import { buildBodyVisualPlan, bodyNumberAnchor } from './body-visual-plan.mjs';
import { projectContactFeedbackAttrs } from './contact-feedback-projection.mjs';
import { findAvatarActionClip, projectAvatarLocomotionAttrs } from './avatar-locomotion.mjs';
import { morphRenderNode, presentationPhase } from './skill-presentation.mjs';
import { createIncomingHitState, incomingHitContext, setIncomingHitAdmission, synchronizeIncomingHitSequence, resetIncomingHitContext } from './incoming-hit-state.mjs';
import { prepareMobIncomingTick } from './mob-ordinary-attack-runtime.mjs';
import { MobContractError, requireMob } from './mob-contract.mjs';
import { sameMobTargetContext } from './mob-combat-state.mjs';

const point = value => ({ worldX: value.worldX, worldY: value.worldY });

export function contactMobPositions(runtime) {
  return new Map((runtime?.mobs ?? []).map(mob => [mob.instanceId, point(mobPosition(runtime.plan, mob))]));
}

/** Same selection drives contact anchors and visible feedback; compile only on body-plan change. */
export function prepareContactVisuals(avatar, skillPlan) {
  if (!skillPlan?.contact || !skillPlan.damageGlyphs?.length) throw new TypeError('contact requires prepared player and damage plans');
  const avatarVisual = buildBodyVisualPlan(avatar);
  // Renderer owns facial animation. Current catalogs have invariant visual bounds
  // across its facial frames; reject content that would need a new timing ABI.
  for (const actions of Object.values(avatarVisual.expressions)) for (const frames of Object.values(actions)) {
    for (const faces of frames) if (faces.some(face => face.top !== faces[0].top || face.height !== faces[0].height)) {
      throw new TypeError('contact anchor requires invariant expression bounds');
    }
  }
  const morph = morphRenderNode({key:'contact:visual:morph',action:'stand',facing:'left',
    timing:{'frame-index':'0','elapsed-ms':'0'},actions:skillPlan.morph.actions,sceneEpoch:0});
  return {avatar:avatarVisual,morph:buildBodyVisualPlan(morph)};
}

export function contactBodySelection(state, presentation, fieldState, avatar, plan) {
  const locomotion = projectAvatarLocomotionAttrs(fieldState);
  const context = {locomotion:fieldState.player.locomotion,avatarAction:locomotion.action,
    ropeLadder:fieldState.movement?.ropeContact?.l === 1,
    avatarClip:presentation.activeCast?.body?.clip ?? findAvatarActionClip(avatar,locomotion.action),plan};
  const phase = presentationPhase(presentation,context);
  const feedback = projectContactFeedbackAttrs(state,{bodyKind:phase.bodyKind,
    locomotion:context.locomotion,skillActive:presentation.activeCast != null,
    bodyAttrs:{action:phase.action,facing:phase.facing ?? locomotion.facing,opacity:phase.opacity,...phase.timing},
    actionClips:{alert:findAvatarActionClip(avatar,'alert')}});
  return {phase,context,...feedback};
}

/** Same frame, number anchor and existing swept-body geometry for both incoming entry points. */
export function buildContactTickInput({state,previousPlayer,movement,runtime,previousMobs,presentation,fieldState,avatar,skillPlan,visuals}) {
  const selection=contactBodySelection(state,presentation,fieldState,avatar,skillPlan),attrs=selection.bodyAttrs;
  const frame=selectPlayerContactFrame(presentation,{...selection.context,facing:attrs.facing});
  const numberAnchor=bodyNumberAnchor(visuals[selection.phase.bodyKind],{action:attrs.action,frameIndex:Number(attrs['frame-index']),
    expression:attrs.expression??'default',...point(movement)});
  const candidates=(runtime?.mobs??[]).map(mob=>{
    const placement=mobPlacement(runtime.plan,mob);
    const current=point(mobPosition(runtime.plan,mob)),previous=previousMobs.get(mob.instanceId);
    return {instanceId:mob.instanceId,sourcePlacementId:mob.placementId,sourceOrder:placement.sourceOrder,sceneEpoch:state.sceneEpoch,
      active:true,frame:selectMobContactFrame(runtime.plan,mob),motion:{previous:previous??current,current,discontinuous:!previous}};
  });
  return {tick:state.nextTick,sceneEpoch:state.sceneEpoch,geometryRevision:state.geometryRevision,
    player:{targetId:state.targetId,frame,numberAnchor,motion:{previous:point(previousPlayer),current:point(movement),discontinuous:false}},candidates};
}

export function createContactRuntime({sceneEpoch=0,resultRandom,jitterRandom}={}) {
  if (!resultRandom || !jitterRandom) {
    const seeds = globalThis.crypto.getRandomValues(new Uint32Array(2));
    resultRandom ??= createContactRandom({id:'contact:result',seed:seeds[0]});
    jitterRandom ??= createContactRandom({id:'contact:jitter',seed:seeds[1]});
  }
  let state = createContactState({sceneEpoch,resultRandom,jitterRandom});
  let transitions = new WeakMap();
  const open = () => {if (!state) throw new Error('contact runtime closed');};
  return {
    get state() {return state;},
    bodyChanged() {open();state=resetContactContext(state,{kind:'body'});transitions=new WeakMap();},
    step({ready,previousPlayer,movement,runtime,previousMobs,presentation,fieldState,avatar,skillPlan,visuals,eventSequence=state?.eventSequence}) {
      open();
      const base = setContactAdmission(synchronizeContactSequence(state,eventSequence),ready ? 'ready' : 'loading');
      const result = stepContactTick(base,buildContactTickInput({state:base,previousPlayer,movement,runtime,previousMobs,presentation,fieldState,avatar,skillPlan,visuals}));
      const nextMovement = applyContactOutcomeToMovement(movement,result.outcome);
      // Both calculations succeed before installing the one result/impulse. Rendering never enters here.
      state=result.state;transitions=new WeakMap();
      return {...result,movement:nextMovement};
    },
    prepareTransition(change) {
      open();const next=resetContactContext(state,change),ticket=Object.freeze({state:next});
      transitions.set(ticket,state);return ticket;
    },
    publishTransition(ticket,publish) {
      open();if(transitions.get(ticket)!==state)throw new Error('stale contact transition');
      publish(ticket.state);
      state=ticket.state;transitions=new WeakMap();
    },
    close() {state=null;transitions=new WeakMap();},
  };
}

/** Low-level M8.5 incoming owner; the formal whole-tick owner is map-combat-runtime.mjs. */
export function createIncomingHitRuntime({combatContext,resultRandom,jitterRandom}={}) {
  if(!resultRandom||!jitterRandom){
    const seeds=globalThis.crypto.getRandomValues(new Uint32Array(2));
    resultRandom??=createContactRandom({id:'contact:result',seed:seeds[0]});jitterRandom??=createContactRandom({id:'contact:jitter',seed:seeds[1]});
  }
  let state=createIncomingHitState({context:combatContext,resultRandom,jitterRandom}),tickets=new WeakMap(),transitions=new WeakMap();
  const clocks=new WeakMap(),open=()=>requireMob(state!==null,'incoming runtime closed');
  const owner={
    get state(){return state;},
    bodyChanged(){open();state=resetIncomingHitContext(state,{kind:'body'});tickets=new WeakMap();transitions=new WeakMap();},
    prepare(args){
      open();const runtime=args.runtime,context=incomingHitContext(state),last=clocks.get(runtime);
      requireMob(runtime?.plan.formatVersion===4&&sameMobTargetContext(runtime.combatContext,context),'foreign incoming map context');
      requireMob(!last||!sameMobTargetContext(last.context,context)||runtime.simulationTimeMs===last.time+20,'incoming requires one executed map tick');
      const base=setIncomingHitAdmission(synchronizeIncomingHitSequence(state,args.eventSequence??state.eventSequence),args.ready?'ready':'loading');
      const legacy=buildContactTickInput({...args,state:base});
      const prepared=prepareMobIncomingTick(runtime,base,{context,tick:legacy.tick,geometryRevision:legacy.geometryRevision,player:legacy.player,
        candidates:legacy.candidates,ready:args.ready,ordinaryPrepared:args.ordinaryPrepared,travelPending:args.travelPending??false,
        movement:args.movement,eventSequence:base.eventSequence});
      const ticket=Object.freeze({state:prepared.state,outcome:prepared.outcome,runtime:prepared.runtime,movement:prepared.movement,ordinary:prepared.ordinary,ai:prepared.ai});
      tickets=new WeakMap();tickets.set(ticket,{base:state,prepared,runtime,context,args,
        presentation:JSON.stringify(args.presentation),player:JSON.stringify(args.fieldState.player)});return ticket;
    },
    commit(ticket){
      open();const value=tickets.get(ticket);tickets.delete(ticket);
      if(!value||value.base!==state)return Object.freeze({kind:'stale',state,outcome:null});
      try{
        requireMob(JSON.stringify(value.args.presentation)===value.presentation&&JSON.stringify(value.args.fieldState.player)===value.player,'stale incoming player presentation');
        value.prepared.assertCurrent();
      }catch(error){if(error instanceof MobContractError)return Object.freeze({kind:'stale',state,outcome:null});throw error;}
      value.prepared.commitSources();state=value.prepared.state;tickets=new WeakMap();transitions=new WeakMap();
      clocks.set(value.runtime,{time:value.runtime.simulationTimeMs,context:{...value.context}});
      return Object.freeze({kind:'committed',state,outcome:value.prepared.outcome,reason:value.prepared.reason,movement:value.prepared.movement,
        ordinary:value.prepared.ordinary,ai:value.prepared.ai});
    },
    step(args,preflight){const ticket=owner.prepare(args);try{preflight?.(ticket);}catch(error){tickets=new WeakMap();throw error;}return owner.commit(ticket);},
    prepareTransition(change){open();const next=resetIncomingHitContext(state,change),ticket=Object.freeze({state:next});transitions.set(ticket,state);return ticket;},
    publishTransition(ticket,publish){open();requireMob(transitions.get(ticket)===state,'stale incoming transition');publish(ticket.state);state=ticket.state;tickets=new WeakMap();transitions=new WeakMap();},
    close(){state=null;tickets=new WeakMap();transitions=new WeakMap();}
  };
  return Object.freeze(owner);
}
