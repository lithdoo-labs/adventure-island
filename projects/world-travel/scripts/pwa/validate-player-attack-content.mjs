/** Re-derive from FINAL publication bytes; no trust in a reader's cached plan. */
import { contentVersionOf, projectionHash } from "../../../../src/content/identity/hash.mjs";
import { derivePlayerAttackContent, validatePlayerAttackContentPlan,
  PLAYER_ATTACK_PLAN_NAMESPACE, PLAYER_ATTACK_PLAN_KEY, M85_PLAYER_ATTACK_PLAN_KEY } from "../../systems/adventure-map/combat/player/player-attack-content-plan.mjs";
import { requireMob } from "../../systems/adventure-map/combat/mob/mob-contract.mjs";

export function assertPublishedPlayerAttackContent(entries, { formatVersion = 1 } = {}) {
  const byKey = new Map(entries.map(e => [`${e.kind}\0${e.namespace}\0${e.key}`, e]));
  const read = (kind, ns, key) => {
    const entry = byKey.get(`${kind}\0${ns}\0${key}`);
    requireMob(entry, `missing published attack content ${ns}/${key}`);
    const bytes = entry.bytes ?? Buffer.from(entry.body, "base64");
    if (entry.contentVersion !== undefined) requireMob(contentVersionOf(bytes) === entry.contentVersion, "published attack content version mismatch");
    return { ...entry, bytes };
  };
  const levels = {}, visuals = {}, sourceVersions = {};
  const rows = e => e.bytes.toString("utf8").trim().split(/\r?\n/u).map(JSON.parse);
  for (const skillId of ["5121004", "5121005"]) {
    const level = read("group", "group.skill.Level", `skill.${skillId}`), visual = read("group", "group.skill.VisualFrame", `skill.${skillId}`);
    levels[skillId] = rows(level); visuals[skillId] = rows(visual);
    sourceVersions[skillId] = { level: contentVersionOf(level.bytes), visual: contentVersionOf(visual.bytes) };
  }
  const glyphs = read("group", "group.effect.DamageGlyph", "outgoing.red");
  const payload = derivePlayerAttackContent({ levels, visuals, sourceVersions, formatVersion,
    glyphRows: rows(glyphs), glyphSourceVersion: contentVersionOf(glyphs.bytes),
    resourceFor(key, namespace) {
      const { bytes, mime } = read("resource", namespace, key);
      requireMob(mime === "image/png" && bytes.length >= 33
        && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
        && bytes.readUInt32BE(8) === 13 && bytes.toString("ascii", 12, 16) === "IHDR", "invalid published attack PNG");
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), contentVersion: contentVersionOf(bytes) };
    } });
  const published = validatePlayerAttackContentPlan(JSON.parse(read("record", PLAYER_ATTACK_PLAN_NAMESPACE, formatVersion === 2 ? M85_PLAYER_ATTACK_PLAN_KEY : PLAYER_ATTACK_PLAN_KEY).bytes));
  const { compatibilityStamp, ...actual } = published;
  requireMob(projectionHash(actual) === compatibilityStamp && projectionHash(payload) === compatibilityStamp,
    "published attack plan/source compatibility mismatch");
  return published;
}
