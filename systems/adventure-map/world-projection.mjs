/** Unified M8 world Paint Unit ordering and structural projection helpers. */

function sortKey(node) {
  if (Number.isFinite(node?.data?.provenance?.sortKey)) return node.data.provenance.sortKey;
  if (Number.isFinite(node?.data?.depthInterval?.min)) return node.data.depthInterval.min;
  return Number.POSITIVE_INFINITY;
}

function tie(node) {
  const value = node?.data?.provenance?.tieKey;
  return typeof value === "string" ? value : node.key;
}

export function unifiedWorldChildren(baseChildren, dynamicNodes = []) {
  const retained = baseChildren.filter((node) => node?.data?.m8Runtime !== true);
  const combined = [...retained, ...dynamicNodes];
  combined.sort((left, right) => {
    const delta = sortKey(left) - sortKey(right);
    if (delta !== 0) return delta;
    return tie(left).localeCompare(tie(right), "en");
  });
  return Object.freeze(combined.map((node, index) => Object.freeze({
    ...node,
    attrs: Object.freeze({ ...node.attrs, "stack-rank": String(index + 1) }),
    children: node.children,
  })));
}

function replaceChildren(nodes, key, children) {
  let found = false;
  const visit = (node) => {
    if (node.key === key) {
      found = true;
      return Object.freeze({ ...node, children });
    }
    let changed = false;
    const next = node.children.map((child) => {
      const projected = visit(child);
      if (projected !== child) changed = true;
      return projected;
    });
    return changed ? Object.freeze({ ...node, children: Object.freeze(next) }) : node;
  };
  const roots = Object.freeze(nodes.map(visit));
  if (!found) throw new TypeError(`Render node is missing: ${key}`);
  return roots;
}

export function stateWithSceneChildren(state, sceneRootKey, children) {
  return Object.freeze({
    zIndex: state.zIndex,
    roots: replaceChildren(state.roots, sceneRootKey, children),
  });
}

export function rootWithUnifiedWorld(root, dynamicNodes) {
  return Object.freeze({
    ...root,
    children: unifiedWorldChildren(root.children, dynamicNodes),
  });
}

export function cloneRenderSubtreeWithIdentity(node, identity) {
  const clone = (current, path) => Object.freeze({
    ...current,
    key: `${identity}:${path}`,
    attrs: Object.freeze({ ...current.attrs }),
    data: Object.freeze({ ...current.data }),
    children: Object.freeze(current.children.map((child, index) => clone(child, `${path}:${index}`))),
  });
  return clone(node, "body");
}

export function replaceWorldBody(root, worldKey, body) {
  let found = false;
  const children = root.children.map((node) => {
    if (node.key !== worldKey) return node;
    found = true;
    return Object.freeze({ ...node, children: Object.freeze([body]) });
  });
  if (!found) throw new TypeError(`player world item is missing: ${worldKey}`);
  return Object.freeze({ ...root, children: Object.freeze(children) });
}

function flatten(nodes) {
  const list = [];
  const visit = (node, parentKey) => {
    list.push({ node, parentKey, childKeys: node.children.map((child) => child.key) });
    for (const child of node.children) visit(child, node.key);
  };
  for (const node of nodes) visit(node, null);
  return list;
}

function sameRecord(left, right) {
  const a = Object.keys(left);
  const b = Object.keys(right);
  if (a.length !== b.length || a.some((key) => !Object.hasOwn(right, key))) return false;
  return a.every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));
}

function delta(left, right) {
  const set = {};
  const remove = [];
  for (const key of Object.keys(left)) if (!Object.hasOwn(right, key)) remove.push(key);
  for (const key of Object.keys(right)) {
    if (!Object.hasOwn(left, key) || JSON.stringify(left[key]) !== JSON.stringify(right[key])) set[key] = right[key];
  }
  return Object.freeze({
    ...(Object.keys(set).length > 0 ? { set: Object.freeze(set) } : {}),
    ...(remove.length > 0 ? { remove: Object.freeze(remove) } : {}),
  });
}

/** Returns null when a structural replace is required, otherwise update nodes. */
export function projectionUpdatesForSameTopology(currentState, candidateState) {
  if (currentState.zIndex !== candidateState.zIndex) return null;
  const current = flatten(currentState.roots);
  const candidate = flatten(candidateState.roots);
  if (current.length !== candidate.length) return null;
  const byKey = new Map(candidate.map((entry) => [entry.node.key, entry]));
  for (const entry of current) {
    const next = byKey.get(entry.node.key);
    if (!next || entry.node.tag !== next.node.tag || entry.parentKey !== next.parentKey
      || entry.childKeys.join("\0") !== next.childKeys.join("\0")) return null;
  }
  const updates = [];
  for (const entry of current) {
    const next = byKey.get(entry.node.key).node;
    const attrsChanged = !sameRecord(entry.node.attrs, next.attrs);
    const dataChanged = !sameRecord(entry.node.data, next.data);
    if (!attrsChanged && !dataChanged) continue;
    updates.push(Object.freeze({
      key: entry.node.key,
      ...(attrsChanged ? { attrs: delta(entry.node.attrs, next.attrs) } : {}),
      ...(dataChanged ? { data: delta(entry.node.data, next.data) } : {}),
    }));
  }
  return Object.freeze(updates);
}
