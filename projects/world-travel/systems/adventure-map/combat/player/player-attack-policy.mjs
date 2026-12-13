/** M8.4 product decisions, not a recovered CMS079 damage/timing formula. */
import { freezeDeep, record, requireMob } from "../mob/mob-contract.mjs";

export const PLAYER_ATTACK_POLICY = freezeDeep({
  id: "m84-player-attack-v2", attackSpeed: 6, level: 30,
  selection: "first-node-frozen-origin-and-targets", geometry: "current-main-rect-strict-overlap",
  order: "horizontal-distance-source-order-placement-id", laterNodes: "recheck-no-backfill",
  outcome: { distribution: "uniform-integer", min: 0, max: 200, miss: 0, knockbackAbove: 100, lethalSkillHitCount: 3, countAt: "cast-settlement", snapshotVersion: 3 },
  recoil: { speedPxPerSec: 130, decelerationPxPerSec2: 400, maxDurationMs: 325,
    ground: "horizontal-route-clamp", free: "fixed-y-roaming-clamp", stationary: "persistent-offset-world-clamp" },
  snatchSpecial: "disabled", marker: "hit-pose-only", tickOrder: "attack-before-contact-cancel-wins-v2",
  skills: {
    "5121004": { nodeTimesMs: [540, 720, 900, 1080, 1260, 1440, 1620, 1800], maxTargets: 1,
      range: { left: -300, top: -150, right: -20, bottom: 15 } },
    "5121005": { nodeTimesMs: [270], maxTargets: 6,
      range: { left: -300, top: -100, right: -50, bottom: 15 } },
  },
});

/** Explicit M8.5 compatibility metadata; CR-01 gameplay values are inherited verbatim. */
export const M85_PLAYER_ATTACK_POLICY = freezeDeep({ ...structuredClone(PLAYER_ATTACK_POLICY),
  id: 'm85-player-attack-v3', outcome: { ...PLAYER_ATTACK_POLICY.outcome, snapshotVersion: 4 },
  marker: 'reaction-active', tickOrder: 'player-attack-before-ordinary-before-contact-v1' });

/** Closed structural equality also rejects extra keys and reordered node arrays. */
export function assertAdoptedValue(actual, expected) {
  if (Array.isArray(expected)) {
    requireMob(Array.isArray(actual) && actual.length === expected.length, "adopted array mismatch");
    expected.forEach((v, i) => assertAdoptedValue(actual[i], v));
  } else if (expected && typeof expected === "object") {
    record(actual, Object.keys(expected));
    for (const key of Object.keys(expected)) assertAdoptedValue(actual[key], expected[key]);
  } else requireMob(actual === expected, "adopted policy mismatch");
}
