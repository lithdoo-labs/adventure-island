// Snapshot handles, not callbacks: an earlier tick may cancel a later one.
// Requests made while delivering the current batch belong to the next frame.
export function createFieldFrames(clock = globalThis) {
  const pending = new Map();
  let frame = null, serial = 0;
  function flush(time) {
    frame = null;
    for (const id of [...pending.keys()]) {
      const tick = pending.get(id);
      if (!tick) continue;
      pending.delete(id);
      try { tick(time); }
      catch (error) { queueMicrotask(() => { throw error; }); }
    }
  }
  return {
    request(tick) {
      pending.set(++serial, tick);
      if (frame === null) frame = clock.requestAnimationFrame(flush);
      return serial;
    },
    cancel(id) {
      pending.delete(id);
      if (!pending.size && frame !== null) {
        clock.cancelAnimationFrame(frame);
        frame = null;
      }
    },
  };
}
