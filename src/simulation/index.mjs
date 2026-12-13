/**
 * Stable LRSS-MSC Simulation entrypoint.
 * Public v1 exports are assembled from the canonical src/simulation domains.
 * Keep this module browser-safe: no DOM registration, Node fs, or build tooling.
 */
export {Handler,Avatar} from './orchestration/handler.mjs';
export {createHost} from './orchestration/host.mjs';
export {prepareHandoff} from './orchestration/handoff.mjs';

export {Actor} from './actor/actor.mjs';
export {AvatarResidency} from './actor/avatar-residency.mjs';
export {createActorQueries} from './actor/actor-queries.mjs';
export {createActorWrites} from './actor/actor-writes.mjs';
export {CommittedState} from './actor/committed-state.mjs';
export {PreparationLifetime} from './actor/preparation-lifetime.mjs';

export {CONTRACT_VERSION,ContractError,defineMap,defineMobTemplate,defineBody,defineAction,defineGeometry} from './contracts/definitions.mjs';
export {businessResult,prepareBusiness} from './contracts/business-result.mjs';
export {Population} from './contracts/population.mjs';

export {createMapRuntimeRegistry} from './map/map-runtime.mjs';
export {MapLifecycle} from './map/map-lifecycle.mjs';
export {createPhaseDriver} from './map/phase-driver.mjs';
export {TickDriver} from './map/tick-driver.mjs';

export {createMovementStateForMap,stepMovementForMap} from './movement/movement-step.mjs';
export {BUSINESS_TICK_MS} from './movement/movement-sim.mjs';

export {advanceActionState,actionDuration} from './execution/action-state.mjs';
export {executionNodeDue,prepareExecutionResult,advanceExecution} from './skills/skill-execution.mjs';
export {PlayerSkillRegistry,MobSkillRegistry} from './skills/skill-registry.mjs';
