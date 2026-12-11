/** Per-Frame NPC visual allocation; never serialized into a map snapshot. */
import { number,list,id,record,freezeDeep,requireMob as need } from './mob-contract.mjs';

export function createNpcVisualAllocator({lastSceneEpoch=-1,lastVisualSerial=0}={}) {
  number(lastSceneEpoch,-1,Number.MAX_SAFE_INTEGER,true);number(lastVisualSerial,0,Number.MAX_SAFE_INTEGER,true);
  let epoch=lastSceneEpoch,serial=lastVisualSerial;
  return Object.freeze({createScene(sceneEpoch=epoch+1) {
    number(sceneEpoch,0,Number.MAX_SAFE_INTEGER,true);need(sceneEpoch>epoch,'NPC scene epoch must increase');epoch=sceneEpoch;
    let revision=0,retired=false,live=Object.freeze({});const pending=new WeakMap();
    const open=()=>need(!retired,'NPC visual scene retired');
    function assertCandidate(c) {open();need(pending.has(c)&&pending.get(c)===revision,'NPC stale visual candidate');need(revision<Number.MAX_SAFE_INTEGER,'NPC visual revision exhausted');}
    return Object.freeze({sceneEpoch,
      prepareBindings(placementIds) {
        open();list(placementIds,64);placementIds.forEach(id);need(new Set(placementIds).size===placementIds.length,'NPC duplicate visual owner');
        const count=placementIds.filter(k=>!Object.hasOwn(live,k)).length;
        need(count<=Number.MAX_SAFE_INTEGER-serial,'NPC visual serial exhausted');const bindings={};
        for(const key of placementIds) {
          if(Object.hasOwn(live,key))bindings[key]=live[key];
          else {const visualSerial=++serial,prefix=`npc:e${sceneEpoch}:v${visualSerial}`;
            bindings[key]={sceneEpoch,visualSerial,actorVisualId:prefix,hostKey:prefix+':host',bodyKey:prefix+':body'};}
        }
        const c=freezeDeep({sceneEpoch,bindings});pending.set(c,revision);return c;
      },
      assertCandidate,
      commitBindings(c) {assertCandidate(c);live=c.bindings;pending.delete(c);revision++;return live;},
      cancelBindings(c){pending.delete(c);},getBindings(){open();return live;},
      isCurrent(placementId,binding){return !retired&&live[placementId]===binding;},
      retire(){retired=true;live=Object.freeze({});},
    });
  }});
}

export function validateNpcBindings(plan,bindings,sceneEpoch) {
  const ids=plan.placements.filter(p=>!p.hidden).map(p=>p.placementId);record(bindings,ids);number(sceneEpoch,0,Number.MAX_SAFE_INTEGER,true);
  const used=new Set();
  for(const key of ids) {
    const b=bindings[key];record(b,['sceneEpoch','visualSerial','actorVisualId','hostKey','bodyKey']);
    number(b.visualSerial,1,Number.MAX_SAFE_INTEGER,true);need(b.sceneEpoch===sceneEpoch,'NPC foreign visual scene');
    const prefix=`npc:e${sceneEpoch}:v${b.visualSerial}`;
    need(b.actorVisualId===prefix&&b.hostKey===prefix+':host'&&b.bodyKey===prefix+':body'&&!used.has(prefix),'NPC visual binding mismatch');used.add(prefix);
  }
}
