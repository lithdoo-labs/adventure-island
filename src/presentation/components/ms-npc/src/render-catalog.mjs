import {NPC_RENDER_CATALOG as base} from './permissions.mjs';
import {NPC_RENDER_CATALOG as east} from './east-permissions.mjs';
import {NPC_RENDER_CATALOG as town} from './town-permissions.mjs';
import {NPC_RENDER_CATALOG as factory} from './factory-permissions.mjs';
import {NPC_RENDER_CATALOG as prairie} from './prairie-permissions.mjs';
import {NPC_RENDER_CATALOG as boss} from './boss-permissions.mjs';

function combine(original, extension) {
  for(const key of Object.keys(extension)) {
    if(Object.hasOwn(original,key))throw new TypeError('Duplicate NPC render permission '+key);
  }
  return Object.freeze({...original,...extension});
}

export const NPC_RENDER_CATALOG = Object.freeze({
  templates:combine(combine(base.templates,east.templates),combine(combine(town.templates,prairie.templates),combine(factory.templates,boss.templates))),
  plans:combine(combine(base.plans,east.plans),combine(combine(town.plans,prairie.plans),combine(factory.plans,boss.plans))),
  markerClips:base.markerClips,
});
