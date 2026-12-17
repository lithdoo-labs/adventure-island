/**
 * One microtask per synchronous attribute burst. A newer request invalidates
 * an in-flight commit; elapsed-only updates never enter this path.
 */
export function createPaintCoordinator() {
  let scheduled = false;
  let revision = 0;
  let requests = 0;
  let pending = null;
  function flush() {
    scheduled = false;
    const execute = pending;
    pending = null;
    if (execute !== null) execute(revision);
  }
  return {
    get revision() {
      return revision;
    },
    get requests() {
      return requests;
    },
    invalidate() {
      revision += 1;
      pending = null;
    },
    request(run) {
      requests += 1;
      revision += 1;
      pending = run;
      if (scheduled) return revision;
      scheduled = true;
      queueMicrotask(flush);
      return revision;
    },
    matches(epoch) {
      return epoch === revision;
    },
  };
}
