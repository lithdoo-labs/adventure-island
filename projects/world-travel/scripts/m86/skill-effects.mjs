/** Isolated consumers of the skill session's entry controls and prepared M8.5 geometry. */
import { requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { movementIntentDuringSkillBody, movementIntentFromHeld } from '../../../../src/simulation/movement/movement-intent.mjs';
import { stepMovementForMap } from '../../../../src/simulation/movement/movement-step.mjs';
import { selectIncomingHit } from '../../systems/adventure-map/combat/contact/incoming-hit-state.mjs';
import { ordinaryPlayerWorldRect } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-runtime.mjs';
import { settleIncomingSelection } from '../../systems/adventure-map/combat/contact/contact-state.mjs';
import { mergeContactImpulse } from '../../systems/adventure-map/combat/contact/contact-impulse.mjs';

export function requirePreparedMotion(plan, prepared) {
  requireMob(prepared?.movementConfig && Array.isArray(prepared.ropeCollisionPlan?.segments),
    'missing prepared player motion plan for ' + plan.mapId);
  if (plan.motionConfig) {
    requireMob(prepared.mapId === plan.mapId && prepared.mapEnvironment?.source?.contentVersion === plan.mapEnvironment.contentVersion
      && prepared.movementConfig.source?.contentVersion === plan.motionConfig.physicsVersion, 'incompatible prepared player motion plan');
  }
}

export function advanceControlledMovement(state, plan, prepared, input, controls) {
  requirePreparedMotion(plan, prepared);
  const before = state.movement;
  const enabled = controls.allowActiveMovement && !state.playerCast && input.ready !== false && !input.travelPending;
  const motion = input.motion ?? {};
  const held = movementIntentFromHeld(motion.held);
  const intent = enabled ? held : movementIntentDuringSkillBody(held, before.facing);
  const pressed = enabled && motion.jumpPressed === true;
  const after = stepMovementForMap(before, intent, plan.footholdCollisionPlan, prepared.ropeCollisionPlan,
    prepared.movementConfig, plan.mapEnvironment, {
      jumpPressed: pressed && !intent.down, jumpHeld: intent.jump, dropPressed: pressed && intent.down,
      sitPressed: enabled && motion.sitPressed === true, activeMotionScale: controls.activeMotionScale,
      fieldLimit: prepared.mapEnvironment?.fieldLimit, seats: prepared.seats, portalEntries: prepared.portalLogicalIndex?.entries,
    });
  const dx = after.worldX - before.worldX, dy = after.worldY - before.worldY;
  state.rect = { left: state.rect.left + dx, right: state.rect.right + dx,
    top: state.rect.top + dy, bottom: state.rect.bottom + dy };
  state.movement = after;
}

// The ordinary attack owner supplies its already-resolved release/projectile candidates.
// Body contact still runs the original swept-frame test; deaths from this tick win.
function selectPrepared(state, room, plan, frame) {
  const epoch = state.contact.sceneEpoch;
  const context = { playerId: state.session.playerId, playerSessionToken: state.session.token,
    sceneEpoch: epoch, contextRevision: epoch };
  const rect = ordinaryPlayerWorldRect(frame.player);
  requireMob(rect === null ? !state.session.bodyReady : state.session.bodyReady &&
    Object.keys(state.rect).every(k => Math.abs(rect[k] - state.rect[k]) < 1e-7), 'incoming player frame differs from skill geometry');
  if (state.movement) requireMob(frame.player.motion.current.worldX === state.movement.worldX
    && frame.player.motion.current.worldY === state.movement.worldY, 'stale incoming motion');
  const sources = frame.sources.map(s => {
    const p = plan.placements.find(p => p.placementId === s.sourcePlacementId);
    requireMob(p && p.sourceOrder === s.sourceOrder, 'incoming source outside current map');
    return { ...s, alive: s.alive && room.actors[p.placementId].alive };
  });
  return selectIncomingHit(state.contact, { ...frame, sources }, context);
}

export function settleSkillIncoming(state, room, plan, input, entries, available, rulesVersion) {
  const rect = state.rect, x = (rect.left + rect.right) / 2;
  const player = { motion: { current: { worldX: state.movement?.worldX ?? x } }, numberAnchor: { worldX: x, worldY: rect.top } };
  let selection = { player, selected: null, reason: 'no-contact' };
  if (input.incomingFrame && !state.arrival) {
    requireMob(state.session, 'prepared incoming frame requires a skill session');
    selection = selectPrepared(state, room, plan, input.incomingFrame);
  }
  let area = null;
  if (!available || input.incomingProtected || state.arrival) selection = { player, selected: null, reason: 'unavailable' };
  else if (!selection.selected && selection.reason === 'no-contact' && entries.length && !state.contact.protectionRemainingMs
      && state.contact.admission === 'ready') {
    const order = new Map(plan.placements.map(p => [p.placementId, p.sourceOrder]));
    entries.sort((a,b) => (order.get(a.owner) ?? 0) - (order.get(b.owner) ?? 0) || a.id - b.id);
    area = entries[0];
    selection = { player: selection.player, reason: 'mist-entry', rulesVersion, sourceKind: 'mob-mist',
      selected: { sourcePlacementId: area.owner, instanceId: area.owner, motion: { current: { worldX: room.actors[area.owner].x } } },
      intersection: { left: Math.max(area.box.left, rect.left), top: Math.max(area.box.top, rect.top),
        right: Math.min(area.box.right, rect.right), bottom: Math.min(area.box.bottom, rect.bottom) } };
  }
  const result = settleIncomingSelection(state.contact, selection);
  state.contact = result.state;
  if (state.movement && result.outcome?.impulseRequest) {
    state.movement = mergeContactImpulse(state.movement, result.outcome.impulseRequest);
  }
  return { outcome: result.outcome, area };
}
