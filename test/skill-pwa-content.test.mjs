import assert from "node:assert/strict";
import test from "node:test";

import { validateMorphData } from "../components/ms-skill-visual/src/validate.mjs";
import { buildCanonicalAdventureSkillContent } from "../scripts/pwa/read-adventure-skill-content.mjs";
import { buildSkillPresentationPlan } from "../systems/adventure-map/skill-presentation.mjs";

test("the published skill closure is exactly the C, X, and V pictures", async () => {
  const built = await buildCanonicalAdventureSkillContent();
  const groups = built.entries.filter((entry) => entry.kind === "group");
  assert.deepEqual(groups.map((entry) => `${entry.namespace}/${entry.key}`), [
    "group.skill.Level/skill.5121003",
    "group.skill.MorphFrame/morph.1001",
    "group.skill.VisualFrame/skill.5121001",
    "group.skill.VisualFrame/skill.5121004",
  ]);
  const resources = new Map(built.entries.filter((entry) => entry.kind === "resource").map((entry) => [entry.key, entry]));
  assert.equal(resources.size + groups.length, built.entries.length);
  const rows = (entry) => entry.bytes.toString("utf8").trim().split("\n").map((line) => JSON.parse(line));
  const level = rows(groups[0]).find((row) => row.level === 1);
  const morph = rows(groups[1]);
  const plan = buildSkillPresentationPlan({
    morphFrames: morph,
    effectFrames: { 5121001: rows(groups[2]), 5121004: rows(groups[3]) },
    morphStats: { timeMs: level.properties.time * 1000, speed: level.properties.speed, jump: level.properties.jump },
    contentVersionFor: (key) => {
      const entry = resources.get(key);
      assert.ok(entry, `missing resource.Skill/${key}`);
      return `sha256:${"ab".repeat(32)}`;
    },
  });
  const used = new Set();
  for (const action of Object.values(plan.morph.actions)) {
    for (const frame of action.frames) used.add(frame.resource.key);
  }
  for (const effect of Object.values(plan.effects)) {
    for (const frame of effect.clip.frames) used.add(frame.resource.key);
  }
  assert.deepEqual([...used].sort(), [...resources.keys()].sort());
  assert.equal([...resources.keys()].some((key) => key.includes("/hit/") || key.includes("/mob")), false);
  assert.deepEqual(plan.morph.stats, { timeMs: 120000, speed: 40, jump: 20 });
  validateMorphData({
    presentation: { sceneEpoch: 0, bodyKey: "player:adventure:body:0:2:morph" },
    actions: plan.morph.actions,
  });
});
