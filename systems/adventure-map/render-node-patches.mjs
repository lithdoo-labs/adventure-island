/** Pure RenderDomain update qualification for the Field publication mirror. */

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function plainObject(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain object`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be a plain object`);
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") throw new TypeError(`${label} cannot contain symbol keys`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
      throw new TypeError(`${label} members must be enumerable data properties`);
    }
  }
}

function exactMembers(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new TypeError(`${label} has invalid members`);
  }
}

function scalarString(value, allowEmpty, label) {
  if (typeof value !== "string") throw new TypeError(`${label} must be a string`);
  if (!allowEmpty && value.length === 0) throw new TypeError(`${label} cannot be empty`);
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new TypeError(`${label} has invalid Unicode`);
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new TypeError(`${label} has invalid Unicode`);
    }
  }
  return value;
}

function denseArray(value, label) {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array`);
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || !keys.includes("length")) {
    throw new TypeError(`${label} must be a dense array`);
  }
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
      throw new TypeError(`${label} must be a dense array`);
    }
  }
  return value;
}

function cloneJson(value, label, active = new WeakSet()) {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "string") return scalarString(value, true, label);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`${label} must contain finite numbers`);
    return value;
  }
  if (typeof value !== "object") throw new TypeError(`${label} must be plain JSON`);
  if (active.has(value)) throw new TypeError(`${label} cannot contain a cycle`);
  active.add(value);
  if (Array.isArray(value)) {
    const source = denseArray(value, label);
    const result = source.map((entry) => cloneJson(entry, label, active));
    active.delete(value);
    return Object.freeze(result);
  }
  plainObject(value, label);
  const result = {};
  for (const key of Object.keys(value)) {
    scalarString(key, true, `${label} key`);
    result[key] = cloneJson(value[key], `${label}.${key}`, active);
  }
  active.delete(value);
  return Object.freeze(result);
}

function cloneStringRecord(value, label) {
  plainObject(value, label);
  const result = {};
  for (const key of Object.keys(value)) {
    scalarString(key, false, `${label} key`);
    result[key] = scalarString(value[key], true, `${label} value`);
  }
  return Object.freeze(result);
}

function cloneDataRecord(value, label) {
  plainObject(value, label);
  const result = {};
  for (const key of Object.keys(value)) {
    scalarString(key, true, `${label} key`);
    result[key] = cloneJson(value[key], `${label}.${key}`);
  }
  return Object.freeze(result);
}

function qualifyTree(nodes, seen, label) {
  const source = denseArray(nodes, label);
  return Object.freeze(source.map((raw, index) => {
    plainObject(raw, `${label}[${index}]`);
    const keys = Object.keys(raw).sort();
    if (keys.join("\0") !== ["attrs", "children", "data", "key", "tag"].join("\0")) {
      throw new TypeError("RenderNode has invalid members");
    }
    const key = scalarString(raw.key, false, "RenderNode key");
    if (seen.has(key)) throw new TypeError("Duplicate RenderNode key");
    seen.add(key);
    return Object.freeze({
      key,
      tag: scalarString(raw.tag, false, "RenderNode tag"),
      attrs: cloneStringRecord(raw.attrs, "RenderNode attrs"),
      data: cloneDataRecord(raw.data, "RenderNode data"),
      children: qualifyTree(raw.children, seen, `RenderNode(${key}).children`),
    });
  }));
}

/** Clone and validate the complete state before a structural Domain commit. */
export function qualifyProjectionState(state) {
  plainObject(state, "RenderDomainState");
  const keys = Object.keys(state).sort();
  if (keys.join("\0") !== ["roots", "zIndex"].join("\0")) {
    throw new TypeError("RenderDomainState has invalid members");
  }
  if (!Number.isSafeInteger(state.zIndex)) throw new TypeError("zIndex must be a signed safe integer");
  return Object.freeze({
    zIndex: state.zIndex,
    roots: qualifyTree(state.roots, new Set(), "roots"),
  });
}

function indexNodes(nodes) {
  const byKey = new Map();
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop();
    if (byKey.has(node.key)) throw new TypeError("Duplicate RenderNode key");
    byKey.set(node.key, node);
    const children = node.children ?? [];
    if (!Array.isArray(children)) throw new TypeError("RenderNode children must be an array");
    for (const child of children) stack.push(child);
  }
  return byKey;
}

function qualifyDelta(raw, kind, current) {
  plainObject(raw, `${kind} delta`);
  exactMembers(raw, new Set(["set", "remove"]), `${kind} delta`);
  const hasSet = hasOwn(raw, "set");
  const hasRemove = hasOwn(raw, "remove");
  if (!hasSet && !hasRemove) throw new TypeError(`${kind} delta is empty`);
  const set = hasSet
    ? (kind === "attrs"
      ? cloneStringRecord(raw.set, "attrs.set")
      : cloneDataRecord(raw.set, "data.set"))
    : undefined;
  const removeSource = hasRemove ? denseArray(raw.remove, `${kind}.remove`) : undefined;
  const remove = removeSource?.map((key, index) => (
    scalarString(key, kind === "data", `${kind}.remove[${index}]`)
  ));
  if ((set === undefined || Object.keys(set).length === 0) && (!remove || remove.length === 0)) {
    throw new TypeError(`${kind} delta is empty`);
  }
  const removed = new Set(remove ?? []);
  if (remove && removed.size !== remove.length) throw new TypeError(`${kind}.remove contains duplicates`);
  for (const key of removed) {
    if (!hasOwn(current, key)) throw new TypeError("Delta removes missing member");
    if (set && hasOwn(set, key)) throw new TypeError(`${kind} set/remove overlap`);
  }
  return Object.freeze({
    ...(set === undefined ? {} : { set }),
    ...(remove === undefined ? {} : { remove: Object.freeze(remove) }),
  });
}

function applyDelta(current, delta) {
  const removed = new Set(delta.remove ?? []);
  const next = {};
  for (const key of Object.keys(current)) {
    if (!removed.has(key)) next[key] = current[key];
  }
  for (const key of Object.keys(delta.set ?? {})) next[key] = delta.set[key];
  return Object.freeze(next);
}

/**
 * Apply real RenderDomain attrs/data set/remove updates to a complete node
 * forest. Targets may be roots or recursively nested children.
 */
export function applyProjectionPatches(nodes, patches) {
  if (!Array.isArray(nodes)) throw new TypeError("nodes must be an array");
  const list = denseArray(patches, "RenderDomainUpdate.nodes");
  if (list.length === 0) return nodes;
  const byKey = indexNodes(nodes);
  const qualified = new Map();
  for (const raw of list) {
    plainObject(raw, "RenderNodeUpdate");
    exactMembers(raw, new Set(["key", "attrs", "data"]), "RenderNodeUpdate");
    const key = scalarString(raw.key, false, "RenderNodeUpdate key");
    if (qualified.has(key)) throw new TypeError("Duplicate RenderNodeUpdate key");
    const current = byKey.get(key);
    if (current === undefined) throw new TypeError("Updated Render node is missing");
    const attrs = hasOwn(raw, "attrs") ? qualifyDelta(raw.attrs, "attrs", current.attrs) : undefined;
    const data = hasOwn(raw, "data") ? qualifyDelta(raw.data, "data", current.data) : undefined;
    if (attrs === undefined && data === undefined) throw new TypeError("RenderNodeUpdate is empty");
    qualified.set(key, Object.freeze({ attrs, data }));
  }

  const visit = (node) => {
    let changed = false;
    const sourceChildren = node.children ?? [];
    if (!Array.isArray(sourceChildren)) throw new TypeError("RenderNode children must be an array");
    const children = sourceChildren.map((child) => {
      const nextChild = visit(child);
      if (nextChild !== child) changed = true;
      return nextChild;
    });
    const patch = qualified.get(node.key);
    const attrs = patch?.attrs ? applyDelta(node.attrs, patch.attrs) : node.attrs;
    const data = patch?.data ? applyDelta(node.data, patch.data) : node.data;
    if (patch || changed) {
      return Object.freeze({
        ...node,
        attrs,
        data,
        children: changed ? Object.freeze(children) : node.children,
      });
    }
    return node;
  };

  return Object.freeze(nodes.map((node) => visit(node)));
}
