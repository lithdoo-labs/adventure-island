import {createActorCapabilities} from './actor-capabilities.mjs';
/** Scoped trusted commands; no transaction, asynchronous permission or skill policy. */
export function createActorWrites(map, providers, assertOwner) {
  return createActorCapabilities(map, providers, assertOwner, 'write', 'write', 'writes');
}
