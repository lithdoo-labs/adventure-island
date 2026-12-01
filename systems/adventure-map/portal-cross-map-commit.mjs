/**
 * Cross-map render replace must succeed before any authority variables commit.
 */
import { wrapSceneWithViewportFrame } from "./viewport-frame.mjs";

/**
 * @param {object} commit planCrossMapPortalCommit result
 * @param {{ replace: (state: object, published?: object) => void }} publisher
 * @param {object | undefined} published
 */
export function applyCrossMapPortalRenderReplace(commit, publisher, published) {
  if (commit === null || typeof commit !== "object" || !commit.renderRoot) {
    throw new TypeError("cross-map commit must carry renderRoot");
  }
  publisher.replace(
    { zIndex: 0, roots: [wrapSceneWithViewportFrame(commit.renderRoot)] },
    published,
  );
}

/**
 * After a successful replace, derive the authority snapshot to install in Subsystem.
 * @param {object} commit
 */
export function authorityAfterCrossMapReplace(commit) {
  return Object.freeze({
    activePlan: commit.activePlan,
    projection: commit.projection,
    footholdCollisionPlan: commit.activePlan.footholdCollisionPlan,
    ropeCollisionPlan: commit.activePlan.ropeCollisionPlan,
    movementConfig: commit.activePlan.movementConfig,
    portalIndex: commit.activePlan.portalLogicalIndex,
    fieldState: commit.fieldState,
    movementState: commit.movementState,
    sceneEpoch: commit.sceneEpoch,
    sceneRootKey: commit.sceneRootKey,
    renderRoot: commit.renderRoot,
    activeRenderChildren: commit.renderRoot.children,
    camera: commit.camera,
  });
}
