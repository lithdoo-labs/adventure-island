import assert from "node:assert/strict";
import test from "node:test";

import { buildCanonicalAdventureSkillPresentationContent } from "../../../scripts/pwa/read-adventure-skill-fsdb.mjs";
import { buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import { projectSkillVisualRoot } from "../skill-render-projection.mjs";
import { acceptSkillPress, initialSkillPresentationState } from "../skill-presentation-state.mjs";

const { plan: skillPlan } = await buildCanonicalAdventureSkillPresentationContent();
const { plan: fieldPlan } = await buildCanonicalAdventureFieldPlanContent();
const fieldState = { ...fieldPlan.fieldState, player: { ...fieldPlan.fieldState.player, worldX: 10, worldY: 20, facing: "right" } };
const player = fieldPlan.root.children.find((node) => node.key === "player:adventure");
const avatarTemplate = player.children[0];
const root = { ...fieldPlan.root, children: fieldPlan.root.children.map((node) => node.key === "player:adventure" ? { ...node, attrs: { ...node.attrs, "stack-rank": "10" } } : node) };

test("Avatar/Morph switches allocate a fresh body key and keep the world item stable", () => {
  const initial = projectSkillVisualRoot({ root, state: initialSkillPresentationState(), plan: skillPlan, fieldState, avatarTemplate });
  let state = acceptSkillPress(initialSkillPresentationState(), "5121003", skillPlan);
  const morph = projectSkillVisualRoot({ root: initial.root, state, plan: skillPlan, fieldState, avatarTemplate });
  assert.equal(morph.root.children.find((node) => node.key === "player:adventure").children[0].tag, "ms-morph");
  assert.notEqual(morph.bodyKey, initial.bodyKey);
  assert.ok(morph.body.data.actions.ladder);
  assert.ok(morph.body.data.actions.rope);
  assert.ok(morph.body.data.actions.jump);
});

test("skill effect is a direct scene child in its reserved paint slot", () => {
  let state = acceptSkillPress(initialSkillPresentationState(), "5121003", skillPlan);
  state = acceptSkillPress(state, "5121001", skillPlan);
  const projected = projectSkillVisualRoot({ root, state, plan: skillPlan, fieldState, avatarTemplate });
  const effect = projected.root.children.find((node) => node.key === projected.effectKey);
  assert.equal(effect.tag, "ms-effect");
  assert.equal(effect.attrs["stack-rank"], "9");
  assert.equal(effect.attrs["world-x"], "10");
  assert.equal(projected.body.attrs.action, "dragonstrike");
});
