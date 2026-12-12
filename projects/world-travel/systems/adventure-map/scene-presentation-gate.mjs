import {SCENE_PRESENTATION_CHANNEL,SCENE_PRESENTATION_EVENT,SCENE_PRESENTATION_REQUEST,validateSceneBinding,validateSceneRequest,validateSceneStatus} from '../../../../msc/components/ms-viewport/src/scene-presentation-contract.mjs';

/** Normalize the Renderer owner-only publication delivered by the fixed SessionEvent API.
 * Source subsystem identity is supplied by the hub, not by the payload.
 */
export function sceneEventFromOwnerPublication(event, ownerSubsystemKey = 'adventure-map') {
  const payload=event?.payload;
  if(event?.source?.subsystemKey!==ownerSubsystemKey || !payload || typeof payload!=='object'
    || Object.keys(payload).sort().join()!=='data,domainId,targetKey')return null;
  return {channel:event.channel,name:event.type,data:payload.data,source:{domainId:payload.domainId,targetKey:payload.targetKey}};
}

/** Feed only events normalized from the subscribed, authenticated owner publication. */
export function createScenePresentationGate({targetKey='viewport:frame',newBindingId=()=>globalThis.crypto.randomUUID()}={}) {
  let current=null,domainId=null,state='loading',connection=0,attempt=-1,sequence=0,closed=false,revision=0,awaitingRebind=false;
  const candidates=new WeakMap();
  function fresh(sceneRootKey,sceneEpoch,requestId) {
    return validateSceneBinding({sceneRootKey,sceneEpoch,bindingId:newBindingId(),...(requestId ? {requestId} : {})});
  }
  function install(binding) {awaitingRebind=false;current=binding;state='loading';connection=0;attempt=-1;sequence=0;revision++;}
  return {
    get binding(){return current;},get ready(){return !closed && state==='ready';},
    prepare(sceneRootKey,sceneEpoch) {if(closed)throw new Error('scene gate closed');const binding=fresh(sceneRootKey,sceneEpoch);candidates.set(binding,revision);return binding;},
    commit(binding) {if(closed || candidates.get(binding)!==revision)throw new Error('stale scene binding');candidates.delete(binding);install(binding);},
    receive(event,publishBinding) {
      if(closed || !current || event?.channel!==SCENE_PRESENTATION_CHANNEL || event.source?.targetKey!==targetKey
        || typeof event.source?.domainId!=='string' || !event.source.domainId || domainId!==null && event.source.domainId!==domainId) return false;
      const data=event.data;
      try {if(event.name===SCENE_PRESENTATION_REQUEST)validateSceneRequest(data);else if(event.name===SCENE_PRESENTATION_EVENT)validateSceneStatus(data);else return false;}catch{return false;}
      if(['sceneRootKey','sceneEpoch','bindingId'].some(k=>data[k]!==current[k]))return false;
      if(event.name===SCENE_PRESENTATION_REQUEST) {
        if(data.requestId===current.requestId)return false;
        // Observable rebuild closes admission before the response is published.
        state='loading';awaitingRebind=true;const next=fresh(current.sceneRootKey,current.sceneEpoch,data.requestId);
        publishBinding(next);domainId ??= event.source.domainId;install(next);return true;
      }
      if(awaitingRebind || !current.requestId || data.requestId!==current.requestId || data.connection<connection || data.sequence<=sequence) return false;
      if(data.connection>connection) {
        if(connection!==0 || data.state!=='loading' || data.attempt!==0 || data.sequence!==1)return false;
      } else {
        if(data.attempt<attempt || data.attempt>attempt && data.state!=='loading')return false;
        if(data.attempt===attempt && (state!=='loading' || data.state==='loading'))return false;
      }
      domainId ??= event.source.domainId;connection=data.connection;attempt=data.attempt;sequence=data.sequence;state=data.state;
      if(sequence>=Number.MAX_SAFE_INTEGER-1 || attempt>=Number.MAX_SAFE_INTEGER-1)state='loading';
      return true;
    },
    close(){closed=true;state='loading';current=null;domainId=null;revision++;},
    diagnostics(){return {state,binding:current,domainId,connection,attempt,sequence,closed,awaitingRebind};},
  };
}
