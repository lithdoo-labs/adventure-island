/** Own asynchronous preparation generations, independently of committed state.
 * Cancellation does not advance the generation. Product code decides which
 * continuation checks cancellation, source identity or publication eligibility.
 */
export class PreparationLifetime {
  #generation = 0; #active = null; #closed = false;
  get generation() { return this.#generation; }
  begin(parentSignal) {
    if (this.#closed) throw new TypeError('Preparation lifetime closed');
    this.cancel();
    const generation = ++this.#generation, controller = new AbortController();
    this.#active = controller;
    const onAbort = () => controller.abort();
    parentSignal.addEventListener('abort', onAbort, { once: true });
    // Preserve the original listener contract: an already aborted parent is
    // checked by the host continuation, not replayed as a new abort event.
    return Object.freeze({ generation, signal: controller.signal,
      finish: () => {
        parentSignal.removeEventListener('abort', onAbort);
        if (this.#active === controller) this.#active = null;
      },
    });
  }
  cancel() {
    if (this.#active !== null) { this.#active.abort(); this.#active = null; }
  }
  close() { if (this.#closed) return; this.#closed = true; this.cancel(); }
}
