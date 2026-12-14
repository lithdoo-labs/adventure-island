/** One active logical map and an inactive cache; presentation is an opaque companion.
 * Policy ports own schemas, admission, cache bounds and optional sidecars. Publication
 * and installation remain synchronous and non-reentrant, as in the original host.
 */
export class MapLifecycle {
  #policy; #presentation; #cache; #current = null;
  #closed = false; #revision = 0; #lastCleanup = 0;
  #candidates = new WeakMap();
  constructor({ cache, policy, presentation = {} }) {
    this.#cache = cache; this.#policy = policy; this.#presentation = presentation;
  }
  get current() { return this.#current; }
  get presentation() { return this.#current?.presentation ?? null; }
  get cache() { return this.#cache; }
  get closed() { return this.#closed; }
  get revision() { return this.#revision; }
  invalidate() { this.#revision++; }
  prepare(definition, context) {
    if (this.#closed) throw new Error('map session is closed');
    const policy = this.#policy, source = this.#current;
    const hit = policy.lookup(this.#cache, definition, context);
    const restored = hit.kind === 'hit' ? policy.restore(definition, hit.entry, context) : null;
    const sameMap = Boolean(source && policy.sameMap(source.runtime, definition));
    const runtime = sameMap ? source.runtime : restored?.kind === 'restored'
      ? restored.runtime : policy.create(definition, context);
    const nextCache = source ? policy.transition(this.#cache, source, definition, context) : this.#cache;
    return { runtime, map: policy.map(runtime), nextCache, hit, sameMap,
      cacheResult: sameMap ? 'same-map' : restored?.kind === 'restored' ? 'restored'
        : hit.kind === 'miss' ? hit.reason : 'invalid-snapshot' };
  }
  /** Register only after all logical and presentation preparation has succeeded. */
  stage(token, selection, presentation = null) {
    this.#candidates.set(token, { revision: this.#revision, cache: selection.nextCache,
      current: { runtime: selection.runtime, map: selection.map, presentation } });
    return token;
  }
  publish(token, publish) {
    const candidate = this.#candidates.get(token);
    const discard = () => {
      if (candidate) { this.#presentation.retire?.(candidate.current.presentation); this.#candidates.delete(token); }
    };
    if (this.#closed || candidate?.revision !== this.#revision) {
      discard(); throw new Error('stale map candidate');
    }
    try { publish(); } catch (error) { discard(); throw error; }
    // No allocation, validation or await after publication.
    this.#presentation.retire?.(this.presentation);
    this.#current = candidate.current; this.#cache = candidate.cache;
    this.#presentation.installed?.(); this.invalidate(); this.#candidates.delete(token);
  }
  cleanup(now) {
    if (!this.#closed && now - this.#lastCleanup >= this.#policy.cleanupIntervalMs) {
      this.#cache = this.#policy.prune(this.#cache, now);
      this.#lastCleanup = now; this.invalidate();
    }
  }
  close(now) {
    this.#presentation.retire?.(this.presentation); this.#presentation.installed?.();
    this.#current = null; this.#cache = this.#policy.clear(this.#cache, now);
    this.#closed = true; this.invalidate();
  }
}
