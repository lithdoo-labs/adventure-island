import {NPC_RENDER_CATALOG as base} from './permissions.mjs';
import {NPC_RENDER_CATALOG as east} from './east-permissions.mjs';
import {NPC_RENDER_CATALOG as boss} from './boss-permissions.mjs';

function combine(original, extension) {
  for(const key of Object.keys(extension)) {
    if(Object.hasOwn(original,key))throw new TypeError('Duplicate NPC render permission '+key);
  }
  return Object.freeze({...original,...extension});
}

export const NPC_RENDER_CATALOG = Object.freeze({
  templates:combine(combine(base.templates,east.templates),boss.templates),
  plans:combine(combine(base.plans,east.plans),boss.plans),
  markerClips:base.markerClips,
});
