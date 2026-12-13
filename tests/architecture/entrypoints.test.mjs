import test from 'node:test';
import assert from 'node:assert/strict';
import * as root from 'lrss-msc';
import * as canonicalEntry from '../../src/simulation/index.mjs';
import * as legacyEntry from '../../lrss/index.mjs';

import * as mapRuntimeImpl from '../../src/simulation/map/map-runtime.mjs';
import * as mapRuntimeLegacy from '../../lrss/map-runtime.mjs';
import * as mapLifecycleImpl from '../../src/simulation/map/map-lifecycle.mjs';
import * as mapLifecycleLegacy from '../../lrss/map-lifecycle.mjs';
import * as phaseImpl from '../../src/simulation/map/phase-driver.mjs';
import * as phaseLegacy from '../../lrss/phase-driver.mjs';
import * as tickImpl from '../../src/simulation/map/tick-driver.mjs';
import * as tickLegacy from '../../lrss/tick-driver.mjs';
import * as handlerImpl from '../../src/simulation/orchestration/handler.mjs';
import * as handlerLegacy from '../../lrss/handler.mjs';
import * as hostImpl from '../../src/simulation/orchestration/host.mjs';
import * as hostLegacy from '../../lrss/host.mjs';
import * as handoffImpl from '../../src/simulation/orchestration/handoff.mjs';
import * as handoffLegacy from '../../lrss/handoff.mjs';
import * as skillsRegistryImpl from '../../src/simulation/skills/skill-registry.mjs';
import * as skillsRegistryLegacy from '../../lrss/skill-registry.mjs';
import * as skillsExecutionImpl from '../../src/simulation/skills/skill-execution.mjs';
import * as skillsExecutionLegacy from '../../lrss/skill-execution.mjs';

import * as definitionsImpl from '../../src/simulation/contracts/definitions.mjs';
import * as definitionsLegacy from '../../lrss/definitions.mjs';
import * as businessImpl from '../../src/simulation/contracts/business-result.mjs';
import * as businessLegacy from '../../lrss/business-result.mjs';
import * as populationImpl from '../../src/simulation/contracts/population.mjs';
import * as populationLegacy from '../../lrss/population.mjs';
import * as registryImpl from '../../src/simulation/contracts/skill-registry.mjs';
import * as registryLegacy from '../../lrss/skill-registry.mjs';
import * as executionImpl from '../../src/simulation/execution/skill-execution.mjs';
import * as executionLegacy from '../../lrss/skill-execution.mjs';
import * as actionImpl from '../../src/simulation/execution/action-state.mjs';
import * as actionLegacy from '../../lrss/action-state.mjs';

import * as actorImpl from '../../src/simulation/actor/actor.mjs';
import * as actorLegacy from '../../lrss/actor.mjs';
import * as actorQueriesImpl from '../../src/simulation/actor/actor-queries.mjs';
import * as actorQueriesLegacy from '../../lrss/actor-queries.mjs';
import * as actorWritesImpl from '../../src/simulation/actor/actor-writes.mjs';
import * as actorWritesLegacy from '../../lrss/actor-writes.mjs';
import * as residencyImpl from '../../src/simulation/actor/avatar-residency.mjs';
import * as residencyLegacy from '../../lrss/avatar-residency.mjs';
import * as committedImpl from '../../src/simulation/actor/committed-state.mjs';
import * as committedLegacy from '../../lrss/committed-state.mjs';
import * as lifetimeImpl from '../../src/simulation/actor/preparation-lifetime.mjs';
import * as lifetimeLegacy from '../../lrss/preparation-lifetime.mjs';
import * as capabilitiesImpl from '../../src/simulation/actor/actor-capabilities.mjs';
import * as capabilitiesLegacy from '../../lrss/actor-capabilities.mjs';

import * as simulation from 'lrss-msc/simulation';
import * as movementFacade from '../../src/simulation/movement/movement-step.mjs';
import * as legacyMovement from '../../lrss/movement/movement-step.mjs';

