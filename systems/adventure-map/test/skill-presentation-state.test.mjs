import assert from "node:assert/strict";
import test from "node:test";

import { buildCanonicalAdventureSkillPresentationContent } from "../../../scripts/pwa/read-adventure-skill-fsdb.mjs";
import {
  acceptSkillPress,
  advanceMorphBodyElapsed,
  advanceSkillPresentation,
  frameTimingForVisualClip,
  initialSkillPresentationState,
  morphLocomotionAction,
  skillPressFromEvent,
} from "../skill-presentation-state.mjs";

const { plan } = await buildCanonicalAdventureSkillPresentationContent();

test("C/X/V accept only the first down edge and serialize sequences", () => {
  assert.equal(skillPressFromEvent({ action: "down", button: "west", repeat: false }), "5121003");
  assert.equal(skillPressFromEvent({ action: "up", button: "west", repeat: false }), null);
  assert.equal(skillPressFromEvent({ action: "down", button: "west", repeat: true }), null);
  let state = initialSkillPresentationState();
  assert.equal(acceptSkillPress(state, "5121004", plan), state, "X requires morph");
  state = acceptSkillPress(state, "5121003", plan);
  assert.equal(state.form, "1001");
  state = acceptSkillPress(state, "5121004", plan);
  assert.equal(state.sequence.skillId, "5121004");
  assert.equal(acceptSkillPress(state, "5121001", plan), state, "active sequence is serialized");
});

test("sequence remains active until both body and effect complete", () => {
  let state = acceptSkillPress(initialSkillPresentationState(), "5121003", plan);
  state = acceptSkillPress(state, "5121001", plan);
  assert.equal(state.sequence.bodyDurationMs, 1440);
  assert.equal(state.sequence.effectDurationMs, 1920);
  state = advanceSkillPresentation(state, 1440);
  assert.ok(state.sequence, "effect still runs after the body ends");
  state = advanceSkillPresentation(state, 480);
  assert.equal(state.sequence, null);
});

test("visual timing and morph locomotion cover jump, ladder, rope and swim", () => {
  const clip = plan.form.body.actions.walk;
  assert.equal(frameTimingForVisualClip(clip, 900).frameIndex, 0);
  assert.equal(morphLocomotionAction({ player: { locomotion: "jump" } }), "jump");
  assert.equal(morphLocomotionAction({ player: { locomotion: "climb" }, movement: { ropeContact: { l: 1 } } }), "ladder");
  assert.equal(morphLocomotionAction({ player: { locomotion: "climb" }, movement: { ropeContact: { l: 0 } } }), "rope");
  assert.equal(morphLocomotionAction({ player: { locomotion: "swim" } }), "fly");
  assert.equal(advanceMorphBodyElapsed(240, 20, { climbing: true, moved: false }), 240, "idle climb freezes phase");
  assert.equal(advanceMorphBodyElapsed(240, 20, { climbing: true, moved: true }), 260);
  assert.equal(advanceMorphBodyElapsed(240, 20, { actionChanged: true }), 0);
});
