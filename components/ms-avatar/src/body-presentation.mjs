/** A body can be decoded asynchronously; its fade starts after its first paint. */
export const BODY_READY_CHANNEL = "adventure.body";
export const BODY_READY_EVENT = "body.ready";
export const EFFECT_READY_CHANNEL = "adventure.effect";
export const EFFECT_READY_EVENT = "effect.ready";
export const EFFECT_FAILED_EVENT = "effect.failed";

export function publishEffectState(host, binding, failed = false) {
  if (!binding || typeof host._context?.emitCustomEvent !== "function") return;
  const event = failed ? EFFECT_FAILED_EVENT : EFFECT_READY_EVENT;
  if (host._effectEvent === event && host._effectEventKey === binding.effectKey) return;
  host._context.emitCustomEvent(event, {
    effectKey: binding.effectKey, sceneEpoch: binding.sceneEpoch,
  }, { broadcast: false, channel: EFFECT_READY_CHANNEL });
  host._effectEvent = event;
  host._effectEventKey = binding.effectKey;
}

export function publishBodyReady(host, binding) {
  if (!binding || typeof host._context?.emitCustomEvent !== "function") return;
  if (host._readyBodyKey === binding.bodyKey && host._readySceneEpoch === binding.sceneEpoch) return;
  host._context.emitCustomEvent(BODY_READY_EVENT, {
    bodyKey: binding.bodyKey,
    sceneEpoch: binding.sceneEpoch,
  }, { broadcast: false, channel: BODY_READY_CHANNEL });
  host._readyBodyKey = binding.bodyKey;
  host._readySceneEpoch = binding.sceneEpoch;
}