test('simulation subpath exposes the exact existing LRSS root implementation', () => {
  assert.deepEqual(Object.keys(simulation).sort(), Object.keys(root).sort());
  for (const key of Object.keys(root)) assert.strictEqual(simulation[key], root[key], `${key} must be the same binding`);
});

test('canonical package entry, simulation subpath and legacy LRSS entry share one v1 surface', () => {
  const entries = [root,simulation,canonicalEntry,legacyEntry];
  for (const entry of entries) assert.deepEqual(Object.keys(entry).sort(),Object.keys(root).sort());
  for (const key of Object.keys(root)) for (const entry of entries.slice(1)) assert.strictEqual(entry[key],root[key],key+' must resolve to one canonical binding');
});

test('moved movement implementation and legacy path expose identical bindings', () => {
  assert.deepEqual(Object.keys(movementFacade).sort(), Object.keys(legacyMovement).sort());
  for (const key of Object.keys(movementFacade)) assert.strictEqual(movementFacade[key], legacyMovement[key], `${key} must be shared across compatibility path`);
});

test('moved actor ownership modules and legacy paths expose identical bindings', () => {
  const pairs = [[actorImpl,actorLegacy],[actorQueriesImpl,actorQueriesLegacy],[actorWritesImpl,actorWritesLegacy],[residencyImpl,residencyLegacy],[committedImpl,committedLegacy],[lifetimeImpl,lifetimeLegacy],[capabilitiesImpl,capabilitiesLegacy]];
  for (const [next,legacy] of pairs) {
    assert.deepEqual(Object.keys(next).sort(),Object.keys(legacy).sort());
    for (const key of Object.keys(next)) assert.strictEqual(next[key],legacy[key],key+' must share one implementation');
  }
});

test('moved contract and execution modules retain legacy binding identity', () => {
  const pairs = [[definitionsImpl,definitionsLegacy],[businessImpl,businessLegacy],[populationImpl,populationLegacy],[registryImpl,registryLegacy],[executionImpl,executionLegacy],[actionImpl,actionLegacy]];
  for (const [next,legacy] of pairs) {
    assert.deepEqual(Object.keys(next).sort(),Object.keys(legacy).sort());
    for (const key of Object.keys(next)) assert.strictEqual(next[key],legacy[key],key+' must share one implementation');
  }
});

test('moved map, orchestration and skill modules retain legacy binding identity', () => {
  const pairs = [[mapRuntimeImpl,mapRuntimeLegacy],[mapLifecycleImpl,mapLifecycleLegacy],[phaseImpl,phaseLegacy],[tickImpl,tickLegacy],[handlerImpl,handlerLegacy],[hostImpl,hostLegacy],[handoffImpl,handoffLegacy],[skillsRegistryImpl,skillsRegistryLegacy],[skillsExecutionImpl,skillsExecutionLegacy]];
  for (const [next,legacy] of pairs) {
    assert.deepEqual(Object.keys(next).sort(),Object.keys(legacy).sort());
    for (const key of Object.keys(next)) assert.strictEqual(next[key],legacy[key],key+' must share one implementation');
  }
});

test('simulation facade remains a direct source re-export without duplicate implementation', async () => {
  const facade = await import('../../src/simulation/index.mjs');
  const legacy = await import('../../lrss/index.mjs');
  assert.deepEqual(Object.keys(facade).sort(), Object.keys(legacy).sort());
  for (const key of Object.keys(legacy)) assert.strictEqual(facade[key], legacy[key], `${key} must retain object identity`);
});

