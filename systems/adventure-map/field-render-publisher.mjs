/** Last-successful full Field projection and publication de-duplication state. */
import { applyProjectionPatches, qualifyProjectionState } from "./render-node-patches.mjs";

function publicationSnapshot(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("published values must be an object");
  }
  return Object.freeze({ ...value });
}

function applyProjectionUpdate(state, update) {
  if (update === null || typeof update !== "object" || Array.isArray(update)) {
    throw new TypeError("RenderDomainUpdate must be a plain object");
  }
  for (const key of Object.keys(update)) {
    if (key !== "zIndex" && key !== "nodes") throw new TypeError("RenderDomainUpdate has invalid members");
  }
  const hasZIndex = Object.prototype.hasOwnProperty.call(update, "zIndex");
  const nodes = Object.prototype.hasOwnProperty.call(update, "nodes") ? update.nodes : undefined;
  if (!hasZIndex && (!Array.isArray(nodes) || nodes.length === 0)) {
    throw new TypeError("RenderDomainUpdate is empty");
  }
  if (hasZIndex && !Number.isSafeInteger(update.zIndex)) {
    throw new TypeError("zIndex must be a signed safe integer");
  }
  return Object.freeze({
    zIndex: hasZIndex ? update.zIndex : state.zIndex,
    roots: nodes === undefined ? state.roots : applyProjectionPatches(state.roots, nodes),
  });
}

function findNode(roots, key) {
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node.key === key) return node;
    for (let index = node.children.length - 1; index >= 0; index -= 1) {
      stack.push(node.children[index]);
    }
  }
  return null;
}

/**
 * Domain acceptance is the commit point. Candidate projection and de-dupe
 * values are prepared first and installed only after update/replace returns.
 */
export function createFieldRenderPublisher({ domain, initialState, initialPublished }) {
  if (!domain || typeof domain.update !== "function" || typeof domain.replace !== "function") {
    throw new TypeError("field render publisher requires a RenderDomain");
  }
  let state = qualifyProjectionState(initialState);
  let published = publicationSnapshot(initialPublished);

  return Object.freeze({
    state() {
      return state;
    },
    published() {
      return published;
    },
    node(key) {
      return findNode(state.roots, key);
    },
    children(key) {
      const node = findNode(state.roots, key);
      if (node === null) throw new TypeError(`Render node is missing: ${key}`);
      return node.children;
    },
    update(update, nextPublished = published) {
      const candidate = applyProjectionUpdate(state, update);
      const candidatePublished = publicationSnapshot(nextPublished);
      domain.update(update);
      state = candidate;
      published = candidatePublished;
    },
    replace(nextState, nextPublished = published) {
      const candidate = qualifyProjectionState(nextState);
      const candidatePublished = publicationSnapshot(nextPublished);
      domain.replace(candidate);
      state = candidate;
      published = candidatePublished;
    },
  });
}
