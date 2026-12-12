/** Run adapter-selected synchronous phases on a fresh, private per-tick frame.
 * The configured callbacks are retained; no clock or per-tick frame is stored.
 */
export function createPhaseDriver({ begin, phases, finish }) {
  const ordered = Object.freeze([...phases]);
  return (runtime, prior, input) => {
    const frame = begin(runtime, prior, input);
    for (const phase of ordered) phase(frame);
    return finish(frame);
  };
}