// Export names captured from all 30 M6 forwarding modules before removing the private paths.
// Private helpers stay private. Every public binding must still be the original v1 object.
const m6Surface = [
  ['actor/actor-capabilities', 'createActorCapabilities'],
  ['actor/actor-queries', 'createActorQueries'],
  ['actor/actor-writes', 'createActorWrites'],
  ['actor/actor', 'Actor'],
  ['actor/avatar-residency', 'AvatarResidency'],
  ['actor/committed-state', 'CommittedState'],
  ['actor/preparation-lifetime', 'PreparationLifetime'],
  ['contracts/business-result', 'businessResult prepareBusiness'],
  ['contracts/definitions', 'CONTRACT_VERSION ContractError defineAction defineBody defineGeometry defineMap defineMobTemplate identity immutableData requireContract'],
  ['contracts/population', 'Population'],
  ['execution/action-state', 'actionDuration advanceActionState'],
  ['map/map-lifecycle', 'MapLifecycle'],
  ['map/map-runtime', 'createMapRuntimeRegistry'],
  ['map/phase-driver', 'createPhaseDriver'],
  ['map/tick-driver', 'TickDriver'],
  ['movement/foothold-collision-plan', 'FOOTHOLD_COLLISION_PLAN_MAX_SEGMENTS finiteFootholdSegment footholdYAtX validateFootholdCollisionPlan'],
  ['movement/map-environment', 'MAP_ENVIRONMENT_NAMESPACE mapEnvironmentIsSwim mapEnvironmentRecordKey validateMapEnvironment'],
  ['movement/movement-dynamics', 'DROP_K HELD_BUOYANT_JUMP_MS MAX_FOOTHOLD_TRANSITIONS accelerate approach dropVerticalSpeed footholdTangent integrateFoothold jumpHorizontal physicalBoundsFromFootholds projectOntoFoothold settleGroundTravel stepAirVelocity stepAlongSpeed sweepAirMotion'],
  ['movement/movement-intent', 'movementIntentDuringSkillBody movementIntentFromHeld movementIntentFromHeldForState'],
  ['movement/movement-rope', 'CLIMB_DELTA_PER_TICK stepClimbMovement stepLandMovementWithRope verticalAxisFromIntent'],
  ['movement/movement-sim', 'BUSINESS_TICK_MS BUSINESS_TICK_S GROUND_EPSILON_PX UNCONTACTED_LAYER applyExternalImpulse createMovementState findDropTarget findLandingSegment findSpawnSupportSegment findSupportSegment heldFootholdSupport spacePlatformOf stepMovement'],
  ['movement/movement-step', 'createMovementStateForMap stepMovementForMap'],
  ['movement/movement-water', 'WATER_JUMP_SPEED_MULTIPLIER createWaterMovementState physicalBoundsFromFootholds stepSwimMapMovement stepWaterMovement'],
  ['movement/rope-collision-plan', 'ROPE_COLLISION_PLAN_MAX_SEGMENTS ROPE_HIT_HALF_WIDTH_PX finiteRopeSegment queryRopeSegments validateRopeCollisionPlan'],
  ['movement/simulation-scheduler', 'MAX_CATCH_UP_TICKS SCHEDULER_PURGE_DIAGNOSTIC planSchedulerDrain'],
  ['orchestration/handler', 'Avatar Handler'],
  ['orchestration/handoff', 'prepareHandoff'],
  ['orchestration/host', 'createHost'],
  ['skills/skill-execution', 'advanceExecution executionNodeDue prepareExecutionResult'],
  ['skills/skill-registry', 'MobSkillRegistry PlayerSkillRegistry'],
];
const v1 = 'Actor Avatar AvatarResidency BUSINESS_TICK_MS CONTRACT_VERSION CommittedState ContractError Handler MapLifecycle MobSkillRegistry PlayerSkillRegistry Population PreparationLifetime TickDriver actionDuration advanceActionState advanceExecution businessResult createActorQueries createActorWrites createHost createMapRuntimeRegistry createMovementStateForMap createPhaseDriver defineAction defineBody defineGeometry defineMap defineMobTemplate executionNodeDue prepareBusiness prepareExecutionResult prepareHandoff stepMovementForMap'.split(' ');

test('the public v1 API retains its complete name set', () => {
  assert.deepEqual(Object.keys(root).sort(), v1);
});

for (const [module, symbols] of m6Surface) {
  test(`Simulation preserves the M6 exports of ${module}`, async () => {
    const current = await import(`../../src/simulation/${module}.mjs`);
    assert.deepEqual(Object.keys(current).sort(), symbols.split(' '));
    for (const key of Object.keys(current)) {
      if (Object.hasOwn(legacyEntry, key)) assert.strictEqual(current[key], legacyEntry[key], key);
    }
  });
}
