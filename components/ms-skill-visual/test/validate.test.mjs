import assert from "node:assert/strict";
import test from "node:test";

import { buildCanonicalAdventureSkillPresentationContent } from "../../../scripts/pwa/read-adventure-skill-fsdb.mjs";
import { validateEffectAttrs, validateEffectRenderData, validateMorphAttrs, validateMorphRenderData, validateSkillPresentationPlan } from "../src/validate.mjs";

test("canonical skill presentation plan closes the 94 morph and 17 effect frames", async () => {
  const result = await buildCanonicalAdventureSkillPresentationContent();
  assert.equal(validateSkillPresentationPlan(result.plan), result.plan);
  assert.equal(validateMorphRenderData(result.plan.form.body), result.plan.form.body);
  assert.equal(Object.values(result.plan.form.body.actions).flatMap((clip) => clip.frames).length, 94);
  assert.equal(result.plan.skills["5121001"].effect.clip.frames.length, 16);
  assert.equal(result.plan.skills["5121004"].effect.clip.frames.length, 1);
  assert.equal(validateEffectRenderData({ clip: result.plan.skills["5121001"].effect.clip }).clip.frames.length, 16);
  assert.equal(result.entries.filter((entry) => entry.kind === "resource").length, 105);
});

test("skill presentation validation rejects an unapproved hit branch", async () => {
  const { plan } = await buildCanonicalAdventureSkillPresentationContent();
  const tampered = structuredClone(plan);
  tampered.skills["5121004"].effect.branch = "hit/0";
  assert.throws(() => validateSkillPresentationPlan(tampered), /branch\/follow/u);
});

test("component attrs are exact and use canonical projected integers", () => {
  assert.doesNotThrow(() => validateMorphAttrs({ action: "rope", facing: "right", "frame-index": "5", "elapsed-ms": "0", visible: "true" }));
  assert.doesNotThrow(() => validateEffectAttrs({ "world-x": "-10", "world-y": "20", "stack-rank": "9", visible: "true", facing: "left", "frame-index": "0", "elapsed-ms": "0" }));
  assert.throws(() => validateEffectAttrs({ "world-x": "01", "world-y": "20", "stack-rank": "9", visible: "true", facing: "left", "frame-index": "0", "elapsed-ms": "0" }), /world-x/u);
});
