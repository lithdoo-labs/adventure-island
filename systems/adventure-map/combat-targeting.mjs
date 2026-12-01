/** Pure M8 target geometry and deterministic acquisition policy. */
import { mobCurrentFrame, mobTargetEligibility, mobWorldBodyRect } from "./mob-runtime.mjs";

const freeze = Object.freeze;

export const M8_TARGET_POLICIES = freeze({
  "gold-finger-product-v1": freeze({
    evidence: "PRODUCT-DECISION: named replacement for the existing Gold Finger 320 range",
    forwardMin: 0,
    forwardMax: 320,
    verticalTop: -120,
    verticalBottom: 80,
    maxTargets: 1,
  }),
  "dragon-strike-product-v1": freeze({
    evidence: "PRODUCT-DECISION: named replacement for the existing Dragon Strike 520 range",
    forwardMin: 0,
    forwardMax: 520,
    verticalTop: -180,
    verticalBottom: 100,
    maxTargets: 6,
  }),
});

function intersects(a, b) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}
function attackRect(player, policy) {
  const facing = player.facing === "left" ? "left" : "right";
  const left = facing === "left"
    ? player.worldX - policy.forwardMax
    : player.worldX + policy.forwardMin;
  const right = facing === "left"
    ? player.worldX - policy.forwardMin
    : player.worldX + policy.forwardMax;
  return freeze({
    left: Math.min(left, right),
    right: Math.max(left, right),
    top: player.worldY + policy.verticalTop,
    bottom: player.worldY + policy.verticalBottom,
  });
}

/**
 * Acquire at the Impact boundary. Missing source body geometry fails closed.
 * Eligibility is checked again by applyMobHit so delivery remains idempotent.
 */
export function acquireMobTargets(pool, player, { policyId, skillId }) {
  const policy = M8_TARGET_POLICIES[policyId];
  if (!policy) throw new TypeError(`unknown M8 target policy: ${policyId}`);
  const area = attackRect(player, policy);
  const candidates = [];
  for (const mob of pool.mobs) {
    const eligibility = mobTargetEligibility(pool, mob, { skillId });
    if (!eligibility.eligible) continue;
    const frame = mobCurrentFrame(mob);
    const body = mobWorldBodyRect(mob, frame);
    if (body === null || !intersects(area, body)) continue;
    const forwardDistance = player.facing === "left"
      ? player.worldX - body.right
      : body.left - player.worldX;
    const verticalDistance = Math.abs(((body.top + body.bottom) / 2) - player.worldY);
    candidates.push({ mob, forwardDistance: Math.max(0, forwardDistance), verticalDistance });
  }
  candidates.sort((left, right) => (
    left.forwardDistance - right.forwardDistance
    || left.verticalDistance - right.verticalDistance
    || left.mob.placement.sourceIndex - right.mob.placement.sourceIndex
    || left.mob.runtimeId.localeCompare(right.mob.runtimeId, "en")
  ));
  return freeze(candidates.slice(0, policy.maxTargets).map(({ mob }) => mob));
}
