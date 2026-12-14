import {COVER_MS, transitionNow} from './scene-presentation-contract.mjs';
import {VIEWPORT_FRAME_KEY} from './viewport-frame.mjs';

// One transition per map Frame. Both clocks stop at blackAt. The normal scene
// handshake releases the simulation and starts the reveal in the same turn.
export function createMapTransition(gate, update, resetClock) {
  let data = {phase: 'hold', blackAt: transitionNow()};
  let pending = null, closed = false;

  function send(next) {
    update({nodes: [{key: VIEWPORT_FRAME_KEY, data: {set: {transition: next}}}]});
    data = next;
  }

  function sync() {
    if (!closed && !pending && data && gate.ready) {
      send(null);
      resetClock();
    }
  }

  return {
    get data() { return data; },
    // Keep stepping the departing scene but reject another portal or cast.
    get running() {
      return !closed && gate.ready && (!data || data.phase === 'cover' && transitionNow() < data.blackAt);
    },
    get playable() { return !closed && gate.ready && !data; },
    begin() {
      if (!this.playable) throw new Error('Map is not playable');
      const blackAt = transitionNow() + COVER_MS;
      send({phase: 'cover', blackAt});
      let timer, resolve;
      const delay = new Promise(done => { resolve = done; });
      const operation = {delay, finish() {
        if (pending !== operation) return;
        clearTimeout(timer);
        pending = null;
        resolve(false);
        sync();
      }};
      pending = operation;
      function pause() {
        const remaining = blackAt - transitionNow();
        if (remaining > 0) { timer = setTimeout(pause, Math.ceil(remaining)); return; }
        data = {phase: 'hold', blackAt};
        resetClock();
        resolve(true);
      }
      pause();
      return operation;
    },
    sync,
    close() {
      closed = true;
      pending?.finish();
    },
  };
}
