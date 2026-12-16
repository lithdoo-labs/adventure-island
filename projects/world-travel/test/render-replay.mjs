import assert from 'node:assert/strict';

// Independent receiver for the runtime harness. Clone node shells only:
// retaining immutable payloads keeps long clock tests inexpensive.
export function replayRenderOps(state, ops) {
  const nodes = new Map(), parents = new Map();
  function copy(node, siblings) {
    assert.ok(!nodes.has(node.key), 'duplicate ' + node.key);
    const next = {...node, children: []};
    nodes.set(node.key, next);
    parents.set(node.key, siblings);
    for (const child of node.children) next.children.push(copy(child, next.children));
    return next;
  }
  const roots = [];
  for (const root of state.roots) roots.push(copy(root, roots));
  function retire(node) {
    for (const child of node.children) retire(child);
    nodes.delete(node.key);
    parents.delete(node.key);
  }
  for (const op of ops) {
    const node = nodes.get(op.key);
    if (op.op === 'remove' || op.op === 'move') {
      const siblings = parents.get(op.key);
      siblings.splice(siblings.indexOf(node), 1);
      if (op.op === 'remove') { retire(node); continue; }
    }
    if (op.op === 'insert' || op.op === 'move') {
      const target = op.parentKey === null ? roots : nodes.get(op.parentKey).children;
      const index = op.beforeKey === null ? target.length : target.indexOf(nodes.get(op.beforeKey));
      assert.ok(index >= 0, 'missing anchor');
      const child = op.node ? copy(op.node, target) : node;
      parents.set(child.key, target);
      target.splice(index, 0, child);
    } else {
      assert.ok(node, 'unknown patch target ' + op.key);
      for (const field of ['attrs','data']) if (op[field]) {
        node[field] = {...node[field], ...op[field].set};
        for (const key of op[field].remove ?? []) delete node[field][key];
      }
    }
  }
  return {...state, roots};
}
