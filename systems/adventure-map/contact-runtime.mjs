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
    avatarClip:presentation.activeCast?.body?.clip ?? findAvatarActionClip(avatar,locomotion.action),plan};
  const phase = presentationPhase(presentation,context);
  const feedback = projectContactFeedbackAttrs(state,{bodyKind:phase.bodyKind,
    locomotion:context.locomotion,skillActive:presentation.activeCast != null,
    bodyAttrs:{action:phase.action,facing:phase.facing ?? locomotion.facing,opacity:phase.opacity,...phase.timing},
    actionClips:{alert:findAvatarActionClip(avatar,'alert')}});
  return {phase,context,...feedback};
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
      const selection = contactBodySelection(base,presentation,fieldState,avatar,skillPlan);
      const attrs = selection.bodyAttrs;
      const frame = selectPlayerContactFrame(presentation,{...selection.context,facing:attrs.facing});
      const numberAnchor = bodyNumberAnchor(visuals[selection.phase.bodyKind],{
        action:attrs.action,frameIndex:Number(attrs['frame-index']),expression:attrs.expression ?? 'default',
        ...point(movement)});
      const candidates = (runtime?.mobs ?? []).map(mob => {
        const placement = runtime.plan.placements.find(p=>p.placementId===mob.placementId);
        const current = point(mobPosition(runtime.plan,mob)), previous = previousMobs.get(mob.instanceId);
        return {instanceId:mob.instanceId,sourcePlacementId:mob.placementId,sourceOrder:placement.sourceOrder,
          sceneEpoch:state.sceneEpoch,active:true,frame:selectMobContactFrame(runtime.plan,mob),
          motion:{previous:previous ?? current,current,discontinuous:!previous}};
      });
      const result = stepContactTick(base,{tick:base.nextTick,sceneEpoch:base.sceneEpoch,geometryRevision:base.geometryRevision,
        player:{targetId:base.targetId,frame,numberAnchor,motion:{previous:point(previousPlayer),current:point(movement),discontinuous:false}},candidates});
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
