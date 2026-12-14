import { cancelPlayerAttackRuntime } from '../../combat/player/player-attack-runtime.mjs';
/** Preparing cancellation produces candidates; it never installs source state. */
export function portalExecutionWrites(contact,attack,readRuntime) {
  return {
    transition:request=>contact.prepareTransition(request),
    cancel:()=>attack && cancelPlayerAttackRuntime(attack,{numbers:true,runtime:readRuntime()}),
  };
}
