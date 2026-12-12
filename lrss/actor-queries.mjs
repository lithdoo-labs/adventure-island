import {createActorCapabilities} from './actor-capabilities.mjs';
/** Narrow projections, single synchronous use; binding can be rechecked at publication. */
export function createActorQueries(map, providers, assertOwner) {
  return createActorCapabilities(map, providers, assertOwner, 'read', 'query', 'queries');
}
