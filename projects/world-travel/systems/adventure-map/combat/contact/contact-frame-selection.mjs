import {activeForm} from '../../avatar/form-skills.mjs';
import { mobPlacement } from "../mob/mob-placement.mjs";
/** Uses the existing business presentation selectors, before advancing a tick. */
import { mobActionFrame, mobFacing } from "../../map/map-runtime-state.mjs";
import { presentationPhase } from "../../presentation/combat/skill-presentation.mjs";
import { freezeDeep, oneOf, requireMob } from "../mob/mob-contract.mjs";

export function selectMobContactFrame(plan, mob) {
  const template = plan.templates.find(t => t.templateId === mob.templateId);
  const placement = mobPlacement(plan,mob);
  requireMob(template && placement, "missing contact template/placement");
  const facing = mobFacing(plan, mob);
  if (mob.combat.life !== "alive") return freezeDeep({ eligible: false, facing, action: mob.action,
    frameIndex: null, sourceFrame: null, bodyRectStatus: "source-absent", mainRect: null, contactRects: [] });
  const { frameIndex } = mobActionFrame(plan, mob);
  return freezeDeep({ eligible: template.contact.eligible, facing, action: mob.action, frameIndex,
    ...template.contact.actions[mob.action][frameIndex] });
}

export function selectPlayerContactFrame(state, { facing, ...context }) {
  oneOf(facing, ["left", "right"]);
  const phase = presentationPhase(state, context);
  const plan = activeForm(context.plan,state.activeBody)?.contact ?? context.plan?.contact;
  requireMob(plan, "missing player contact plan");
  const frame = phase.bodyKind === "morph" ? plan.morph[phase.action]?.[phase.frameIndex] : {
    sourceFrame: null, bodyRectStatus: "product-fixed",
    mainRect: phase.action === "prone" ? plan.ordinary.prone : plan.ordinary.standing, contactRects: [],
  };
  requireMob(frame, "missing player contact frame");
  return freezeDeep({ bodyKind: phase.bodyKind, action: phase.action, frameIndex: phase.frameIndex,
    facing: phase.facing ?? facing, ...frame });
}
