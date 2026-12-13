import {mapDefinitions} from '../hosts/logical-definitions.mjs';
/** World Travel schema adapter. Product snapshots and fixed population remain unchanged. */
import { createMapRuntimeRegistry } from '../../../../../src/simulation/map/map-runtime.mjs';
import { requireMob, freezeDeep } from '../combat/mob/mob-contract.mjs';
import { validateMapRuntime } from './map-runtime-state.mjs';

const fingerprint = runtime => JSON.stringify({ mobs: runtime.mobs, time: runtime.simulationTimeMs,
  rng: runtime.attackRngState, context: runtime.combatContext });

export const mapRuntimeFor = createMapRuntimeRegistry({
  assert: requireMob,
  validate: validateMapRuntime,
  freeze: freezeDeep,
  captureBase: runtime => ({ plan: runtime.plan, generation: runtime.instanceGeneration,
    skillRandom: runtime.skillRandom, fingerprint: fingerprint(runtime) }),
  matchesBase: (runtime, base) => runtime.plan === base.plan && runtime.instanceGeneration === base.generation
    && runtime.skillRandom === base.skillRandom && fingerprint(runtime) === base.fingerprint,
  fork: runtime => ({ ...runtime, mobs: structuredClone(runtime.mobs),
    ...(runtime.combatContext ? { combatContext: { ...runtime.combatContext } } : {}) }),
  prepareInstall(runtime, draft) {
    const skillRandom = runtime.skillRandom, mobs = structuredClone(draft.mobs);
    const context = draft.combatContext ? { ...draft.combatContext } : undefined;
    return () => {
      runtime.mobs = mobs;
      runtime.simulationTimeMs = draft.simulationTimeMs;
      runtime.attackRngState = draft.attackRngState;
      if (skillRandom) runtime.skillRandom = draft.skillRandom;
      if (context) runtime.combatContext = context;
    };
  },
  slots(runtime) {
    const byPlacement = new Map(runtime.mobs.filter(mob => !mob.summon).map(mob => [mob.placementId, mob]));
    return mapDefinitions(runtime.plan).map.slots.map(definition => {
      const mob = byPlacement.get(definition.id);
      return { id: definition.id, definition,
        occupantId: mob && mob.combat.life !== 'retired' ? mob.instanceId : null };
    });
  },
});
