/** DR-03 pure display descriptors, consumed by the later ms-npc renderer. */
import { number,freezeDeep,requireMob as need } from '../combat/mob/mob-contract.mjs';
import { validateNpcMapPlan,npcFrameAt,npcWorldOrderKey } from './npc-plan.mjs';
import { validateNpcRuntime } from './npc-runtime-state.mjs';
import { validateNpcBindings } from './npc-visual-identity.mjs';

export function npcBodyData(plan,p,binding) {
  const t=plan.templates.find(t=>t.templateId===p.templateId);
  return {formatVersion:1,presentation:{sceneEpoch:binding.sceneEpoch,bodyKey:binding.bodyKey},planStamp:plan.compatibilityStamp,
    policyStamp:plan.policyStamp,templateId:p.templateId,bodyClip:{...t.bodyClip,flipX:p.flipX},
    namePlan:{...t.namePlan,demoSuffix:plan.demo?.placementId===p.placementId?plan.demo.nameSuffix:null},markerClips:plan.markerClips,screenPlan:t.screenPlan};
}
export function buildNpcProjection({plan:inputPlan,state,bindings,sceneEpoch,sequence}) {
  const plan=validateNpcMapPlan(inputPlan);validateNpcRuntime(plan,state);validateNpcBindings(plan,bindings,sceneEpoch);
  number(sequence,0,Number.MAX_SAFE_INTEGER,true);
  const descriptors=plan.placements.filter(p=>!p.hidden).map((p,i)=>{
    const s=state.placements[i],t=plan.templates.find(t=>t.templateId===p.templateId),binding=bindings[p.placementId];
    const visualState={sequence,bodyPhaseMs:s.bodyPhaseMs,bodyFrame:npcFrameAt(t.bodyClip,s.bodyPhaseMs),markerSemantic:s.markerSemantic,
      markerPhaseMs:s.markerPhaseMs,markerFrame:s.markerSemantic==='none'?null:npcFrameAt(plan.markerClips[s.markerSemantic],s.markerPhaseMs),
      mediaPhaseMs:s.mediaPhaseMs,mediaFrame:t.screenPlan?npcFrameAt(t.screenPlan.media,s.mediaPhaseMs):null};
    const visualStateAttr=JSON.stringify(visualState),data=npcBodyData(plan,p,binding);
    need(new TextEncoder().encode(visualStateAttr).length<=512,'NPC visual-state budget');
    need(new TextEncoder().encode(JSON.stringify(data)).length<=256*1024,'NPC component data budget');
    const bodyTop=t.bodyClip.bounds.top;
    const markerOffsets=Object.fromEntries(Object.entries(plan.markerClips).map(([key,c])=>[key,
      {x:-(c.bounds.left+c.bounds.right)/2,y:bodyTop-8-c.bounds.bottom}]));
    return {placementId:p.placementId,worldX:p.worldX,worldY:p.worldY,flipX:p.flipX,orderKey:npcWorldOrderKey(p),binding,
      presentation:data.presentation,data,visualState,visualStateAttr,markerOffsets};
  });
  return freezeDeep({sceneEpoch,sequence,planStamp:plan.compatibilityStamp,descriptors});
}
/** A failed publication does not consume sequence; repeated reads/Retry do not advance business time. */
export function createNpcProjectionOwner({lastSequence=-1}={}) {
  number(lastSequence,-1,Number.MAX_SAFE_INTEGER,true);let sequence=lastSequence,closed=false;
  const pending=new WeakMap();
  return Object.freeze({
    prepare(args){need(!closed&&sequence<Number.MAX_SAFE_INTEGER,'NPC projection closed/exhausted');
      const candidate=buildNpcProjection({...args,sequence:sequence+1});pending.set(candidate,sequence);return candidate;},
    commit(candidate){need(!closed&&pending.has(candidate)&&pending.get(candidate)===sequence,'NPC stale projection');pending.delete(candidate);sequence=candidate.sequence;return candidate;},
    cancel(candidate){pending.delete(candidate);},close(){closed=true;},
  });
}
