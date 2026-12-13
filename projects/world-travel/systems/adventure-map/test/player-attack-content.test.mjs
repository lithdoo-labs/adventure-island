import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildCanonicalAdventureSkillContent } from "../../../scripts/pwa/read-adventure-skill-content.mjs";
import { assertPublishedPlayerAttackContent } from "../../../scripts/pwa/validate-player-attack-content.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { validateMapSimulationPlan } from "../map/map-simulation-plan.mjs";
import { validatePlayerAttackContentPlan } from "../combat/player/player-attack-content-plan.mjs";
import { validateDamageGlyphRows } from "../presentation/combat/damage-glyph-plan.mjs";
import { validateMobData } from "../../../../../src/presentation/components/ms-mob/src/validate.mjs";
import { planInput, stamp } from "./mob-plan-fixture.mjs";

const root = new URL("../../../", import.meta.url);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFile(new URL(path, root));
const built = await buildCanonicalAdventureSkillContent();
const plan = assertPublishedPlayerAttackContent(built.entries);

test("21 newly decoded NoRed PNGs match the pinned import and historical source audit; Violet bytes remain original", async () => {
  const imported = JSON.parse(await read("design/references/M8.4-NORED-IMPORT-RESULT.json"));
  const historical = JSON.parse(await read("design/references/M8.3-DAMAGE-CONTENT-AUDIT.json"));
  assert.equal(imported.sourcePin, "46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82");
  assert.equal(imported.sourceMode, "pinned-wz-redecoded");
  assert.equal(imported.glyphs.length, 21);
  for (const glyph of imported.glyphs) {
    const prior = historical.glyphs.find(g => `Effect.wz/${g.path}` === glyph.source);
    assert.equal(glyph.rgbaSha256, prior.rgbaSha256);
    assert.deepEqual([glyph.width, glyph.height], prior.size);
    assert.deepEqual([glyph.originX, glyph.originY], prior.origin);
    const entry = built.entries.find(e => e.namespace === "resource.Effect" && e.key === glyph.resource);
    assert.equal(sha(entry.bytes), glyph.pngSha256);
  }
  const incoming = JSON.parse(await read("design/references/M8.3-CONTENT-IMPORT-RESULT.json"));
  for (const glyph of incoming.glyphs) {
    const entry = built.entries.find(e => e.namespace === "resource.Effect" && e.key === glyph.resource);
    assert.equal(sha(entry.bytes), glyph.pngSha256);
  }
});

test("attack content carries adopted nodes, level-30 geometry, 32 target frames and 21 stamped glyphs without damage formula", () => {
  assert.deepEqual(plan.policy.skills["5121004"].nodeTimesMs, [540,720,900,1080,1260,1440,1620,1800]);
  assert.deepEqual(plan.policy.skills["5121005"].nodeTimesMs, [270]);
  assert.equal(plan.skills["5121004"].maxTargets, 1); assert.equal(plan.skills["5121005"].maxTargets, 6);
  assert.equal(Object.values(plan.skills).flatMap(s => Object.values(s.effects).flatMap(e => e.clip.frames)).length, 32);
  assert.equal(plan.glyphs.length, 21); assert.equal(plan.policy.snatchSpecial, "disabled");
  assert.ok(Object.isFrozen(plan.skills["5121004"].range));
  assert.equal(/"(?:mpCon|damage|hp|time|stun)":/u.test(JSON.stringify(plan.skills)), false);
});

test("final-byte validation rejects missing, replaced or stale resources, groups and adopted decisions", () => {
  const glyph = built.entries.find(e => e.key === "basic/NoRed0/Miss");
  const hit = built.entries.find(e => e.key === "skill/5121004/hit/0/0");
  for (const absent of [glyph, hit, built.entries.find(e => e.key === "outgoing.red"), built.entries.find(e => e.namespace === "struct.AdventurePlayerAttackPlan")]) {
    assert.throws(() => assertPublishedPlayerAttackContent(built.entries.filter(e => e !== absent)), /missing/);
  }
  const replace = (entry, bytes) => built.entries.map(e => e === entry ? { ...e, bytes } : e);
  const corrupt = Buffer.from(glyph.bytes); corrupt[24] ^= 1;
  assert.throws(() => assertPublishedPlayerAttackContent(replace(glyph, corrupt)), /compatibility/);
  const resized = Buffer.from(hit.bytes); resized.writeUInt32BE(2, 16);
  assert.throws(() => assertPublishedPlayerAttackContent(replace(hit, resized)), /size/);
  const record = built.entries.find(e => e.namespace === "struct.AdventurePlayerAttackPlan");
  for (const mutate of [p => p.policy.skills["5121004"].nodeTimesMs[0]++, p => p.skills["5121005"].range.right++,
    p => p.skills["5121004"].effects.hit.clip.frames[0].resource.contentVersion = stamp("2"),
    p => p.skills["5121005"].effects.mob.clip.playback.unknown = 1,
    p => p.glyphs[0].originX++]) {
    const changed = structuredClone(plan); mutate(changed);
    assert.throws(() => assertPublishedPlayerAttackContent(replace(record, Buffer.from(JSON.stringify(changed)))));
  }
  assert.throws(() => validatePlayerAttackContentPlan({ ...plan, formatVersion: 2 }));
});

