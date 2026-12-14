import assert from "node:assert/strict";
import test from "node:test";

import { validateMorphData, validateEffectData } from "../../../src/presentation/components/ms-skill-visual/src/validate.mjs";
import { buildCanonicalAdventureSkillContent } from "../scripts/pwa/read-adventure-skill-content.mjs";
import { buildSkillPresentationPlan, skillResourcesRenderNode } from "../systems/adventure-map/presentation/combat/skill-presentation.mjs";
import { validateSkillResources } from "../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs";

test("the published skill closure includes the transform smoke and exactly the selected skill pictures", async () => {
  const built = await buildCanonicalAdventureSkillContent();
  const groups = built.entries.filter((entry) => entry.kind === "group");
  assert.deepEqual(groups.map((entry) => `${entry.namespace}/${entry.key}`), [
    "group.effect.DamageGlyph/incoming.violet",
    "group.effect.DamageGlyph/outgoing.red",
    "group.effect.Frame/basic.Transform",
    "group.effect.Frame/basic.TransformOnLadder",
    "group.skill.Level/skill.5121003",
    "group.skill.Level/skill.5121004",
    "group.skill.Level/skill.5121005",
    "group.skill.MorphFrame/morph.1001",
    "group.skill.VisualFrame/skill.5121004",
    "group.skill.VisualFrame/skill.5121005",
  ]);
  const resources = new Map(built.entries.filter((entry) => entry.kind === "resource").map((entry) => [`${entry.namespace}/${entry.key}`, entry]));
  assert.equal(resources.size + groups.length + 1, built.entries.length);
  const rows = (entry) => entry.bytes.toString("utf8").trim().split("\n").map((line) => JSON.parse(line));
  const groupRows = (key) => rows(groups.find((entry) => entry.key === key && (!["skill.5121004", "skill.5121005"].includes(key) || entry.namespace === "group.skill.VisualFrame")));
  const level = groupRows("skill.5121003").find((row) => row.level === 1);
  const morph = groupRows("morph.1001");
  const plan = buildSkillPresentationPlan({
    morphFrames: morph,
    effectFrames: { 5121005: groupRows("skill.5121005"), 5121004: groupRows("skill.5121004") },
    transformFrames: { Transform: groupRows("basic.Transform"), TransformOnLadder: groupRows("basic.TransformOnLadder") },
    morphStats: { timeMs: level.properties.time * 1000, speed: level.properties.speed, jump: level.properties.jump },
    contentVersionFor: (key, namespace = "resource.Skill") => {
      const entry = resources.get(`${namespace}/${key}`);
      assert.ok(entry, `missing ${namespace}/${key}`);
      return `sha256:${"ab".repeat(32)}`;
    },
  });
  const used = new Set();
  for (const action of Object.values(plan.morph.actions)) {
    for (const frame of action.frames) used.add(`${frame.resource.namespace}/${frame.resource.key}`);
  }
  for (const effect of [...Object.values(plan.effects), ...Object.values(plan.transformEffects)]) {
    for (const frame of effect.clip.frames) used.add(`${frame.resource.namespace}/${frame.resource.key}`);
    validateEffectData({ clip: effect.clip });
  }
  for (const effect of Object.values(plan.transformEffects)) {
    assert.equal(effect.durationMs, 700);
    assert.equal(effect.clip.frames.length, 7);
  }
  const glyphRows = groupRows("incoming.violet");
  assert.equal(glyphRows.length, 21);
  const outgoing = groupRows("outgoing.red");
  const targetEffects = ["5121004", "5121005"].flatMap(id => groupRows(`skill.${id}`).filter(row => ["hit/0", "mob"].includes(row.path)));
  assert.equal(outgoing.length, 21); assert.equal(targetEffects.length, 32);
  assert.deepEqual([...used, ...[...glyphRows, ...outgoing].map(row => `resource.Effect/${row.resource}`),
    ...targetEffects.map(row => `resource.Skill/${row.resource}`)].sort(), [...resources.keys()].sort());
  const preparation = skillResourcesRenderNode(plan);
  const retained = validateSkillResources(preparation.data);
  assert.deepEqual([...retained.values()].map((frame) => `${frame.resource.namespace}/${frame.resource.key}`).sort(), [...used].sort());
  assert.equal(retained.size, preparation.data.resources.length, "shared/UOL frames are prepared once");
  assert.ok(retained.size > 64, "the real plan exercises the old per-component cache limit");
  assert.deepEqual(preparation.data.resources[0].resource, plan.morph.actions.stand.frames[0].resource);
  assert.equal([...resources.keys()].filter((key) => key.includes("/hit/") || key.includes("/mob/")).length, 32);
  assert.deepEqual(plan.morph.stats, { timeMs: 120000, speed: 40, jump: 20 });
  validateMorphData({
    presentation: { sceneEpoch: 0, bodyKey: "player:adventure:body:0:2:morph" },
    actions: plan.morph.actions,
  });
});
