export * from '../../../../../../src/simulation/contact/incoming-hit-state.mjs';
import {mobPlacement} from "../mob/mob-placement.mjs";
export function incomingMobSources(runtime) {
  return runtime.mobs.map(m => {
    const placement = mobPlacement(runtime.plan,m);
    // Motion coordinates are supplied separately by the ordinary owner to avoid any duplicated simulation.
    return { instanceId: m.instanceId, sourcePlacementId: m.placementId, sourceOrder: placement.sourceOrder,
      alive: m.combat.life === 'alive', issuedSerial: m.ai.nextAttackSerial - 1, target: m.ai.target ? { ...m.ai.target } : null };
  });
}