test("glyph families are explicit and complete; no mixing, duplicate or violet fallback", () => {
  const rows = plan.glyphs.map(g => ({ ...g, resource: g.resource.key }));
  validateDamageGlyphRows(rows, "NoRed");
  assert.throws(() => validateDamageGlyphRows(rows));
  for (const mutate of [r => r.pop(), r => r[1] = r[0], r => r[0].family = "NoViolet",
    r => r[0].resource = "basic/NoViolet0/0", r => r[0].width = 129]) {
    const changed = structuredClone(rows); mutate(changed);
    assert.throws(() => validateDamageGlyphRows(changed, "NoRed"));
  }
});

test("new reactions require resources, positive delays and audited live rectangles; alpha is business-only", () => {
  for (const mutate of [
    p => p.templateSources[0].record.actions.splice(p.templateSources[0].record.actions.indexOf("hit1"), 1),
    p => p.templateSources[0].resources.delete("mob/1000000/die1/0"),
    p => delete p.templateSources[0].frames.find(f => f.action === "die1").properties.delay,
    p => p.templateSources[0].frames.find(f => f.action === "hit1").properties.delay = 0,
    p => p.templateSources[0].frames.find(f => f.action === "die1").properties.a0 = 255,
    p => { const f = p.templateSources[0].frames.find(f => f.action === "hit1"); delete f.properties.lt; delete f.properties.rb; f.bodyRectStatus = "source-absent"; },
  ]) { const input = planInput(); mutate(input); assert.throws(() => buildMapSimulationPlan(input)); }
  const input = planInput();
  Object.assign(input.templateSources[0].frames.find(f => f.action === "die1").properties, { a0: 255, a1: 0 });
  const derived = buildMapSimulationPlan(input), template = derived.templates[0];
  assert.deepEqual(template.attack.alpha.die1[0], { a0: 255, a1: 0 });
  assert.notEqual(derived.compatibilityStamp, buildMapSimulationPlan(planInput()).compatibilityStamp);
  const data = { presentation: { sceneEpoch: 1, bodyKey: "mob:test" }, mirroring: template.mirroring, actions: template.actions };
  validateMobData(data);
  for (const mutate of [d => d.actions.hit1.playback.mode = "loop", d => d.actions.die1.frames[0].durationMs = null,
    d => d.actions.die1.frames[0].a0 = 255, d => d.attack = template.attack]) {
    const changed = structuredClone(data); mutate(changed); assert.throws(() => validateMobData(changed));
  }
  assert.throws(() => validateMapSimulationPlan({ ...derived, formatVersion: 2 }));
});

test("real content preserves the single death-delay override, extra contact boxes, noFlip and zoo exclusion", async () => {
  const death = (await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "200082300" })).plan.templates.find(t => t.templateId === "3210450");
  assert.equal(death.actions.die1.frames.reduce((n, f) => n + f.durationMs, 0), 900);
  assert.deepEqual(death.attack.delayOverrides, [{ action: "die1", sourceFrame: "4", sourceValue: null, durationMs: 120, basis: "PRODUCT-DECISION" }]);
  const source = (await read("content/[FSDB]adventure/[group]mob.ActionFrame/mob.3210450.jsonl")).toString().trim().split("\n").map(JSON.parse);
  assert.equal(source.find(f => f.action === "die1" && f.frame === "4").properties.delay, undefined);
  const zoo = (await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "230000003" })).plan;
  for (const template of zoo.templates) {
    assert.equal(template.attack.eligible, false); assert.equal(template.attack.reason, "source-absent-main-rect");
    assert.ok(template.actions.hit1 && template.actions.die1);
  }
  const multi = (await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "230020100" })).plan.templates.find(t => t.templateId === "3000006");
  assert.equal(multi.contact.actions.hit1[0].contactRects.length, 2);
  assert.ok(multi.contact.actions.hit1[0].mainRect);
  const fixed = (await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "230040000" })).plan.templates.find(t => t.templateId === "8140555");
  assert.equal(fixed.mirroring, "fixed"); assert.equal(fixed.attack.eligible, true);
});
