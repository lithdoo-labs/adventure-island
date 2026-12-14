/** Synchronous handoff for trusted adapters. Prepare all fallible values first.
 * Publication rejection installs nothing here. After publication succeeds this
 * ticket is consumed, even if an adapter install fails: no fictitious rollback.
 */
export function prepareHandoff({ assertCurrent, publish, install }) {
  const steps = Object.freeze([...install]);
  let consumed = false;
  return Object.freeze({ commit() {
    if (consumed) throw new TypeError('Handoff already published');
    assertCurrent();
    publish();
    consumed = true;
    for (const step of steps) step();
  } });
}
