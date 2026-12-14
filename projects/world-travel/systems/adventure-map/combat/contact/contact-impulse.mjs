/** DR-04: consume an accepted contact outcome without advancing physics/time.
 * Invoke once after business commit; rendering/retry must not call this module.
 * The older movement-sim applyExternalImpulse may integrate: do not use it here.
 */
import { CONTACT_RULES_VERSION } from './contact-state.mjs';
import { number, oneOf, record, requireMob } from '../mob/mob-contract.mjs';
import { MOB_ORDINARY_POLICY } from '../mob/mob-ordinary-attack-policy.mjs';

function mergeAxis(current, requested) {
  if (requested < 0 && current > requested) return Math.max(requested, requested + current);
  if (requested > 0 && current < requested) return Math.min(requested, requested + current);
  return current;
}
const quantize = value => Math.round(value * 1000) / 1000;

/** Current Movement state owns medium and drop-through validity. No map lookup,
 * no clamping/teleport, no new jump request and no skill/presentation mutation.
 */
export function mergeContactImpulse(movement, request) {
  record(request, ['velocityX', 'velocityY']);
  for (const value of [request.velocityX, request.velocityY, movement?.velocityX, movement?.velocityY]) {
    requireMob(Number.isFinite(value) && Math.abs(value) <= 1_000_000, 'invalid contact impulse velocity');
  }
  for (const value of [movement.worldX, movement.worldY]) requireMob(Number.isFinite(value), 'invalid contact position');
  oneOf(movement.medium, ['land', 'water']);
  const supported = movement.grounded === true && movement.contact != null;
  const velocityX = quantize(mergeAxis(supported ? 0 : movement.velocityX, request.velocityX));
  const velocityY = quantize(mergeAxis(supported ? 0 : movement.velocityY, request.velocityY));
  const water = movement.medium === 'water';
  return Object.freeze({ ...movement, velocityX, velocityY,
    grounded: false, contact: null, ropeContact: null, seat: null,
    fallTerminalTicks: 0, fallLanding: null,
    mode: water ? 'swim' : velocityY < 0 ? 'jump' : 'fall',
    locomotion: water ? 'swim' : 'jump' });
}

/** null means no accepted event. MISS preserves the exact Movement object.
 * This pure consumer does not maintain a second event-deduplication history;
 * the owner consumes only new outcomes from contact-session.commit().
 */
export function applyContactOutcomeToMovement(movement, outcome) {
  if (outcome === null) return movement;
  requireMob([CONTACT_RULES_VERSION, MOB_ORDINARY_POLICY.incomingPolicyId].includes(outcome?.rulesVersion), 'unknown contact rules');
  if (outcome.rulesVersion === MOB_ORDINARY_POLICY.incomingPolicyId) {
    oneOf(outcome.sourceKind, ['contact', 'ordinary', 'mob-mist']);
    if (outcome.sourceKind === 'ordinary') number(outcome.castSerial, 1, Number.MAX_SAFE_INTEGER, true);
  }
  oneOf(outcome.kind, ['miss', 'damage']);
  if (outcome.kind === 'miss') {
    requireMob(outcome.amount === 0 && outcome.impulseRequest === null, 'invalid MISS outcome');
    return movement;
  }
  number(outcome.amount, 1, 200, true);
  requireMob(outcome.impulseRequest?.velocityY === -270
    && [-270, 270].includes(outcome.impulseRequest?.velocityX), 'invalid damage impulse request');
  return mergeContactImpulse(movement, outcome.impulseRequest);
}
