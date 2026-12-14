/** Convert a reviewed content record to immutable visuals and a resource-free state graph. */
export function readReactorTemplate(record) {
  const {templateId, frames, states, placements} = record;
  const index = (i, list) => Number.isSafeInteger(i) && i >= 0 && i < list.length;
  if (record.formatVersion !== 1 || !/^\d+$/u.test(templateId) ||
      !Array.isArray(frames) || !frames.length || !Array.isArray(states) || !states.length ||
      !Array.isArray(placements)) throw new TypeError("Invalid reactor template");
  const sprites = frames.map(f => {
    if (!/^[\w.-]+$/u.test(f.key) || !/^[a-f0-9]{64}$/u.test(f.sha256) ||
        !Array.isArray(f.origin) || f.origin.length !== 2 || !f.origin.every(Number.isSafeInteger) ||
        ![f.width, f.height].every(v => Number.isSafeInteger(v) && v > 0))
      throw new TypeError("Invalid reactor frame");
    return Object.freeze({...f, origin: Object.freeze([...f.origin])});
  });
  const graph = states.map(s => {
    if (!index(s.frame, frames) || !Array.isArray(s.transitions)) throw new TypeError("Missing reactor state");
    const targets = new Set();
    const transitions = s.transitions.map(t => {
      if (!index(t.to, states) || targets.has(t.to) || !Array.isArray(t.frames) || !t.frames.length)
        throw new TypeError("Invalid reactor transition");
      targets.add(t.to);
      let duration = 0;
      const sequence = t.frames.map(frame => {
        const delay = frames[frame]?.delay;
        if (!index(frame, frames) || !Number.isSafeInteger(delay) || delay <= 0 ||
            !Number.isSafeInteger(duration + delay)) throw new TypeError("Invalid reactor timing");
        duration += delay;
        return Object.freeze({frame, endMs: duration});
      });
      return Object.freeze({to:t.to, duration, sequence:Object.freeze(sequence)});
    });
    return Object.freeze({frame:s.frame, transitions:Object.freeze(transitions)});
  });
  const keys = new Set();
  const instances = placements.map(p => {
    const key = 'reactor:' + p.mapId + ':' + p.index;
    if (!/^\d+$/u.test(p.mapId) || p.id !== templateId || keys.has(key) ||
        ![p.x,p.y,p.index].every(Number.isSafeInteger) || p.index < 0 || ![0,1].includes(p.f))
      throw new TypeError("Invalid reactor placement");
    keys.add(key);
    return Object.freeze({key, mapId:p.mapId, x:p.x, y:p.y, flip:p.f === 1});
  });
  return Object.freeze({templateId, graph:Object.freeze(graph), sprites:Object.freeze(sprites),
    instances:Object.freeze(instances)});
}
