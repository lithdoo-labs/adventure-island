import assert from "node:assert/strict";
import test from "node:test";

import { createPaintCoordinator } from "../src/paint-coordinator.mjs";

test("a later request in the same burst still paints once", async () => {
  const coordinator = createPaintCoordinator();
  const seen = [];
  coordinator.request((epoch) => seen.push(["first", epoch]));
  coordinator.invalidate();
  coordinator.request((epoch) => seen.push(["second", epoch]));
  await new Promise((resolve) => queueMicrotask(resolve));
  assert.deepEqual(seen, [["second", coordinator.revision]]);
  assert.equal(coordinator.matches(seen[0][1]), true);
});

test("an invalidated paint does not commit", async () => {
  const coordinator = createPaintCoordinator();
  let committed = 0;
  coordinator.request(() => {
    const epoch = coordinator.revision;
    coordinator.invalidate();
    if (coordinator.matches(epoch)) committed += 1;
  });
  await new Promise((resolve) => queueMicrotask(resolve));
  assert.equal(committed, 0);
});
