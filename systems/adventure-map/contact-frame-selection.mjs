/** Uses the existing business presentation selectors, before advancing a tick. */
import { mobActionFrame } from "./map-runtime-state.mjs";
import { presentationPhase } from "./skill-presentation.mjs";
import { freezeDeep, oneOf, requireMob } from "./mob-contract.mjs";

export function selectMobContactFrame(plan, mob) {
  const template = plan.templates.find(t => t.templateId === mob.templateId);
  const placement = plan.placements.find(p => p.placementId === mob.placementId);
  requireMob(template && placement, "missing contact template/placement");
  const facing = template.mirroring === "fixed" ? "left" : mob.motion.kind === "free" ? mob.motion.facing
    : mob.motion.kind === "ground" ? (mob.motion.direction === -1 ? "left" : "right") : placement.facing;
  const { frameIndex } = mobActionFrame(plan, mob);
  return freezeDeep({ eligible: template.contact.eligible, facing, action: mob.action, frameIndex,
    ...template.contact.actions[mob.action][frameIndex] });
}

export function selectPlayerContactFrame(state, { facing, ...context }) {
  oneOf(facing, ["left", "right"]);
  const phase = presentationPhase(state, context);
  const plan = context.plan?.contact;
  requireMob(plan, "missing player contact plan");
  const frame = phase.bodyKind === "morph" ? plan.morph[phase.action]?.[phase.frameIndex] : {
    sourceFrame: null, bodyRectStatus: "product-fixed",
    mainRect: phase.action === "prone" ? plan.ordinary.prone : plan.ordinary.standing, contactRects: [],
  };
  requireMob(frame, "missing player contact frame");
  return freezeDeep({ bodyKind: phase.bodyKind, action: phase.action, frameIndex: phase.frameIndex,
    facing: phase.facing ?? facing, ...frame });
}
