/** Business transaction adapter; the formal owner supplies the feedback preflight. */
import { requireMob } from "./mob-contract.mjs";
import { captureSnapshot, mobPosition, mobActionFrame, mobFacing } from "./map-runtime-state.mjs";
import { createAttackMapState, createPlayerAttackState, synchronizePlayerAttackMap, stepPlayerAttackTick, rejectPlayerAttackTick, finishPlayerAttack } from "./player-attack-state.mjs";

const owners = new WeakMap();
function readMap(runtime) {
  return createAttackMapState({ plan: runtime.plan, instanceGeneration: runtime.instanceGeneration,
    attackRngState: runtime.attackRngState, mobs: runtime.mobs.map(m => ({ instanceId: m.instanceId,
      placementId: m.placementId, templateId: m.templateId, life: m.combat.life, skillHitCount: m.combat.skillHitCount })) });
}

export function createMapAttackState(runtime, { contentPlan, sceneEpoch, atMs = 0, eventSequence = 0, lastCastSerial = 0 }) {
  captureSnapshot(runtime);
  requireMob(!owners.has(runtime) || sceneEpoch > owners.get(runtime).sceneEpoch, "runtime already has an attack owner");
  const state = createPlayerAttackState({ map: readMap(runtime), contentPlan, sceneEpoch, atMs, eventSequence, lastCastSerial });
  owners.set(runtime, { sceneEpoch, atMs, simulationTimeMs: runtime.simulationTimeMs });
  return state;
}

export function mapAttackTargetViews(runtime) {
  return runtime.mobs.filter(m => m.combat.life === "alive").map(m => {
    const position = mobPosition(runtime.plan, m);
    return { instanceId: m.instanceId, worldX: position.worldX, worldY: position.worldY,
      facing: mobFacing(runtime.plan, m), action: m.action, frameIndex: mobActionFrame(runtime.plan, m).frameIndex };
  });
}

/** Apply only a DR-02 reaction on a private draft, before any live mutation. */
function react(plan, mob, reaction, count) {
  const c = mob.combat, incomingFacing = reaction.direction === 1 ? "left" : "right";
  const facing = reaction.terminal && c.pose === "hit" ? mobFacing(plan, mob) : incomingFacing;
  c.life = reaction.terminal ? "dying" : "alive"; c.skillHitCount = count;
  c.pose = reaction.terminal ? "die" : "hit"; c.reactionFacing = facing;
  c.recoil = reaction.recoil === "replace" ? { direction: reaction.direction, elapsedMs: 0 }
    : reaction.recoil === "clear" ? null : c.recoil;
  mob.action = reaction.action; mob.actionElapsedMs = 0;
  if (mob.motion.kind === "free") mob.motion.velocityX = mob.motion.velocityY = 0;
}

function prepareResult(runtime, result, prepareFeedback) {
  const changed = result.reactions.length || result.settlements.length;
  const draft = { ...runtime, attackRngState: result.map.attackRngState,
    mobs: changed ? structuredClone(runtime.mobs) : runtime.mobs };
  const byId = new Map(draft.mobs.map(m => [m.instanceId, m]));
  for (const reaction of result.reactions) react(runtime.plan, byId.get(reaction.targetInstanceId), reaction,
    byId.get(reaction.targetInstanceId).combat.skillHitCount);
  for (const settled of result.settlements) byId.get(settled.targetInstanceId).combat.skillHitCount = settled.countAfter;
  if (changed) captureSnapshot(draft);
  return { draft, feedback: prepareFeedback?.(draft, result) };
}

/** No live writes until the caller's Portal publication succeeds. */
export function prepareMapAttackCancellation(runtime, state, prepareFeedback = null) {
  const owner = owners.get(runtime);
  requireMob(owner && owner.sceneEpoch === state.sceneEpoch && owner.atMs === state.atMs
    && owner.simulationTimeMs === runtime.simulationTimeMs, "stale attack cancellation");
  const result = finishPlayerAttack(synchronizePlayerAttackMap(state, readMap(runtime)));
  const prepared = prepareResult(runtime, result, prepareFeedback);
  let committed = false;
  return { state: result.state, runtime: prepared.draft, feedback: prepared.feedback, settlements: result.settlements,
    assertCurrent() { requireMob(!committed && owners.get(runtime) === owner, "stale attack cancellation"); },
    commit() { runtime.mobs = prepared.draft.mobs; runtime.attackRngState = prepared.draft.attackRngState;
      owners.set(runtime, { ...owner }); committed = true; } };
}

/** Call after exactly one motion tick. Returned state/sequence/feedback must be retained by the caller.
 * The transient DR-02 map is only a read/compute view: all persistent fields commit here together.
 */
export function stepMapAttackTick(runtime, state, input, prepareFeedback = null) {
  const owner = owners.get(runtime);
  const stale = () => Object.freeze({ kind: "stale", state, eventSequence: state.eventSequenceFloor,
    outcomes: Object.freeze([]), reactions: Object.freeze([]) });
  if (!owner || state.sceneEpoch !== owner.sceneEpoch || state.atMs !== owner.atMs
    || input.sceneEpoch !== owner.sceneEpoch || input.mapGeneration !== runtime.instanceGeneration
    || input.atMs <= state.atMs || runtime.simulationTimeMs !== owner.simulationTimeMs + 20) return stale();
  const map = readMap(runtime), rebased = synchronizePlayerAttackMap(state, map);
  let result = stepPlayerAttackTick(rebased, map, { ...input, targets: mapAttackTargetViews(runtime) });
  if (result.kind === "stale") return stale();
  let feedback, prepared;
  try { prepared = prepareResult(runtime, result, prepareFeedback); }
  catch (error) {
    result = rejectPlayerAttackTick(rebased, result.state.atMs, input.eventSequence, error);
    // A failed new node may still terminate a cast with earlier committed positives.
    // No new outcomes are replayed; the same feedback preflight guards the termination.
    prepared = prepareResult(runtime, result, prepareFeedback);
  }
  runtime.mobs = prepared.draft.mobs; feedback = prepared.feedback;
  runtime.attackRngState = result.map.attackRngState;
  owners.set(runtime, { sceneEpoch: owner.sceneEpoch, atMs: result.state.atMs, simulationTimeMs: runtime.simulationTimeMs });
  const { map: _readView, ...committed } = result;
  return Object.freeze({ ...committed, feedback });
}
