/** Pure source/contact contracts. No collision, outcome RNG or renderer state. */
import { freezeDeep, list, number, oneOf, record, requireMob } from "../mob/mob-contract.mjs";

export const CONTACT_POLICY = "player-body-contact-v1";
export const MAX_CONTACT_RECTS = 32;

export function validateContactRect(value) {
  record(value, ["left", "top", "right", "bottom"]);
  for (const n of Object.values(value)) number(n, -1_000_000, 1_000_000, true);
  requireMob(value.left < value.right && value.top < value.bottom, "empty or reversed authored contact rect");
  return value;
}

export function contactRectFromPoints(lt, rb) {
  requireMob(Array.isArray(lt) && lt.length === 2 && Array.isArray(rb) && rb.length === 2, "incomplete contact points");
  return validateContactRect({ left: lt[0], top: lt[1], right: rb[0], bottom: rb[1] });
}

export function deriveContactFrame(row, { mob = false } = {}) {
  requireMob(typeof row.frame === "string" && /^(0|[1-9]\d*)$/u.test(row.frame), "invalid contact source frame");
  number(Number(row.frame), 0, 1_000_000, true);
  const props = row.properties ?? {};
  const missing = props.lt == null && props.rb == null;
  const mainRect = missing ? null : contactRectFromPoints(props.lt, props.rb);
  const bodyRectStatus = mainRect ? "source" : "source-absent";
  if (mob) requireMob(row.bodyRectStatus === bodyRectStatus, "bodyRectStatus disagrees with source rectangle");
  // A present null rect is the old lossy importer output, never absence.
  const raw = Object.hasOwn(props, "rect") ? props.rect : {};
  requireMob(raw && typeof raw === "object" && !Array.isArray(raw), "unconverted contact rect list");
  const contactRects = Object.entries(raw).map(([index, value]) => {
    requireMob(/^(0|[1-9]\d*)$/u.test(index), "invalid rect source index");
    record(value, ["lt", "rb"]);
    return { index: Number(index), ...contactRectFromPoints(value.lt, value.rb) };
  }).sort((a, b) => a.index - b.index);
  const result = { sourceFrame: row.frame, bodyRectStatus, mainRect, contactRects };
  validateContactFrame(result);
  return result;
}

export function validateContactFrame(frame) {
  record(frame, ["sourceFrame", "bodyRectStatus", "mainRect", "contactRects"]);
  requireMob(typeof frame.sourceFrame === "string" && /^(0|[1-9]\d*)$/u.test(frame.sourceFrame), "invalid source frame");
  number(Number(frame.sourceFrame), 0, 1_000_000, true);
  oneOf(frame.bodyRectStatus, ["source", "source-absent"]);
  requireMob((frame.mainRect === null) === (frame.bodyRectStatus === "source-absent"), "contact status mismatch");
  if (frame.mainRect !== null) validateContactRect(frame.mainRect);
  let prior = -1;
  for (const rect of list(frame.contactRects, MAX_CONTACT_RECTS)) {
    record(rect, ["index", "left", "top", "right", "bottom"]);
    number(rect.index, 0, 1_000_000, true); requireMob(rect.index > prior, "unordered or repeated contact rect index"); prior = rect.index;
    const { index, ...bounds } = rect; validateContactRect(bounds);
  }
}

export function deriveMobContact(source, frames, actions) {
  const flags = { bodyAttack: source.info.bodyAttack ?? null, notAttack: source.info.notAttack ?? null };
  for (const flag of Object.values(flags)) oneOf(flag, [null, 0, 1]);
  return { ...flags, eligible: flags.bodyAttack === 1 && flags.notAttack !== 1,
    actions: Object.fromEntries(Object.keys(actions).map(name => [name,
      frames.filter(f => f.action === name).sort((a, b) => Number(a.frame) - Number(b.frame)).map(f => deriveContactFrame(f, { mob: true }))])) };
}

export function validateMobContact(contact, actions) {
  record(contact, ["bodyAttack", "notAttack", "eligible", "actions"]);
  for (const flag of [contact.bodyAttack, contact.notAttack]) oneOf(flag, [null, 0, 1]);
  requireMob(contact.eligible === (contact.bodyAttack === 1 && contact.notAttack !== 1), "contact eligibility mismatch");
  record(contact.actions, Object.keys(actions));
  for (const [name, action] of Object.entries(actions)) {
    const frames = list(contact.actions[name], action.frames.length);
    requireMob(frames.length === action.frames.length, "contact/playback frame count mismatch");
    let prior = -1;
    for (const [index, frame] of frames.entries()) {
      validateContactFrame(frame);
      requireMob(Number(frame.sourceFrame) > prior, "unordered contact source frames"); prior = Number(frame.sourceFrame);
      requireMob(action.frames[index].resource.key.endsWith(`/${name}/${frame.sourceFrame}`), "contact source/playback mapping mismatch");
    }
  }
}

export function buildPlayerContactPlan(morphRows, actions) {
  const morph = Object.fromEntries(Object.keys(actions).map(name => {
    const frames = morphRows.filter(row => row.action === name).sort((a, b) => Number(a.frame) - Number(b.frame)).map(row => deriveContactFrame(row));
    requireMob(frames.length === actions[name].frames.length && frames.length > 0, "player contact/playback count mismatch");
    let prior = -1;
    for (const frame of frames) {
      requireMob(Number(frame.sourceFrame) > prior, "repeated player source frame"); prior = Number(frame.sourceFrame);
    }
    return [name, frames];
  }));
  return freezeDeep({ policy: CONTACT_POLICY, ordinary: {
    source: "OpenMS-reference-product-adoption", standing: { left: -22, top: -65, right: 22, bottom: 0 },
    prone: { left: -46, top: -31, right: 0, bottom: 0 },
  }, morph });
}
