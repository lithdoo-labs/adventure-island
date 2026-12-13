/** Shared lifetime only: the product owns every query projection and write effect. */
export function createActorCapabilities(map, providers, assertOwner, method, kind, plural) {
  const capabilities = new Map(Object.entries(providers));
  let used = false;
  const assertBinding = target => {
    if (target !== map) throw new TypeError(`Foreign Actor ${kind} map`);
    assertOwner();
  };
  return Object.freeze({assertBinding,
    use(target, work) {
      assertBinding(target);
      if (used) throw new TypeError(`Actor ${plural} already consumed`);
      used = true;
      let open = true;
      const view = Object.freeze({[method](name, ...args) {
        if (!open) throw new TypeError(`Actor ${kind} scope closed`);
        assertBinding(target);
        const capability = capabilities.get(name);
        if (typeof capability !== 'function') throw new TypeError(`Actor ${kind} not granted`);
        return capability(...args);
      }});
      // Closing the scope never undoes earlier writes. Publication and rollback
      // remain at the adapter's original candidate/commit boundaries.
      try { return work(view); } finally { open = false; }
    },
  });
}
