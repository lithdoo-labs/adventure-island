/** Per-wire visual allocation. Never included in Map snapshots. */
import {id,list,requireMob} from '../../combat/mob/mob-contract.mjs';
import {MOB_PLAN_LIMITS} from '../../map/map-simulation-plan.mjs';
import {createVisualAllocator} from '../visual-allocation.mjs';
const policy={
  messages:['scene epochs must increase for the lifetime of the wire','visual scene is retired',
    'stale or cancelled visual candidate','visual revision exhausted','visual serial exhausted'],
  validate(ids) {
    list(ids,MOB_PLAN_LIMITS.maxInstances);const unique=new Set();
    for(const key of ids){id(key);requireMob(!unique.has(key),'duplicate business instance');unique.add(key);}
  },
  binding(sceneEpoch,serial) {
    const prefix=`mob:e${sceneEpoch}:v${serial}`;
    return Object.freeze({hostKey:`${prefix}:host`,bodyKey:`${prefix}:body`,sceneEpoch,actorVisualId:prefix});
  },
  current(live,key,binding) {
    const current=Object.hasOwn(live,key)?live[key]:null;
    return Boolean(current&&binding&&current.hostKey===binding.hostKey&&current.bodyKey===binding.bodyKey
      &&current.sceneEpoch===binding.sceneEpoch&&current.actorVisualId===binding.actorVisualId);
  },
};
export function createMobVisualAllocator(options={}) {return createVisualAllocator(options,policy);}
