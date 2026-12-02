import { projectAvatarLocomotionAttrs, PLAYER_WORLD_ITEM_KEY } from "./avatar-locomotion.mjs";
import { frameTimingForVisualClip, morphLocomotionAction } from "./skill-presentation-state.mjs";
import { skillEffectStackRank } from "./movement-render-projection.mjs";

export function skillBodyKey(kind, generation) {
  return `player:adventure:${kind}:${generation}`;
}

export function skillEffectKey(generation) {
  return `effect:adventure:skill:${generation}`;
}

export function projectSkillVisualRoot({ root, state, plan, fieldState, avatarTemplate, bodyElapsedMs = 0, avatarTiming = null }) {
  if (!root || !Array.isArray(root.children)) throw new TypeError("render root is required");
  const player = root.children.find((node) => node.key === PLAYER_WORLD_ITEM_KEY);
  if (!player) throw new TypeError("player world item is missing");
  const facing = fieldState?.player?.facing ?? "right";
  const sequence = state.sequence;
  const morph = state.form === "1001";
  const bodyKind = morph ? "morph" : "avatar";
  const bodyKey = skillBodyKey(bodyKind, state.generation);
  let body;
  if (morph) {
    const action = sequence?.bodyAction ?? morphLocomotionAction(fieldState);
    const clip = plan.form.body.actions[action];
    const timing = frameTimingForVisualClip(clip, sequence?.elapsedMs ?? bodyElapsedMs);
    body = Object.freeze({
      tag: "ms-morph",
      key: bodyKey,
      attrs: Object.freeze({
        action,
        facing,
        "frame-index": String(timing.frameIndex),
        "elapsed-ms": String(timing.elapsedMs),
        visible: "true",
      }),
      data: plan.form.body,
      children: Object.freeze([]),
    });
  } else {
    if (!avatarTemplate) throw new TypeError("avatar template is required");
    const attrs = sequence
      ? { action: sequence.bodyAction, facing, "frame-index": avatarTiming?.["frame-index"] ?? "0", "elapsed-ms": avatarTiming?.["elapsed-ms"] ?? String(Math.floor(sequence.elapsedMs)) }
      : projectAvatarLocomotionAttrs(fieldState);
    body = Object.freeze({
      ...avatarTemplate,
      key: bodyKey,
      attrs: Object.freeze({ ...avatarTemplate.attrs, ...attrs }),
      children: avatarTemplate.children,
    });
  }
  const nextPlayer = Object.freeze({
    ...player,
    attrs: Object.freeze({
      ...player.attrs,
      "world-x": String(fieldState.player.worldX),
      "world-y": String(fieldState.player.worldY),
    }),
    children: Object.freeze([body]),
  });
  const children = root.children
    .filter((node) => !node.key.startsWith("effect:adventure:skill:"))
    .map((node) => (node.key === PLAYER_WORLD_ITEM_KEY ? nextPlayer : node));
  let effectKey = null;
  if (sequence) {
    const skill = plan.skills[sequence.skillId];
    const timing = frameTimingForVisualClip(skill.effect.clip, sequence.elapsedMs);
    effectKey = skillEffectKey(state.generation);
    children.push(Object.freeze({
      tag: "ms-effect",
      key: effectKey,
      attrs: Object.freeze({
        "world-x": String(fieldState.player.worldX),
        "world-y": String(fieldState.player.worldY),
        "stack-rank": skillEffectStackRank(player.attrs["stack-rank"], sequence.paintRelation),
        visible: "true",
        facing,
        "frame-index": String(timing.frameIndex),
        "elapsed-ms": String(timing.elapsedMs),
      }),
      data: Object.freeze({ clip: skill.effect.clip }),
      children: Object.freeze([]),
    }));
  }
  return Object.freeze({
    root: Object.freeze({ ...root, children: Object.freeze(children) }),
    bodyKey,
    body,
    effectKey,
  });
}
