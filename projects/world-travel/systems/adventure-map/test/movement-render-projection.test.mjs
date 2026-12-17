import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import {createMovementState} from "../../../../../src/simulation/movement/movement-sim.mjs";
import {applyMovementToFieldState} from "../avatar/movement-field-projection.mjs";
import { applyCameraToFieldState } from "../presentation/field/camera-state.mjs";
import { playerSortKey } from "../../../../../src/presentation/components/ms-field/src/player-node.mjs";
import {
  projectInitialMovementRoot,
  projectPlayerDepthUpdate,
  playerStackRankPlan,
} from "../presentation/field/movement-render-projection.mjs";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

test("multiple player effects keep their relative slots without changing static ranks", () => {
  const player = { layer: 2, zM: 8 };
  const sortKey = playerSortKey(player);
  const nodes = [
    { key: "static:a", data: { depthInterval: { min: sortKey - 1 } } },
    { key: "player:adventure", data: {} },
    { key: "static:b", data: { depthInterval: { min: sortKey + 1 } } },
  ];
  const initial = new Map(playerStackRankPlan(nodes, player).map((item) => [item.key, item.rank]));
  const effects = [{ key: "attack", relation: "before", orderSerial: 1 }, { key: "smoke", relation: "after", orderSerial: 2 }];
  const ranked = playerStackRankPlan([...nodes, ...effects], player, effects);
  assert.deepEqual(ranked.map((item) => item.key), ["static:a", "attack", "player:adventure", "smoke", "static:b"]);
  for (const item of ranked.filter((item) => item.key.startsWith("static:"))) assert.equal(item.rank, initial.get(item.key));
  const withoutSmoke = playerStackRankPlan([...nodes, effects[0]], player, [effects[0]]);
  assert.ok(withoutSmoke.some((item) => item.key === "attack"));
  assert.ok(!withoutSmoke.some((item) => item.key === "smoke"));
});

test("initial snapshot uses snapped authority coordinates, camera, and Foothold depth", async () => {
  const { plan } = await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot });
  const movement = createMovementState({
    ...plan.fieldState.player,
    segments: plan.footholdCollisionPlan.segments,
  });
  let fieldState = applyMovementToFieldState(plan.fieldState, movement);
  const cameraProjection = applyCameraToFieldState(
    fieldState,
    { width: 800, height: 600 },
    plan,
  );
  fieldState = cameraProjection.fieldState;
  const camera = cameraProjection.camera;
  const root = projectInitialMovementRoot(plan.root, fieldState, camera);
  const player = root.children.find((child) => child.key === "player:adventure");
  const playerIndex = root.children.findIndex((child) => child.key === "player:adventure");
  assert.equal(player.attrs["world-y"], "243");
  assert.equal(playerIndex, 154, "spawn stays between the same paint units");
  assert.equal(player.attrs["stack-rank"], "771", "player rank for static slot 154 with capacity four");
  assert.equal(player.data.provenance.layer, 2);
  assert.equal(player.data.provenance.zM, 8);
  let staticSeen = 0;
  for (const child of root.children) {
    if (child.key === "player:adventure") {
      assert.equal(child.attrs["stack-rank"], String(5 * staticSeen + 1));
      continue;
    }
    staticSeen += 1;
    assert.equal(child.attrs["stack-rank"], String(5 * staticSeen));
  }
  assert.equal(root.attrs["camera-x"], String(camera.cameraX));
  assert.equal(root.attrs["camera-y"], String(camera.cameraY));
  assert.equal(fieldState.camera.cameraX, camera.cameraX);
  assert.equal(fieldState.camera.cameraY, camera.cameraY);
});

test("arrival snapshot aligns pinned backgrounds and flow objects without a movement tick", async () => {
  const { plan } = await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot });
  const player = plan.root.children.find(child => child.key === "player:adventure");
  const back = {
    key: "back", tag: "ms-map-back", attrs: { "view-x": "-452", "view-y": "-10" },
    data: { layout: { pinToViewportX: true, pinToViewportY: true }, provenance: { sortKey: 1 } },
  };
  const flow = {
    key: "flow", tag: "ms-map-object", attrs: { "world-x": "75", "world-y": "-10" },
    data: { layout: { worldLeft: 75, pinToViewportY: true }, provenance: { sortKey: 2 } },
  };
  const root = { ...plan.root, children: [back, flow, player] };
  const arrival = projectInitialMovementRoot(root, plan.fieldState, { cameraX: 2860, cameraY: -444 });
  const attrs = key => arrival.children.find(child => child.key === key).attrs;
  assert.deepEqual([attrs("back")["view-x"], attrs("back")["view-y"]], ["2860", "-444"]);
  assert.deepEqual([attrs("flow")["world-x"], attrs("flow")["world-y"]], ["75", "-444"]);
  assert.equal(back.attrs["view-x"], "-452");
  assert.equal(flow.attrs["world-y"], "-10");
});

test("a foothold change on map 222000000 patches only the player", async () => {
  const { plan } = await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot });
  const movement = createMovementState({
    ...plan.fieldState.player,
    segments: plan.footholdCollisionPlan.segments,
  });
  let fieldState = applyMovementToFieldState(plan.fieldState, movement);
  const cameraProjection = applyCameraToFieldState(
    fieldState,
    { width: 800, height: 600 },
    plan,
  );
  fieldState = cameraProjection.fieldState;
  const root = projectInitialMovementRoot(plan.root, fieldState, cameraProjection.camera);
  const current = new Map(root.children.map((child) => [child.key, child.attrs["stack-rank"]]));
  const update = projectPlayerDepthUpdate(
    root.children,
    { ...fieldState.player, layer: 5, zM: 0 },
    current,
  );
  assert.deepEqual(update.nodes.map((node) => node.key), ["player:adventure"]);
  assert.notEqual(update.nodes[0].attrs.set["stack-rank"], current.get("player:adventure"));
  assert.equal(update.nodes[0].data.set.provenance.layer, 5);
  assert.equal(update.nodes[0].data.set.provenance.zM, 0);
});

test("depth transition updates the player rank without touching static nodes", () => {
  const behind = playerSortKey({ layer: 2, zM: 8 });
  const ahead = playerSortKey({ layer: 5, zM: 0 });
  const nodes = [
    { key: "static:a", data: { depthInterval: { min: behind - 1 } }, attrs: {} },
    { key: "player:adventure", data: {}, attrs: {} },
    { key: "static:b", data: { depthInterval: { min: behind + 1 } }, attrs: {} },
  ];
  const initial = projectPlayerDepthUpdate(nodes, { layer: 2, zM: 8 }, new Map());
  const children = nodes.map((child) => ({
    ...child,
    attrs: { "stack-rank": initial.nextRanks.get(child.key) },
  }));
  const current = new Map(children.map((child) => [child.key, child.attrs["stack-rank"]]));
  const update = projectPlayerDepthUpdate(children, { layer: 5, zM: 0 }, current);
  assert.ok(ahead > behind + 1);
  assert.deepEqual(update.nodes.map((node) => node.key), ["player:adventure"]);
  assert.deepEqual(Object.keys(update.nodes[0].attrs.set), ["stack-rank"]);
  assert.notEqual(update.nodes[0].attrs.set["stack-rank"], current.get("player:adventure"));
  assert.equal(update.nodes[0].data.set.provenance.layer, 5);
  assert.equal(update.nodes[0].data.set.provenance.zM, 0);
  assert.equal(update.nextRanks.get("static:a"), current.get("static:a"));
  assert.equal(update.nextRanks.get("static:b"), current.get("static:b"));
});
