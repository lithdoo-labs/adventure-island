import { mobPlacement } from "../mob/mob-placement.mjs";
/** One incoming reducer for ordinary + body contact. Same RNG, clocks, feedback and impulse request. */
import { createContactState, setContactAdmission, synchronizeContactSequence, resetContactContext,
  validateContactTickInput, settleIncomingSelection, contactFeedback } from './contact-state.mjs';
import { contactPairIntersection, validateContactPoint } from './contact-geometry.mjs';
import { freezeDeep, id, list, number, oneOf, record, requireMob } from '../mob/mob-contract.mjs';
import { sameMobTargetContext, validateMobTargetContext } from '../mob/mob-combat-state.mjs';
import { MOB_ORDINARY_POLICY } from '../mob/mob-ordinary-attack-policy.mjs';

export const INCOMING_POLICY_ID = MOB_ORDINARY_POLICY.incomingPolicyId;
const contexts = new WeakMap();
const contextOf = state => { const value = contexts.get(state); requireMob(value, 'expected owned incoming state'); return value; };
const bind = (state, context) => { contexts.set(state, context); return state; };
export function createIncomingHitState({ context, ...options }) {
  validateMobTargetContext(context);
  return bind(createContactState({ ...options, sceneEpoch: context.sceneEpoch, targetId: context.playerId }), freezeDeep({ ...context }));
}
export const incomingHitContext = state => contextOf(state);
export const setIncomingHitAdmission = (state, value) => bind(setContactAdmission(state, value), contextOf(state));
export const synchronizeIncomingHitSequence = (state, value) => bind(synchronizeContactSequence(state, value), contextOf(state));
export function resetIncomingHitContext(state, { kind, context = contextOf(state) }) {
  const prior = contextOf(state); validateMobTargetContext(context);
  requireMob(context.playerSessionToken === prior.playerSessionToken, 'new Frame session requires a new incoming owner');
  if (kind === 'body') requireMob(sameMobTargetContext(prior, context), 'body change cannot change target identity');
  else requireMob(context.contextRevision > prior.contextRevision, 'successful travel must increase target revision');
  return bind(resetContactContext(state, { kind, sceneEpoch: context.sceneEpoch }), freezeDeep({ ...context }));
}
export const incomingHitFeedback = (state, input) => { contextOf(state); return contactFeedback(state, input); };

export function incomingMobSources(runtime) {
  return runtime.mobs.map(m => {
    const placement = mobPlacement(runtime.plan,m);
    // Motion coordinates are supplied separately by the ordinary owner to avoid any duplicated simulation.
    return { instanceId: m.instanceId, sourcePlacementId: m.placementId, sourceOrder: placement.sourceOrder,
      alive: m.combat.life === 'alive', issuedSerial: m.ai.nextAttackSerial - 1, target: m.ai.target ? { ...m.ai.target } : null };
  });
}
function validateIntersection(value, type) {
  if (type < 2) { record(value, ['kind']); oneOf(value.kind, [type === 0 ? 'ordinary-rectangle' : 'ordinary-circle']); }
  else {
    record(value, ['kind', 'enter', 'exit', 'point']); oneOf(value.kind, ['ordinary-projectile', 'ordinary-projectile-birth']);
    number(value.enter, 0, 1); number(value.exit, value.enter, 1); validateContactPoint(value.point);
    requireMob(value.kind === 'ordinary-projectile' ? value.enter < value.exit : value.enter === 0 && value.exit === 0, 'invalid ordinary collision interval');
  }
}

