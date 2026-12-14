import {id, number, oneOf, record} from './mob-contract.mjs';

export const INCOMING_RULES_VERSION = 'm85-incoming-v1';
export function validateMobTargetContext(context) {
  record(context, ['playerId', 'playerSessionToken', 'sceneEpoch', 'contextRevision']);
  oneOf(context.playerId, ['player:adventure']); id(context.playerSessionToken);
  number(context.sceneEpoch, 0, Number.MAX_SAFE_INTEGER, true); number(context.contextRevision, 0, Number.MAX_SAFE_INTEGER, true);
  return context;
}
export const sameMobTargetContext = (a, b) => !!a && !!b && ['playerId', 'playerSessionToken', 'sceneEpoch', 'contextRevision'].every(k => a[k] === b[k]);
