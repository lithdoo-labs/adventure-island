import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import { planCrossMapPortalCommit } from "../portal-transaction.mjs";
import {
  applyCrossMapPortalRenderReplace,
  authorityAfterCrossMapReplace,
} from "../portal-cross-map-commit.mjs";
import { createMovementState } from "../movement-sim.mjs";
import { createFieldRenderPublisher } from "../field-render-publisher.mjs";
import { wrapSceneWithViewportFrame } from "../viewport-frame.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const viewport = Object.freeze({ width: 800, height: 600 });

test("domain.replace runs before authority variables are read", async () => {
  const mapA = (await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot, mapId: "222000000" })).plan;
  const mapB = (await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot, mapId: "222000001" })).plan;
  const in00 = mapA.portalLogicalIndex.entries.find((p) => p.name === "in00");
  const st00 = mapB.portalLogicalIndex.entries.find((p) => p.name === "st00");
  const movementState = createMovementState({
    worldX: mapA.fieldState.player.worldX,
    worldY: mapA.fieldState.player.worldY,
    segments: mapA.footholdCollisionPlan.segments,
  });
  const commit = planCrossMapPortalCommit({
    sourcePlan: mapA,
    targetPlan: mapB,
    fieldState: mapA.fieldState,
    movementState,
    sourcePortal: in00,
    targetPortal: st00,
    viewport,
    travelToken: 3,
    nextSceneEpoch: 1,
  });

  let replaceCalled = false;
  let authorityMapId = null;
  const domain = {
    replace(state) {
      replaceCalled = true;
      assert.equal(state.roots[0].tag, "ms-viewport-frame");
  assert.equal(state.roots[0].children[0].key, commit.renderRoot.key);
      authorityMapId = commit.activePlan.mapId;
    },
  };

  applyCrossMapPortalRenderReplace(commit, domain);
  assert.equal(replaceCalled, true);
  const auth = authorityAfterCrossMapReplace(commit);
  assert.equal(auth.activePlan.mapId, authorityMapId);
  assert.equal(auth.fieldState.mapId, "222000001");
});

test("failed replace leaves consumer snapshot unchanged", async () => {
  const mapA = (await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot, mapId: "222000000" })).plan;
  const mapB = (await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRoot, mapId: "222000001" })).plan;
  const in00 = mapA.portalLogicalIndex.entries.find((p) => p.name === "in00");
  const st00 = mapB.portalLogicalIndex.entries.find((p) => p.name === "st00");
  const movementState = createMovementState({
    worldX: mapA.fieldState.player.worldX,
    worldY: mapA.fieldState.player.worldY,
    segments: mapA.footholdCollisionPlan.segments,
  });
  const commit = planCrossMapPortalCommit({
    sourcePlan: mapA,
    targetPlan: mapB,
    fieldState: mapA.fieldState,
    movementState,
    sourcePortal: in00,
    targetPortal: st00,
    viewport,
    travelToken: 4,
    nextSceneEpoch: 1,
  });
  let consumer = { mapId: mapA.mapId, committed: false };
  const publisher = createFieldRenderPublisher({
    domain: {
      update() {},
      replace() {
        throw new TypeError("Removed RenderNode key cannot be reused");
      },
    },
    initialState: { zIndex: 0, roots: [wrapSceneWithViewportFrame(mapA.root)] },
    initialPublished: { mapId: mapA.mapId, sceneEpoch: 0 },
  });
  const beforeState = publisher.state();
  const beforePublished = publisher.published();
  assert.throws(() => {
    applyCrossMapPortalRenderReplace(
      commit,
      publisher,
      { mapId: mapB.mapId, sceneEpoch: 1 },
    );
  }, /cannot be reused/u);
  assert.equal(publisher.state(), beforeState);
  assert.equal(publisher.published(), beforePublished);
  assert.equal(consumer.mapId, "222000000");
  assert.equal(consumer.committed, false);
});
