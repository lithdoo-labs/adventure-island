/**
 * Cross-map render replace must succeed before any authority variables commit.
 */
import { wrapSceneWithViewportFrame } from "../../presentation/field/viewport-frame.mjs";

/** A rejected external tree publication leaves both map authorities unchanged. */
export class PortalRenderPublicationError extends Error {
  constructor(cause){super(cause instanceof Error?cause.message:String(cause),{cause});this.name='PortalRenderPublicationError';}
}

/**
 * @param {object} commit planCrossMapPortalCommit result
 * @param {{ replace: (state: object) => void }} domain
 */
export function applyCrossMapPortalRenderReplace(commit, domain, presentation) {
  if (commit === null || typeof commit !== "object" || !commit.renderRoot) {
    throw new TypeError("cross-map commit must carry renderRoot");
  }
  try{domain.replace({ zIndex: 0, roots: [wrapSceneWithViewportFrame(commit.renderRoot, presentation, commit.transition)] });}
  catch(cause){throw new PortalRenderPublicationError(cause);}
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
