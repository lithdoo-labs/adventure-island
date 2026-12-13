import { projectionHash } from '../../../../src/content/identity/hash.mjs';
import { freezeDeep, requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { CONTACT_TICK_MS as TICK } from '../../systems/adventure-map/combat/contact/contact-state.mjs';
import { M85_PLAYER_ATTACK_POLICY } from '../../systems/adventure-map/combat/player/player-attack-policy.mjs';

const FAMILY = { 127: 'dispel', 129: 'banish', 131: 'mist', 140: 'physical', 141: 'magic', 200: 'summon' };
export const REFERENCE_POLICY = 'm86-reference-skills-v2';
export const policy = freezeDeep({ healthCost: 'none', healthGate: 'positive-aggro-only', mpCost: 'none',
  dispel: 'current-transform-only', banish: 'lowest-authored-matching-spawn-index',
  mist: 'level-time-enter-once-until-exit', immunity: 'timed-exclusive-status',
  playerAttackOutcome: M85_PLAYER_ATTACK_POLICY.outcome,
  summon: { perCaster: 30, mapPopulation: 80, support: 'first-floor-below', frameMs: 100 },
  absentRelease: 'body-end', explicitZeroReleaseMs: TICK, commonRecoveryAfterBodyMs: 1000 });

export function compileReferencePolicy(facts, baseline) {
  const REFERENCE_STAMP = projectionHash({ policyId: REFERENCE_POLICY, policy, facts });
  const referenceLevels = freezeDeep(Object.fromEntries(facts.levels.map(level => {
    const fields = level.sourceFields;
    const bindings = level.activeReferences.map(ref => {
      const bodyExitAgeMs = Math.ceil(ref.bodyDurationMs / TICK) * TICK;
      const releaseMs = ref.sourceEffectAfterPresent
        ? Math.max(TICK, Math.ceil(ref.sourceEffectAfter / TICK) * TICK)
        : bodyExitAgeMs;
      return { ...ref, previousStatus: ref.status, status: 'ADOPT',
        bodyExitAgeMs, adoptedReleaseAgeMs: releaseMs, releaseMs };
    });
    return [`${level.skillId}/${level.level}`, { ...level, family: FAMILY[level.skillId],
      cooldownMs: fields.interval * 1000, bindings }];
  })));

  /** The old manifest remains reproducible; this addendum is the complete offline adoption view. */
  const referenceAdoption = freezeDeep({
    policyId: REFERENCE_POLICY, policy, policyStamp: REFERENCE_STAMP, publishable: false, runtimeIntegrated: false,
    definitions: baseline.definitions.map(d => {
      const spec = referenceLevels[`${d.skillId}/${d.level}`];
      return spec ? { skillId: d.skillId, level: d.level, status: 'ADOPT', basis: 'REFERENCE-PRODUCT',
        family: spec.family, previousStatus: d.status, source: spec.source, bindings: spec.bindings.map(b => ({
          templateId: b.templateId, sourceIndex: b.sourceIndex, action: b.action, releaseMs: b.releaseMs,
          durationMs: b.bodyDurationMs })) } : d;
    }),
    activeReferences: baseline.activeReferences.map(r => {
      const spec = referenceLevels[`${r.skillId}/${r.level}`];
      if (!spec) return r;
      const binding = spec.bindings.find(b => b.templateId === r.templateId && b.sourceIndex === r.sourceIndex);
      requireMob(binding, 'missing reference skill binding');
      return { ...r, previousStatus: r.status, status: binding.status,
        bodyExitAgeMs: binding.bodyExitAgeMs, adoptedReleaseAgeMs: binding.releaseMs };
    }),
    ordinarySideEffects: baseline.ordinarySideEffectDecisions,
  });
  return { referenceLevels, referenceAdoption, REFERENCE_STAMP };
}