/** Select before settlement so an encounter can arbitrate an additional area entry. */
export function selectIncomingHit(state, input, context) {
  validateMobTargetContext(context);
  record(input, ['tick', 'sceneEpoch', 'geometryRevision', 'player', 'candidates', 'ordinaryCandidates', 'context', 'sources']);
  validateMobTargetContext(input.context); requireMob(sameMobTargetContext(context, input.context), 'stale incoming target context');
  validateContactTickInput(state, { tick: input.tick, sceneEpoch: input.sceneEpoch, geometryRevision: input.geometryRevision,
    player: input.player, candidates: input.candidates });
  const sources = new Map(), orders = new Set(), placements = new Set();
  for (const source of list(input.sources, 128)) {
    record(source, ['instanceId', 'sourcePlacementId', 'sourceOrder', 'alive', 'issuedSerial', 'target']);
    id(source.instanceId); id(source.sourcePlacementId); number(source.sourceOrder, 0, 1_000_000, true);
    number(source.issuedSerial, 0, Number.MAX_SAFE_INTEGER, true); oneOf(source.alive, [true, false]);
    if (source.target !== null) validateMobTargetContext(source.target);
    requireMob(!sources.has(source.instanceId) && !orders.has(source.sourceOrder) && !placements.has(source.sourcePlacementId), 'ambiguous incoming source roster');
    sources.set(source.instanceId, source); orders.add(source.sourceOrder); placements.add(source.sourcePlacementId);
  }
  const eligible = [], seen = new Set();
  for (const c of list(input.ordinaryCandidates, 128)) {
    record(c, ['kind', 'tick', 'geometryRevision', 'sceneEpoch', 'contextRevision', 'targetSessionToken', 'sourceInstanceId',
      'sourcePlacementId', 'sourceOrder', 'castSerial', 'action', 'sourceType', 'intersection', 'sourcePoint', 'numberAnchor']);
    oneOf(c.kind, ['ordinary']); id(c.sourceInstanceId); id(c.sourcePlacementId); number(c.sourceOrder, 0, 1_000_000, true);
    number(c.castSerial, 1, Number.MAX_SAFE_INTEGER, true); requireMob(/^attack[1-9][0-9]*$/u.test(c.action), 'invalid incoming ordinary action');
    oneOf(c.sourceType, [0, 1, 2]); validateIntersection(c.intersection, c.sourceType); validateContactPoint(c.sourcePoint);
    if (c.numberAnchor !== null) validateContactPoint(c.numberAnchor);
    number(c.tick, 0, Number.MAX_SAFE_INTEGER, true); number(c.geometryRevision, 0, Number.MAX_SAFE_INTEGER, true);
    number(c.sceneEpoch, 0, Number.MAX_SAFE_INTEGER, true); number(c.contextRevision, 0, Number.MAX_SAFE_INTEGER, true); id(c.targetSessionToken);
    requireMob(!seen.has(c.sourceInstanceId), 'duplicate ordinary source candidate'); seen.add(c.sourceInstanceId);
    const source = sources.get(c.sourceInstanceId);
    if (c.tick !== state.nextTick || c.geometryRevision !== state.geometryRevision || c.sceneEpoch !== context.sceneEpoch
      || c.contextRevision !== context.contextRevision || c.targetSessionToken !== context.playerSessionToken
      || !source?.alive || !sameMobTargetContext(source.target, context) || c.castSerial !== source.issuedSerial) continue;
    requireMob(source.sourcePlacementId === c.sourcePlacementId && source.sourceOrder === c.sourceOrder, 'ordinary candidate/source identity conflict');
    requireMob(c.numberAnchor === null ? input.player.numberAnchor === null : input.player.numberAnchor!==null
      && c.numberAnchor.worldX===input.player.numberAnchor.worldX && c.numberAnchor.worldY===input.player.numberAnchor.worldY, 'ordinary candidate has stale number anchor');
    eligible.push(c);
  }
  requireMob(input.candidates.length + input.ordinaryCandidates.length <= 256, 'incoming candidate limit exceeded');
  let reason = 'no-contact', selected = null, intersection = null, sourceKind = 'contact', ordinaryIdentity;
  if (state.admission !== 'ready') reason = 'admission-closed';
  else if (state.protectionRemainingMs > 0) reason = 'protected';
  else if (input.player.frame.mainRect === null) reason = 'empty-player-body';
  else if (input.player.numberAnchor === null) reason = 'anchor-unavailable';
  else {
    eligible.sort((a,b) => a.sourceOrder - b.sourceOrder || (a.sourcePlacementId < b.sourcePlacementId ? -1 : a.sourcePlacementId > b.sourcePlacementId ? 1 : 0) || a.castSerial - b.castSerial);
    if (eligible.length) {
      const c = eligible[0]; selected = { instanceId: c.sourceInstanceId, sourcePlacementId: c.sourcePlacementId, motion: { current: c.sourcePoint } };
      intersection = c.intersection; sourceKind = 'ordinary'; ordinaryIdentity = { castSerial: c.castSerial, action: c.action,
        sourceType: c.sourceType, contextRevision: c.contextRevision, targetSessionToken: c.targetSessionToken };
    } else for (const c of [...input.candidates].sort((a,b) => a.sourceOrder - b.sourceOrder)) {
      const source = sources.get(c.instanceId);
      if (!c.active || c.sceneEpoch !== context.sceneEpoch || !c.frame.eligible || !source?.alive) continue;
      requireMob(source.sourcePlacementId === c.sourcePlacementId && source.sourceOrder === c.sourceOrder, 'contact candidate/source identity conflict');
      intersection = contactPairIntersection(input.player.frame, input.player.motion, c.frame, c.motion);
      if (intersection) { selected = c; break; }
    }
  }
  return { player: input.player, selected, intersection, reason, sourceKind, ordinaryIdentity, rulesVersion: INCOMING_POLICY_ID };
}

export function stepIncomingHitTick(state, input, mistEntry) {
  const context = contextOf(state);
  const selection=selectIncomingHit(state,input,context);
  if (mistEntry && !selection.selected && selection.reason==='no-contact') {
    Object.assign(selection,{selected:mistEntry.selected,intersection:mistEntry.intersection,sourceKind:'mob-mist'});
  }
  const result = settleIncomingSelection(state,selection);
  bind(result.state, context); return result;
}

export function stepIncomingHitTicks(state, inputs) {
  contextOf(state); list(inputs, 8); const outcomes = [], decisions = [];
  for (const input of inputs) {
    const result = stepIncomingHitTick(state, input); state = result.state;
    if (result.outcome) outcomes.push(result.outcome); decisions.push(result.reason);
  }
  return Object.freeze({ state, outcomes: Object.freeze(outcomes), decisions: Object.freeze(decisions) });
}
