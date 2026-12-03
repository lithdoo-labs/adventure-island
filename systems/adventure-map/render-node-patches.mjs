/** Apply attrs/data patches to the latest in-memory tree, including actor bodies. */
export function applyProjectionPatches(children, patches) {
  if (!Array.isArray(children) || patches.length === 0) return children;
  const byKey = new Map();
  for (const patch of patches) {
    const previous = byKey.get(patch.key);
    byKey.set(patch.key, {
      attrs: { ...previous?.attrs, ...patch.attrs?.set },
      data: { ...previous?.data, ...patch.data?.set },
    });
  }
  function visit(items) {
    let changed = false;
    const next = items.map((node) => {
      const patch = byKey.get(node.key);
      const attrs = patch && Object.keys(patch.attrs).length ? Object.freeze({ ...node.attrs, ...patch.attrs }) : node.attrs;
      const data = patch && Object.keys(patch.data).length ? Object.freeze({ ...node.data, ...patch.data }) : node.data;
      const nested = node.children?.length ? visit(node.children) : node.children;
      if (attrs === node.attrs && data === node.data && nested === node.children) return node;
      changed = true; return Object.freeze({ ...node, attrs, data, children: nested });
    });
    return changed ? Object.freeze(next) : items;
  }
  return visit(children);
}
