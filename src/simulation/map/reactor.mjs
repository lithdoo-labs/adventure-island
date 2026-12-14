/** A transition has an absolute start. Painting and sampling never advance the clock. */
function checkTime(ms) {
  if (!Number.isSafeInteger(ms) || ms < 0) throw new RangeError('Invalid reactor clock');
}

export function createReactor(key, graph, state) {
  if (typeof key !== 'string' || !key || !Number.isSafeInteger(state) || !graph[state])
    throw new TypeError('Unknown reactor state');
  return Object.freeze({key, graph, target:state, from:state, startMs:0, transition:null});
}

export function setReactorState(instance, target, startMs) {
  checkTime(startMs);
  if (startMs < instance.startMs) throw new RangeError('Stale reactor update');
  if (target === instance.target) return instance;
  const from = instance.target;
  const transition = instance.graph[from].transitions.find(t => t.to === target);
  if (!transition) throw new TypeError('Unknown reactor transition');
  return Object.freeze({...instance, from, target, startMs, transition});
}

export function sampleReactor(instance, nowMs) {
  checkTime(nowMs);
  const {graph, startMs, from, target, transition} = instance;
  const elapsed = nowMs - startMs;
  if (elapsed < 0) throw new RangeError('Sample predates reactor transition');
  if (transition && elapsed < transition.duration) {
    const {frame} = transition.sequence.find(v => elapsed < v.endMs);
    return Object.freeze({state:from, target, frame, moving:true});
  }
  return Object.freeze({state:target, target, frame:graph[target].frame, moving:false});
}
