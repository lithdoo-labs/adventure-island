import assert from "node:assert/strict";
import test from "node:test";
import { withLiveWorldPlacement } from "../avatar/avatar-locomotion.mjs";

test("a body swap publishes the live feet, not the snapshot from the last scene build", () => {
  const snapshot = {
    key: "player:adventure",
    attrs: { "world-x": "-92", "world-y": "243", "stack-rank": "618", visible: "true" },
    data: { actorVisualId: "player:adventure" },
  };
  const placed = withLiveWorldPlacement(snapshot, { worldX: 400, worldY: 180 });
  assert.equal(placed.attrs["world-x"], "400");
  assert.equal(placed.attrs["world-y"], "180");
  assert.equal(placed.attrs["stack-rank"], "618");
  assert.equal(snapshot.attrs["world-x"], "-92");
});
