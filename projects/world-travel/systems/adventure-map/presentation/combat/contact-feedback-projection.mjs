/** DR-05 pure attrs projection. The DR-08 owner will publish these patches. */
import { contactFeedback, CONTACT_ALERT_MS } from '../../combat/contact/contact-state.mjs';
import { presentationTimingAttrs } from '../../../../../../src/presentation/components/ms-avatar/src/presentation-attrs.mjs';

export function projectContactFeedbackAttrs(state, { bodyKind, locomotion, skillActive, bodyAttrs, actionClips }) {
  const feedback = contactFeedback(state, { bodyKind, idle: locomotion === 'stand', skillActive });
  const attrs = { ...bodyAttrs };
  if (bodyKind === 'avatar') {
    attrs.expression = feedback.expression;
    if (feedback.idleAction) {
      const clip = actionClips?.alert;
      if (!clip) throw new TypeError('alert feedback requires a prepared alert clip');
      attrs.action = 'alert';
      Object.assign(attrs, presentationTimingAttrs(clip, CONTACT_ALERT_MS - state.alertRemainingMs));
    }
  }
  return Object.freeze({ hostAttrs: Object.freeze({ 'body-tint': feedback.bodyTint }), bodyAttrs: Object.freeze(attrs) });
}
