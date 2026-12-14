/** Source geometry remains in contact.actions; reaction alpha/overrides stay business-side. */
import { list, number, record, requireMob } from "./mob-contract.mjs";
import { assertAdoptedValue } from "../player/player-attack-policy.mjs";

export const ATTACK_INELIGIBLE_TEMPLATES = Object.freeze(["9500200", "9500201", "9500202", "9500203", "9500204"]);
export const MOB_DELAY_OVERRIDE = Object.freeze({ action: "die1", sourceFrame: "4", sourceValue: null,
  durationMs: 120, basis: "PRODUCT-DECISION" });

export function reactionDuration(templateId, name, row) {
  const delay = row.properties?.delay ?? null;
  if (!["hit1", "die1"].includes(name)) return delay;
  if (templateId === "3210450" && name === "die1" && row.frame === "4") {
    requireMob(delay === null, "adopted missing-delay source changed");
    return 120;
  }
  return number(delay, 1, 60000, true);
}

export function deriveMobAttack(source, rows, actions) {
  const alpha = Object.fromEntries(Object.keys(actions).map(name => [name,
    rows.filter(r => r.action === name).sort((a, b) => Number(a.frame) - Number(b.frame)).map(row => {
      const { a0 = null, a1 = null } = row.properties ?? {};
      if (a0 === null && a1 === null) return null;
      number(a0, 0, 255, true); number(a1, 0, 255, true);
      return { a0, a1 };
    })]));
  const eligible = !ATTACK_INELIGIBLE_TEMPLATES.includes(source.mobId);
  return { eligible, reason: eligible ? null : "source-absent-main-rect", alpha,
    delayOverrides: source.mobId === "3210450" ? [{ ...MOB_DELAY_OVERRIDE }] : [] };
}

export function validateMobAttack(attack, template) {
  record(attack, ["eligible", "reason", "alpha", "delayOverrides"]);
  const eligible = !ATTACK_INELIGIBLE_TEMPLATES.includes(template.templateId);
  requireMob(attack.eligible === eligible && attack.reason === (eligible ? null : "source-absent-main-rect"), "attack eligibility mismatch");
  record(attack.alpha, Object.keys(template.actions));
  for (const [name, action] of Object.entries(template.actions)) {
    const alpha = list(attack.alpha[name], action.frames.length);
    requireMob(alpha.length === action.frames.length, "alpha/playback count mismatch");
    alpha.forEach(value => {
      if (value === null) return;
      record(value, ["a0", "a1"]); number(value.a0, 0, 255, true); number(value.a1, 0, 255, true);
    });
    if (name !== "die1") for (const frame of template.contact.actions[name]) {
      requireMob(eligible ? frame.mainRect !== null : frame.mainRect === null, "unaudited live main rectangle absence/presence");
    }
  }
  assertAdoptedValue(attack.delayOverrides, template.templateId === "3210450" ? [MOB_DELAY_OVERRIDE] : []);
  if (template.templateId === "3210450") {
    const index = template.contact.actions.die1.findIndex(f => f.sourceFrame === "4");
    requireMob(index >= 0 && template.actions.die1.frames[index].durationMs === 120, "missing adopted death delay");
  }
}
