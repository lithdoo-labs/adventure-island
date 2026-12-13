/** NPC ownership rules remain distinct from Mob visual identity. */
import {number,list,id,record,requireMob as need} from '../combat/mob/mob-contract.mjs';
import {createVisualAllocator} from '../presentation/visual-allocation.mjs';
const policy={
  messages:['NPC scene epoch must increase','NPC visual scene retired','NPC stale visual candidate',
    'NPC visual revision exhausted','NPC visual serial exhausted'],
  validate(ids){list(ids,64);ids.forEach(id);need(new Set(ids).size===ids.length,'NPC duplicate visual owner');},
  binding(sceneEpoch,visualSerial){const prefix=`npc:e${sceneEpoch}:v${visualSerial}`;
    return {sceneEpoch,visualSerial,actorVisualId:prefix,hostKey:prefix+':host',bodyKey:prefix+':body'};},
  checkGet:true,current:(live,key,binding)=>live[key]===binding,
};
export function createNpcVisualAllocator(options={}) {return createVisualAllocator(options,policy);}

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
