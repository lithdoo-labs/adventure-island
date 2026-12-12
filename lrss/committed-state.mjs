/** A single committed record; schema and nested immutable values belong to the adapter.
 * Preparation allocates before publication. The enclosing transaction owns stale
 * checks and calls install only at its existing successful commit boundary.
 */
export class CommittedState {
  #value;
  constructor(value) { this.#value = this.prepare(value); }
  get value() { return this.#value; }
  prepare(value) { return Object.freeze({ ...value }); }
  install(prepared) { this.#value = prepared; }
}
