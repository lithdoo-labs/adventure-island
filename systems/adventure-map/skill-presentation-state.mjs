export const SKILL_BUTTONS = Object.freeze({ west: "5121003", east: "5121004", north: "5121001" });

export function skillPressFromEvent(event) {
  if (!event || event.action !== "down" || event.repeat !== false) return null;
  return SKILL_BUTTONS[event.button] ?? null;
}

function clipDuration(clip) {
  return clip.frames.reduce((sum, frame) => sum + frame.durationMs, 0);
}

export function frameTimingForVisualClip(clip, elapsedMs) {
  if (!clip?.frames?.length) return Object.freeze({ frameIndex: 0, elapsedMs: 0, finished: true });
  const total = clipDuration(clip);
  let time = Math.max(0, Math.floor(elapsedMs));
  let finished = false;
  if (clip.playback.mode === "loop") time = total === 0 ? 0 : time % total;
  else if (time >= total) { time = Math.max(0, total - 1); finished = true; }
  let cursor = 0;
  for (let index = 0; index < clip.frames.length; index += 1) {
    const end = cursor + clip.frames[index].durationMs;
    if (time < end || index === clip.frames.length - 1) {
      return Object.freeze({ frameIndex: index, elapsedMs: time - cursor, finished });
    }
    cursor = end;
  }
  return Object.freeze({ frameIndex: clip.frames.length - 1, elapsedMs: 0, finished });
}

export function initialSkillPresentationState(enabled = true) {
  return Object.freeze({ enabled: enabled === true, form: "avatar", sequence: null, generation: 0 });
}

export function acceptSkillPress(state, skillId, plan) {
  if (!state.enabled || state.sequence !== null || !plan) return state;
  if (skillId === "5121003") {
    return Object.freeze({
      ...state,
      form: state.form === "1001" ? "avatar" : "1001",
      generation: state.generation + 1,
    });
  }
  const skill = plan.skills?.[skillId];
  if (!skill || (skill.requiresForm && state.form !== skill.requiresForm)) return state;
  const bodyClip = state.form === "1001" ? plan.form.body.actions[skill.bodyAction] : null;
  if (state.form === "1001" && !bodyClip) return state;
  const effectClip = skill.effect?.clip;
  if (!effectClip) return state;
  return Object.freeze({
    ...state,
    sequence: Object.freeze({
      skillId,
      elapsedMs: 0,
      bodyAction: skill.bodyAction,
      bodyDurationMs: bodyClip ? clipDuration(bodyClip) : null,
      effectDurationMs: clipDuration(effectClip),
      paintRelation: skill.effect.paintRelation,
    }),
    generation: state.generation + 1,
  });
}

export function advanceSkillPresentation(state, deltaMs, normalBodyDurationMs = null) {
  if (state.sequence === null) return state;
  if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new TypeError("deltaMs must be non-negative and finite");
  const sequence = state.sequence;
  const bodyDuration = sequence.bodyDurationMs ?? normalBodyDurationMs;
  if (!Number.isFinite(bodyDuration) || bodyDuration <= 0) return state;
  const elapsedMs = sequence.elapsedMs + deltaMs;
  if (elapsedMs >= Math.max(bodyDuration, sequence.effectDurationMs)) {
    return Object.freeze({ ...state, sequence: null, generation: state.generation + 1 });
  }
  return Object.freeze({ ...state, sequence: Object.freeze({ ...sequence, elapsedMs }) });
}

export function morphLocomotionAction(fieldState) {
  const locomotion = fieldState?.player?.locomotion ?? "stand";
  if (locomotion === "climb") return fieldState?.movement?.ropeContact?.l === 1 ? "ladder" : "rope";
  if (locomotion === "swim") return "fly";
  return ["stand", "walk", "jump", "prone", "sit"].includes(locomotion) ? locomotion : "stand";
}

export function advanceMorphBodyElapsed(elapsedMs, deltaMs, { actionChanged = false, climbing = false, moved = true } = {}) {
  if (actionChanged) return 0;
  if (climbing && !moved) return elapsedMs;
  return elapsedMs + deltaMs;
}
