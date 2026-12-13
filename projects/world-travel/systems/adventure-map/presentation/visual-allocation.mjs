/** Shared reservation lifetime only. Mob and NPC identity/admission remain separate. */
import {number,freezeDeep,requireMob} from '../combat/mob/mob-contract.mjs';
export function createVisualAllocator({lastSceneEpoch=-1,lastVisualSerial=0},policy) {
  number(lastSceneEpoch,-1,Number.MAX_SAFE_INTEGER,true);number(lastVisualSerial,0,Number.MAX_SAFE_INTEGER,true);
  let epoch=lastSceneEpoch,serial=lastVisualSerial;
  const {messages}=policy;
  return Object.freeze({createScene(sceneEpoch=epoch+1) {
    number(sceneEpoch,0,Number.MAX_SAFE_INTEGER,true);requireMob(sceneEpoch>epoch,messages[0]);epoch=sceneEpoch;
    let revision=0,retired=false,live=Object.freeze({});const candidates=new WeakMap();
    const open=()=>requireMob(!retired,messages[1]);
    function assertCandidate(candidate) {
      open();requireMob(candidates.has(candidate)&&candidates.get(candidate)===revision,messages[2]);
      requireMob(revision<Number.MAX_SAFE_INTEGER,messages[3]);
    }
    return Object.freeze({sceneEpoch,
      prepareBindings(ids) {
        open();policy.validate(ids);
        const count=ids.filter(key=>!Object.hasOwn(live,key)).length;
        requireMob(count<=Number.MAX_SAFE_INTEGER-serial,messages[4]);const bindings={};
        for(const key of ids)bindings[key]=Object.hasOwn(live,key)?live[key]:policy.binding(sceneEpoch,++serial);
        const candidate=freezeDeep({sceneEpoch,bindings});candidates.set(candidate,revision);return candidate;
      },
      assertCandidate,
      commitBindings(candidate) {assertCandidate(candidate);live=candidate.bindings;candidates.delete(candidate);revision++;return live;},
      cancelBindings(candidate) {candidates.delete(candidate);},
      getBindings() {if(policy.checkGet)open();return live;},
      isCurrent(key,binding) {return !retired&&policy.current(live,key,binding);},
      retire() {retired=true;live=Object.freeze({});},
    });
  }});
}
