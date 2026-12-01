/**
 * Adventure Map Subsystem — authoritative Movement + Camera (M5) on the unified
 * Controls channel provided by Base's `game-controls-input`.
 */
import { ContentReadError, cancelled, defineSubsystem, failed } from "@loomrealm/subsystem";
import { ADVENTURE_DATABASE_PATH } from "./content-database.mjs";
import { createControlsConsumer } from "@loomrealm-game/common-controls/subsystem";
import {
  FIELD_PLAN_KEY,
  FIELD_PLAN_NAMESPACE,
} from "./field-plan-model.mjs";
import {
  FIELD_SCENE_ROOT_KEY,
  projectAdventureMapFieldSceneFromPlan,
} from "./field-scene-runtime.mjs";
import {
  controlsUpEdgeFromEvent,
  movementIntentAfterPortal,
  movementIntentFromHeldForState,
} from "./portal-controls.mjs";
import { playerInPortalRevealBox } from "./portal-trigger.mjs";
import {
  bootstrapPortalState,
  contentErrorCode as portalContentErrorCode,
  evaluatePortalOnUpEdge,
  idlePortalTravelAfterFailedPrepare,
  portalPrepareIsCurrent,
  prepareCrossMapPortalCommit,
} from "./portal-runtime-bridge.mjs";
import {
  findAvatarActionClip,
  PLAYER_AVATAR_KEY,
  PLAYER_WORLD_ITEM_KEY,
  projectAvatarLocomotionAttrs,
  projectPlayerWorldAttrs,
} from "./avatar-locomotion.mjs";
import { projectBackCameraUpdates } from "./back-view-projection.mjs";
import { projectObjFlowCameraUpdates } from "./obj-flow-view-projection.mjs";
import { applyProjectionPatches } from "./render-node-patches.mjs";
import { createFieldRenderPublisher } from "./field-render-publisher.mjs";
import { projectViewportRelayoutUpdates } from "./viewport-view-projection.mjs";
import { assertViewportRelayoutEnvelope } from "../../components/ms-map-adapter/src/viewport-envelope.mjs";
import {
  logicalViewportFromResolutionEvent,
  logicalViewportFromScreen,
  VIEWPORT_RESOLUTION_CHANNEL,
  wrapSceneWithViewportFrame,
} from "./viewport-frame.mjs";
import { presentationTimingAttrs } from "../../components/ms-avatar/src/presentation-attrs.mjs";
import { nextClipBoundaryMs } from "../../components/ms-avatar/src/presentation-timing.mjs";
import { movementIntentFromHeld } from "./movement-intent.mjs";
import {
  applyCrossMapPortalRenderReplace,
  authorityAfterCrossMapReplace,
} from "./portal-cross-map-commit.mjs";
import { applyMovementToFieldState } from "./movement-sim.mjs";
import {
  createMovementStateForMap,
  stepMovementForMap,
} from "./movement-step.mjs";
import { validateFootholdCollisionPlan } from "./foothold-collision-plan.mjs";
import { validateRopeCollisionPlan } from "./rope-collision-plan.mjs";
import { planSchedulerDrain } from "./simulation-scheduler.mjs";
import { validateMovementConfig } from "./movement-config.mjs";
import {
  projectInitialMovementRoot,
  projectPlayerDepthUpdate,
} from "./movement-render-projection.mjs";
import { applyCameraToFieldState } from "./camera-state.mjs";
import { playerSortKey } from "../../components/ms-field/src/player-node.mjs";
import {
  createMobPool,
  mobContactAtPlayer,
  projectMobWorldNodes,
} from "./mob-runtime.mjs";
import {
  applyMobContactToPlayer,
  createCombatRuntime,
  createMorphRenderNode,
  handleM8ControlEvent,
  isM8ControlDown,
  projectCombatWorldNodes,
  retireCombatScene,
  stepCombatRuntime,
} from "./combat-runtime.mjs";
import {
  cloneRenderSubtreeWithIdentity,
  projectionUpdatesForSameTopology,
  rootWithUnifiedWorld,
  stateWithSceneChildren,
  unifiedWorldChildren,
} from "./world-projection.mjs";

/** Logical Subsystem key this module implements (game.json / launch.*.json). */
export const ADVENTURE_MAP_SUBSYSTEM_KEY = "adventure-map";

export { FIELD_PLAN_KEY, FIELD_PLAN_NAMESPACE, FIELD_SCENE_ROOT_KEY };

export const ADVENTURE_FIELD_SCENE_ROOT_KEY = FIELD_SCENE_ROOT_KEY;
export const ADVENTURE_PLAYER_NODE_KEY = PLAYER_WORLD_ITEM_KEY;

export const FIELD_PLAN_RECORD_NAMESPACE = FIELD_PLAN_NAMESPACE;
export const FIELD_PLAN_RECORD_KEY = FIELD_PLAN_KEY;

export const ADVENTURE_FAILURE_CODES = Object.freeze({
  fieldContentUnavailable: "ADVENTURE_FIELD_CONTENT_UNAVAILABLE",
  initFailed: "ADVENTURE_MAP_INIT_FAILED",
  inputProjectionFailed: "ADVENTURE_INPUT_PROJECTION_FAILED",
  simulationFailed: "ADVENTURE_SIMULATION_FAILED",
  viewportProjectionFailed: "ADVENTURE_VIEWPORT_PROJECTION_FAILED",
  portalSceneReplaceFailed: "ADVENTURE_PORTAL_SCENE_REPLACE_FAILED",
  unexpectedExit: "ADVENTURE_MAP_UNEXPECTED_EXIT",
});

const WALL_CLOCK_POLL_MS = 4;

function mobPlanFromFieldPlan(plan) {
  return plan.mobPlan ?? Object.freeze({
    formatVersion: 1,
    mapId: plan.mapId,
    templates: Object.freeze([]),
    placements: Object.freeze([]),
  });
}

function decimalAttr(value) {
  if (!Number.isFinite(value)) throw new TypeError(`non-finite attr value ${value}`);
  if (Object.is(value, -0)) return "0";
  return String(value);
}

function failureMessage(code, cause) {
  const detail = cause instanceof Error ? cause.message : cause === undefined ? "" : String(cause);
  return detail.length === 0 ? code : `${code}: ${detail}`;
}

function contentErrorCode(cause) {
  if (cause !== null && typeof cause === "object"
    && (cause instanceof ContentReadError || cause.name === "ContentReadError")
    && typeof cause.code === "string" && cause.code.startsWith("CONTENT_")) {
    return cause.code;
  }
  return null;
}

function hiddenPortalVisibility(children) {
  const shown = new Map();
  for (const child of children ?? []) {
    if (child?.data?.phase === "sequence") {
      shown.set(child.key, child.attrs?.visible ?? "false");
    }
  }
  return shown;
}

function createAbortWait(signal) {
  let onAbort = null;
  const promise = new Promise((resolve) => {
    if (signal.aborted) {
      resolve(true);
      return;
    }
    onAbort = () => resolve(true);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  return {
    promise,
    dispose() {
      if (onAbort !== null) {
        signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
    },
  };
}

export default defineSubsystem((scope) => ({
  async frame(frame) {
    let bootstrap;
    try {
      bootstrap = await scope.content.record(ADVENTURE_DATABASE_PATH, FIELD_PLAN_NAMESPACE, FIELD_PLAN_KEY, { signal: frame.signal });
    } catch (cause) {
      const code = contentErrorCode(cause);
      if (frame.signal.aborted || code === "CONTENT_CANCELLED") return cancelled();
      if (code !== null) {
        return failed({ code: ADVENTURE_FAILURE_CODES.fieldContentUnavailable, message: failureMessage(code, cause) });
      }
      return failed({ code: ADVENTURE_FAILURE_CODES.initFailed, message: failureMessage("field plan record read failed", cause) });
    }
    if (frame.signal.aborted) return cancelled();

    let closed = false;
    let fatalCode = null;
    let fatalCause = null;
    let resolveFatal = null;
    const fatalPromise = new Promise((resolve) => { resolveFatal = resolve; });
    const applySafely = (work, code = ADVENTURE_FAILURE_CODES.inputProjectionFailed) => {
      if (closed || fatalCode !== null) return;
      try {
        work();
      } catch (cause) {
        fatalCode = code;
        fatalCause = cause;
        try { globalThis.console?.error?.(`[adventure-map] ${code}`, cause); } catch { /* diagnostics are best effort */ }
        resolveFatal();
      }
    };

    let domain = null;
    let unsubscribeViewport = null;
    let consumer = null;
    let activePlan = null;
    let portalIndex = null;
    let sceneEpoch = 0;
    let sceneRootKey = FIELD_SCENE_ROOT_KEY;
    let portalPrepareGeneration = 0;
    let portalPrepareAbort = null;
    let heldButtons = [];
    let renderPublisher = null;
    let projection = null;
    let fieldState = null;
    let movementState = null;
    let footholdCollisionPlan = null;
    let ropeCollisionPlan = null;
    let movementConfig = null;
    let movementIntent = movementIntentFromHeld([]);
    let jumpLatch = false;
    let avatarElapsedMs = 0;
      let avatarClockLast = null;
      let avatarClockHandle = null;
      // A climb whose Y did not change holds the current rope frame.
      let climbMoved = true;
    let avatarNode = null;
    let simAccumulatorMs = 0;
    let wallClockHandle = null;
    let wallClockLast = null;
      let schedulerDiscardedTicks = 0;
    let logicalViewport = logicalViewportFromScreen(scope.viewport.current);
    let closeResolutionEvents = () => {};
    let mobPool = null;
    let combatRuntime = null;
    let normalAvatarTemplate = null;

    const abortWait = createAbortWait(frame.signal);

    try {
      const portalBootstrap = bootstrapPortalState(bootstrap.value);
      activePlan = portalBootstrap.activePlan;
      portalIndex = portalBootstrap.portalIndex;
      sceneEpoch = portalBootstrap.sceneEpoch;
      sceneRootKey = portalBootstrap.sceneRootKey;
      projection = projectAdventureMapFieldSceneFromPlan(activePlan, logicalViewport);
      if (!activePlan.footholdCollisionPlan) {
        throw new TypeError("AdventureFieldPlan requires footholdCollisionPlan for Movement");
      }
      if (!activePlan.ropeCollisionPlan) {
        throw new TypeError("AdventureFieldPlan requires ropeCollisionPlan for Movement");
      }
      footholdCollisionPlan = validateFootholdCollisionPlan(activePlan.footholdCollisionPlan);
      ropeCollisionPlan = validateRopeCollisionPlan(activePlan.ropeCollisionPlan);
      movementConfig = validateMovementConfig(activePlan.movementConfig);
      if (frame.signal.aborted) return cancelled();

      movementState = createMovementStateForMap({
        mapEnvironment: activePlan.mapEnvironment,
        worldX: projection.fieldState.player.worldX,
        worldY: projection.fieldState.player.worldY,
        facing: projection.fieldState.player.facing ?? "right",
        layer: projection.fieldState.player.layer ?? 0,
        platform: projection.fieldState.player.zM ?? 0,
        segments: footholdCollisionPlan.segments,
      });
      fieldState = applyMovementToFieldState(projection.fieldState, movementState);

      const initialCamera = applyCameraToFieldState(
        fieldState,
        logicalViewport,
        activePlan,
      );
      fieldState = initialCamera.fieldState;
      const cam0 = initialCamera.camera;
      const initialCameraX = decimalAttr(cam0.cameraX);
      const initialCameraY = decimalAttr(cam0.cameraY);
      const initialWorldX = decimalAttr(fieldState.player.worldX);
      const initialWorldY = decimalAttr(fieldState.player.worldY);

      let renderRoot = projectInitialMovementRoot(projection.root, fieldState, cam0);
      normalAvatarTemplate = renderRoot.children
        .find((child) => child.key === ADVENTURE_PLAYER_NODE_KEY)
        ?.children?.[0] ?? null;
      if (normalAvatarTemplate === null) throw new TypeError("initial player body is missing");
      mobPool = createMobPool(mobPlanFromFieldPlan(activePlan), sceneEpoch);
      combatRuntime = createCombatRuntime({ sceneEpoch });
      renderRoot = rootWithUnifiedWorld(renderRoot, projectMobWorldNodes(mobPool));
      const initialRanks = new Map(renderRoot.children.map((child) => [child.key, child.attrs["stack-rank"]]));

      avatarNode = renderRoot.children
        .find((child) => child.key === ADVENTURE_PLAYER_NODE_KEY)
        ?.children?.[0] ?? null;
      const avatarAttrs = projectAvatarLocomotionAttrs(fieldState);
      const initialDomainState = {
        zIndex: 0,
        roots: [wrapSceneWithViewportFrame(renderRoot)],
      };
      domain = scope.createRenderDomain(initialDomainState);
      renderPublisher = createFieldRenderPublisher({
        domain,
        initialState: initialDomainState,
        initialPublished: {
          cameraX: initialCameraX,
          cameraY: initialCameraY,
          worldX: initialWorldX,
          worldY: initialWorldY,
          ranks: initialRanks,
          layer: fieldState.player.layer,
          platform: fieldState.player.zM,
          avatarAction: avatarAttrs.action,
          avatarFacing: avatarAttrs.facing,
          avatarElapsed: avatarAttrs["elapsed-ms"],
          avatarFrame: avatarAttrs["frame-index"],
          viewportWidth: logicalViewport?.width ?? null,
          viewportHeight: logicalViewport?.height ?? null,
          hiddenPortals: hiddenPortalVisibility(renderRoot.children),
        },
      });

      const diffAttrs = (next, current, keys) => {
        const changed = {};
        for (const key of keys) {
          if (next[key] === undefined) continue;
          if (next[key] !== current[key]) changed[key] = next[key];
        }
        return changed;
      };

      const adoptLogicalViewport = (size) => {
        if (size === null) return;
        if (logicalViewport !== null
          && size.width === logicalViewport.width
          && size.height === logicalViewport.height) return;
        logicalViewport = size;
        projectCamera();
      };

      const projectCamera = () => {
        const size = logicalViewport;
        if (size === null || typeof size !== "object") return;
        const { width, height } = size;
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
        assertViewportRelayoutEnvelope(size);
        const published = renderPublisher.published();
        const viewportChanged = width !== published.viewportWidth || height !== published.viewportHeight;
        const cameraProjection = applyCameraToFieldState(fieldState, size, activePlan);
        fieldState = cameraProjection.fieldState;
        const cam = cameraProjection.camera;
        const nextX = decimalAttr(cam.cameraX);
        const nextY = decimalAttr(cam.cameraY);
        const activeRenderChildren = renderPublisher.children(sceneRootKey);
        const nodes = [];
        const sceneChanged = diffAttrs(
          { "camera-x": nextX, "camera-y": nextY },
          { "camera-x": published.cameraX, "camera-y": published.cameraY },
          ["camera-x", "camera-y"],
        );
        if (Object.keys(sceneChanged).length > 0) {
          nodes.push({ key: sceneRootKey, attrs: { set: sceneChanged } });
        }
        let relayoutChildren = activeRenderChildren;
        if (viewportChanged) {
          const relayoutNodes = projectViewportRelayoutUpdates(activeRenderChildren, size, cam);
          for (const node of relayoutNodes) nodes.push(node);
          if (relayoutNodes.length > 0) {
            relayoutChildren = applyProjectionPatches(activeRenderChildren, relayoutNodes);
          }
        }
        const backNodes = projectBackCameraUpdates(relayoutChildren, cam);
        for (const node of backNodes) nodes.push(node);
        const objFlowNodes = projectObjFlowCameraUpdates(relayoutChildren, cam);
        for (const node of objFlowNodes) nodes.push(node);
        if (nodes.length === 0) return;
        renderPublisher.update(
          { nodes },
          {
            ...published,
            cameraX: nextX,
            cameraY: nextY,
            viewportWidth: viewportChanged ? width : published.viewportWidth,
            viewportHeight: viewportChanged ? height : published.viewportHeight,
          },
        );
      };

      const projectedPlayerBody = (currentBody) => {
        if (combatRuntime.form !== null) return createMorphRenderNode(combatRuntime, fieldState);
        if (currentBody?.tag === "ms-avatar") return currentBody;
        return cloneRenderSubtreeWithIdentity(
          normalAvatarTemplate,
          `player:adventure:normal:${combatRuntime.playerBodyInstance}`,
        );
      };

      const publishM8Projection = () => {
        if (mobPool === null || combatRuntime === null) return;
        const currentScene = renderPublisher.node(sceneRootKey);
        if (!currentScene) throw new TypeError("active scene root is missing");
        const currentPlayer = currentScene.children.find((node) => node.key === PLAYER_WORLD_ITEM_KEY);
        if (!currentPlayer) throw new TypeError("player world item is missing");
        const body = projectedPlayerBody(currentPlayer.children[0]);
        const bodyChanged = body.key !== currentPlayer.children[0]?.key || body.tag !== currentPlayer.children[0]?.tag;
        const baseChildren = currentScene.children
          .filter((node) => node?.data?.m8Runtime !== true)
          .map((node) => node.key === PLAYER_WORLD_ITEM_KEY
            ? Object.freeze({ ...node, children: Object.freeze([body]) })
            : node);
        const dynamicNodes = [
          ...projectMobWorldNodes(mobPool),
          ...projectCombatWorldNodes(combatRuntime, {
            mobPool,
            player: fieldState.player,
            playerSortKey: playerSortKey(fieldState.player),
          }),
        ];
        const children = unifiedWorldChildren(baseChildren, dynamicNodes);
        const candidate = stateWithSceneChildren(renderPublisher.state(), sceneRootKey, children);
        const updates = projectionUpdatesForSameTopology(renderPublisher.state(), candidate);
        const published = renderPublisher.published();
        const nextPublished = {
          ...published,
          ranks: new Map(children.map((child) => [child.key, child.attrs["stack-rank"]])),
          ...(bodyChanged && body.tag === "ms-avatar" ? {
            avatarAction: body.attrs.action,
            avatarFacing: body.attrs.facing,
            avatarFrame: body.attrs["frame-index"],
            avatarElapsed: body.attrs["elapsed-ms"],
          } : {}),
        };
        if (updates === null) renderPublisher.replace(candidate, nextPublished);
        else if (updates.length > 0) renderPublisher.update({ nodes: updates }, nextPublished);
        avatarNode = renderPublisher.node(PLAYER_WORLD_ITEM_KEY)?.children?.[0] ?? null;
      };

      const projectWorldPosition = () => {
        const next = projectPlayerWorldAttrs(fieldState.player);
        const published = renderPublisher.published();
        const changed = diffAttrs(
          next,
          { "world-x": published.worldX, "world-y": published.worldY },
          ["world-x", "world-y"],
        );
        if (Object.keys(changed).length === 0) return;
        renderPublisher.update(
          { nodes: [{ key: PLAYER_WORLD_ITEM_KEY, attrs: { set: changed } }] },
          { ...published, worldX: next["world-x"], worldY: next["world-y"] },
        );
      };

      const projectPlayerDepth = () => {
        if (mobPool !== null) {
          publishM8Projection();
          return;
        }
        const published = renderPublisher.published();
        if (fieldState.player.layer === published.layer
          && fieldState.player.zM === published.platform) return;
        const depth = projectPlayerDepthUpdate(
          renderPublisher.children(sceneRootKey),
          fieldState.player,
          published.ranks,
        );
        if (depth.nodes.length === 0) return;
        renderPublisher.update(
          { nodes: depth.nodes },
          {
            ...published,
            ranks: depth.nextRanks,
            layer: fieldState.player.layer,
            platform: fieldState.player.zM,
          },
        );
      };

      const projectAvatarPresentation = (timingState) => {
        if (avatarNode?.tag !== "ms-avatar") return;
        const attrs = projectAvatarLocomotionAttrs(fieldState, timingState);
        const published = renderPublisher.published();
        const changed = diffAttrs(attrs, {
          action: published.avatarAction,
          facing: published.avatarFacing,
          "frame-index": published.avatarFrame,
          "elapsed-ms": published.avatarElapsed,
        }, ["action", "facing", "frame-index", "elapsed-ms"]);
        if (Object.keys(changed).length === 0) return;
        renderPublisher.update(
          { nodes: [{ key: avatarNode.key, attrs: { set: changed } }] },
          {
            ...published,
            avatarAction: attrs.action ?? published.avatarAction,
            avatarFacing: attrs.facing ?? published.avatarFacing,
            avatarFrame: attrs["frame-index"] ?? published.avatarFrame,
            avatarElapsed: attrs["elapsed-ms"] ?? published.avatarElapsed,
          },
        );
      };

      const clearAvatarClock = () => {
        if (avatarClockHandle !== null) globalThis.clearTimeout(avatarClockHandle);
        avatarClockHandle = null;
      };

      const scheduleAvatarClock = () => {
        clearAvatarClock();
        if (closed || fatalCode !== null || domain === null) return;
        if (avatarNode?.tag !== "ms-avatar") return;
        const clip = findAvatarActionClip(avatarNode, renderPublisher.published().avatarAction);
        if (!clip) return;
        const delay = nextClipBoundaryMs(clip, avatarElapsedMs);
        if (delay === null) return;
        if (avatarClockLast === null) avatarClockLast = Date.now();
        avatarClockHandle = globalThis.setTimeout(tickAvatarClock, delay);
      };

      const syncAvatarOnActionChange = () => {
        if (avatarNode?.tag !== "ms-avatar") {
          clearAvatarClock();
          return;
        }
        const nextAction = projectAvatarLocomotionAttrs(fieldState).action;
        const actionChanged = nextAction !== renderPublisher.published().avatarAction;
        if (actionChanged) {
          avatarElapsedMs = 0;
          avatarClockLast = null;
        }
        projectAvatarPresentation({
          clip: findAvatarActionClip(avatarNode, nextAction),
          elapsedMs: avatarElapsedMs,
        });
        // Simulation runs every 20ms. Restarting an existing timer here would
        // starve every action frame whose duration is longer than one tick.
        if (actionChanged || avatarClockHandle === null) scheduleAvatarClock();
      };

      function tickAvatarClock() {
        avatarClockHandle = null;
        if (closed || fatalCode !== null || domain === null) return;
        if (avatarNode?.tag !== "ms-avatar") return;
        const time = Date.now();
        if (avatarClockLast === null) avatarClockLast = time;
        const delta = Math.max(1, time - avatarClockLast);
        avatarClockLast = time;
        const holdClimbFrame = movementState?.mode === "climb" && !climbMoved;
        climbMoved = false;
        if (holdClimbFrame) {
          avatarClockHandle = globalThis.setTimeout(tickAvatarClock, 20);
          return;
        }
        avatarElapsedMs += delta;
        const published = renderPublisher.published();
        const clip = findAvatarActionClip(avatarNode, published.avatarAction);
        const timing = clip
          ? presentationTimingAttrs(clip, avatarElapsedMs)
          : { "frame-index": "0", "elapsed-ms": String(Math.floor(avatarElapsedMs)) };
        if (timing["elapsed-ms"] !== published.avatarElapsed || timing["frame-index"] !== published.avatarFrame) {
          projectAvatarPresentation({ clip, elapsedMs: avatarElapsedMs });
        }
        scheduleAvatarClock();
      }

      const runSimulationTicks = (count) => {
        for (let index = 0; index < count; index += 1) {
          const jumpPressed = jumpLatch;
          if (jumpPressed) jumpLatch = false;
          const previousMode = movementState.mode;
          const previousY = movementState.worldY;
          movementState = stepMovementForMap(
            movementState,
            movementIntent,
            footholdCollisionPlan,
            ropeCollisionPlan,
            movementConfig,
            activePlan.mapEnvironment,
            {
              jumpPressed: jumpPressed && !movementIntent.down,
              jumpHeld: movementIntent.jump === true,
              dropPressed: jumpPressed && movementIntent.down === true,
              portalEntries: portalIndex?.entries,
              fieldLimit: activePlan.mapEnvironment?.fieldLimit ?? 0,
            },
          );
          if (movementState.mode === "climb") {
            if (previousMode === "climb" && movementState.worldY !== previousY) climbMoved = true;
            else if (previousMode !== "climb") climbMoved = false;
          } else {
            climbMoved = true;
          }
          fieldState = applyMovementToFieldState(fieldState, movementState);
          stepCombatRuntime(combatRuntime, 20, { mobPool, player: fieldState.player });
          const contactMob = combatRuntime.playerHit.protectionRemainingMs === 0
            ? mobContactAtPlayer(mobPool, fieldState.player)
            : null;
          if (contactMob !== null) {
            const contact = applyMobContactToPlayer(combatRuntime, contactMob, movementState);
            if (contact.accepted && contact.movementState) {
              movementState = contact.movementState;
              fieldState = applyMovementToFieldState(fieldState, movementState);
              stepCombatRuntime(combatRuntime, 0, { mobPool, player: fieldState.player });
            }
          }
        }
      };

      const publishSimulation = () => {
        projectWorldPosition();
        projectPlayerDepth();
        projectCamera();
        projectHiddenPortals();
        syncAvatarOnActionChange();
        publishM8Projection();
      };

      const drainSimulation = (elapsedMs) => {
        const plan = planSchedulerDrain(elapsedMs, simAccumulatorMs);
        simAccumulatorMs = plan.nextAccumulatorMs;
        if (plan.ticksToRun > 0) runSimulationTicks(plan.ticksToRun);
        if (plan.diagnostic) {
          schedulerDiscardedTicks += plan.diagnostic.discardedTicks;
          // Movement intentionally drops excess catch-up work, but source
          // action clocks, protection and FormState are elapsed-time
          // authorities and must not freeze with the discarded backlog.
          const discardedMs = plan.discardedElapsedMs;
          stepCombatRuntime(combatRuntime, discardedMs, { mobPool, player: fieldState.player });
          const contactMob = combatRuntime.playerHit.protectionRemainingMs === 0
            ? mobContactAtPlayer(mobPool, fieldState.player)
            : null;
          if (contactMob !== null) {
            const contact = applyMobContactToPlayer(combatRuntime, contactMob, movementState);
            if (contact.accepted && contact.movementState) {
              movementState = contact.movementState;
              fieldState = applyMovementToFieldState(fieldState, movementState);
              stepCombatRuntime(combatRuntime, 0, { mobPool, player: fieldState.player });
            }
          }
          try {
            globalThis.console?.warn?.(
              `[adventure-map] ${plan.diagnostic.code}`,
              Object.freeze({
                discardedTicks: plan.diagnostic.discardedTicks,
                totalDiscardedTicks: schedulerDiscardedTicks,
              }),
            );
          } catch {
            // Diagnostics are best-effort and never become simulation fate.
          }
        }
        if (plan.ticksToRun > 0 || plan.diagnostic) publishSimulation();
      };

      const viewportSize = () => logicalViewport;

      const applySameMapPortalCommit = (commit) => {
        fieldState = commit.fieldState;
        movementState = commit.movementState;
        projectWorldPosition();
        projectPlayerDepth();
        projectCamera();
        projectHiddenPortals();
        syncAvatarOnActionChange();
      };

      const projectHiddenPortals = () => {
        if (!portalIndex?.entries || !fieldState?.player) return;
        const published = renderPublisher.published();
        const hiddenPortals = new Map(published.hiddenPortals);
        const nodes = [];
        for (const entry of portalIndex.entries) {
          if (entry.type !== 10 && entry.type !== 11) continue;
          const key = `portal:map${portalIndex.mapId}:${entry.sourceOrder}:visual`;
          if (!hiddenPortals.has(key)) continue;
          const visible = playerInPortalRevealBox(fieldState.player, entry) ? "true" : "false";
          if (hiddenPortals.get(key) === visible) continue;
          hiddenPortals.set(key, visible);
          nodes.push({ key, attrs: { set: { visible } } });
        }
        if (nodes.length > 0) {
          renderPublisher.update({ nodes }, { ...published, hiddenPortals });
        }
      };

      const cancelPortalPrepare = () => {
        if (portalPrepareAbort !== null) {
          portalPrepareAbort.abort();
          portalPrepareAbort = null;
        }
      };

      const applyCrossMapPortalCommit = (commit) => {
        // Build every value that can fail before replacing the live Render tree.
        // After replace succeeds, the remaining assignments are the atomic
        // authority commit and must not re-run projection or validation.
        const prepared = authorityAfterCrossMapReplace(commit);
        const nextMobPool = createMobPool(
          mobPlanFromFieldPlan(prepared.activePlan),
          prepared.sceneEpoch,
          combatRuntime.simulationTimeMs,
        );
        let renderRoot = prepared.renderRoot;
        const preparedPlayer = renderRoot.children.find((node) => node.key === PLAYER_WORLD_ITEM_KEY);
        if (!preparedPlayer) throw new TypeError("prepared player world item is missing");
        const preparedBody = combatRuntime.form !== null
          ? createMorphRenderNode(combatRuntime, prepared.fieldState)
          : cloneRenderSubtreeWithIdentity(normalAvatarTemplate, `player:adventure:normal:${combatRuntime.playerBodyInstance}`);
        const preparedBase = renderRoot.children.map((node) => node.key === PLAYER_WORLD_ITEM_KEY
          ? Object.freeze({ ...node, children: Object.freeze([preparedBody]) })
          : node);
        renderRoot = Object.freeze({
          ...renderRoot,
          children: unifiedWorldChildren(preparedBase, projectMobWorldNodes(nextMobPool)),
        });
        const decoratedCommit = Object.freeze({ ...commit, renderRoot });
        const next = authorityAfterCrossMapReplace(decoratedCommit);
        const nextRanks = new Map(renderRoot.children.map((child) => [child.key, child.attrs["stack-rank"]]));
        const nextAvatarNode = renderRoot.children
          .find((child) => child.key === PLAYER_WORLD_ITEM_KEY)
          ?.children?.[0] ?? null;
        const nextCameraX = decimalAttr(next.camera.cameraX);
        const nextCameraY = decimalAttr(next.camera.cameraY);
        const nextWorldX = decimalAttr(next.fieldState.player.worldX);
        const nextWorldY = decimalAttr(next.fieldState.player.worldY);
        const avatarAttrs = projectAvatarLocomotionAttrs(next.fieldState);
        const nextAvatarClip = findAvatarActionClip(nextAvatarNode, avatarAttrs.action);
        const nextAvatarDelay = nextAvatarClip === null
          ? null
          : nextClipBoundaryMs(nextAvatarClip, 0);
        const nextMovementIntent = movementIntentAfterPortal(heldButtons, false);
        const committedViewport = viewportSize();
        const nextPublished = {
          cameraX: nextCameraX,
          cameraY: nextCameraY,
          worldX: nextWorldX,
          worldY: nextWorldY,
          ranks: nextRanks,
          layer: next.fieldState.player.layer,
          platform: next.fieldState.player.zM,
          avatarAction: avatarAttrs.action,
          avatarFacing: avatarAttrs.facing,
          avatarElapsed: avatarAttrs["elapsed-ms"],
          avatarFrame: avatarAttrs["frame-index"],
          viewportWidth: committedViewport?.width ?? null,
          viewportHeight: committedViewport?.height ?? null,
          hiddenPortals: hiddenPortalVisibility(renderRoot.children),
        };

        applyCrossMapPortalRenderReplace(decoratedCommit, renderPublisher, nextPublished);

        activePlan = next.activePlan;
        projection = next.projection;
        footholdCollisionPlan = next.footholdCollisionPlan;
        ropeCollisionPlan = next.ropeCollisionPlan;
        movementConfig = next.movementConfig;
        portalIndex = next.portalIndex;
        fieldState = next.fieldState;
        movementState = next.movementState;
        sceneEpoch = next.sceneEpoch;
        sceneRootKey = next.sceneRootKey;
        mobPool = nextMobPool;
        retireCombatScene(combatRuntime, next.sceneEpoch);
        avatarNode = nextAvatarNode;
        avatarElapsedMs = 0;
        avatarClockLast = null;
        simAccumulatorMs = 0;
        movementIntent = nextMovementIntent;
        clearAvatarClock();
        if (nextAvatarDelay !== null) {
          avatarClockLast = Date.now();
          avatarClockHandle = globalThis.setTimeout(tickAvatarClock, nextAvatarDelay);
        }
        projectHiddenPortals();
      };

      const startCrossMapPortalPrepare = (cross) => {
        cancelPortalPrepare();
        fieldState = cross.fieldState;
        portalPrepareGeneration += 1;
        const generation = portalPrepareGeneration;
        const travelToken = cross.travelToken;
        const preparedSceneEpoch = sceneEpoch;
        const abortController = new AbortController();
        portalPrepareAbort = abortController;
        const onFrameAbort = () => abortController.abort();
        frame.signal.addEventListener("abort", onFrameAbort, { once: true });
        void (async () => {
          try {
            const prepared = await prepareCrossMapPortalCommit({
              scope,
              signal: abortController.signal,
              sourcePlan: activePlan,
              fieldState,
              movementState,
              sourcePortal: cross.sourcePortal,
              viewport: viewportSize(),
              travelToken,
              sceneEpoch,
            });
            if (closed || fatalCode !== null || frame.signal.aborted) return;
            if (!portalPrepareIsCurrent({
              generation,
              activeGeneration: portalPrepareGeneration,
              travelToken,
              preparedSceneEpoch,
              fieldState,
            })) return;
            if (!prepared.ok) {
              applySafely(() => {
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
              });
              return;
            }
            applySafely(() => {
              try {
                applyCrossMapPortalCommit(prepared.commit);
              } catch (cause) {
                // replace failed before the authority commit. Preserve the
                // current source-map movement state and only clear travel.
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
                throw cause;
              }
            }, ADVENTURE_FAILURE_CODES.portalSceneReplaceFailed);
          } catch (cause) {
            if (closed || fatalCode !== null || frame.signal.aborted) return;
            if (!portalPrepareIsCurrent({
              generation,
              activeGeneration: portalPrepareGeneration,
              travelToken,
              preparedSceneEpoch,
              fieldState,
            })) return;
            if (portalContentErrorCode(cause) === "CONTENT_CANCELLED" || abortController.signal.aborted) {
              applySafely(() => {
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
              });
              return;
            }
            applySafely(() => {
              fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
            });
          } finally {
            frame.signal.removeEventListener("abort", onFrameAbort);
            if (portalPrepareAbort === abortController) portalPrepareAbort = null;
          }
        })();
      };

      const tryPortalTravel = (upEdge) => {
        if (!upEdge) return false;
        const decision = evaluatePortalOnUpEdge({
          activePlan,
          portalIndex,
          fieldState,
          movementState,
          viewport: viewportSize(),
        });
        if (decision.type === "none") return false;
        if (decision.type === "same-map") {
          applySameMapPortalCommit(decision.commit);
          return true;
        }
        startCrossMapPortalPrepare(decision);
        return true;
      };

      const onWallClock = () => {
        if (closed || fatalCode !== null) return;
        const now = Date.now();
        const elapsed = wallClockLast === null ? WALL_CLOCK_POLL_MS : Math.max(0, now - wallClockLast);
        wallClockLast = now;
        applySafely(() => drainSimulation(elapsed), ADVENTURE_FAILURE_CODES.simulationFailed);
      };

      wallClockLast = Date.now();
      wallClockHandle = globalThis.setInterval(onWallClock, WALL_CLOCK_POLL_MS);

      unsubscribeViewport = scope.viewport.subscribe(
        () => applySafely(
          () => adoptLogicalViewport(logicalViewportFromScreen(scope.viewport.current)),
          ADVENTURE_FAILURE_CODES.viewportProjectionFailed,
        ),
      );
      const resolutionSubscription = await scope.events.subscribe(
        [VIEWPORT_RESOLUTION_CHANNEL],
        (event) => applySafely(
          () => adoptLogicalViewport(logicalViewportFromResolutionEvent(event)),
          ADVENTURE_FAILURE_CODES.viewportProjectionFailed,
        ),
      );
      closeResolutionEvents = () => resolutionSubscription?.close?.();

      consumer = createControlsConsumer(scope.presentationEvents, frame, {
        onState(state) {
          applySafely(() => {
            const down = Array.isArray(state?.down) ? state.down : [];
            heldButtons = [...down];
            const nextIntent = movementIntentFromHeldForState(down);
            if (nextIntent.jump && !movementIntent.jump) jumpLatch = true;
            movementIntent = nextIntent;
          });
        },
        onEvent(event) {
          applySafely(() => {
            if (isM8ControlDown(event)) {
              handleM8ControlEvent(combatRuntime, event, { mobPool, player: fieldState.player });
              publishM8Projection();
              syncAvatarOnActionChange();
              return;
            }
            const upEdge = controlsUpEdgeFromEvent(event);
            const portalConsumed = tryPortalTravel(upEdge);
            if (portalConsumed) {
              jumpLatch = false;
              movementIntent = movementIntentAfterPortal(heldButtons, true);
              return;
            }
            if (upEdge) {
              if (movementState.mode === "climb") {
                // Up is the climb axis while attached. The state publication
                // already carries it; do not reinterpret the matching event
                // as the jump edge and detach from the rope.
                jumpLatch = false;
              }
              // Up travels or grabs a rope. It is not the jump button.
              movementIntent = movementIntentFromHeldForState(heldButtons);
            }
          });
        },
      });

      syncAvatarOnActionChange();
      projectWorldPosition();
      projectCamera();
      projectHiddenPortals();

      await Promise.race([abortWait.promise, fatalPromise]);
      if (frame.signal.aborted) return cancelled();
      return failed({
        code: fatalCode ?? ADVENTURE_FAILURE_CODES.unexpectedExit,
        message: failureMessage(fatalCode ?? ADVENTURE_FAILURE_CODES.unexpectedExit, fatalCause),
      });
    } catch (cause) {
      if (frame.signal.aborted) return cancelled();
      return failed({
        code: ADVENTURE_FAILURE_CODES.initFailed,
        message: failureMessage("field scene initialization failed", cause),
      });
    } finally {
      closed = true;
      if (portalPrepareAbort !== null) {
        portalPrepareAbort.abort();
        portalPrepareAbort = null;
      }
      abortWait.dispose();
      if (wallClockHandle !== null) globalThis.clearInterval(wallClockHandle);
      wallClockHandle = null;
      consumer?.close();
      unsubscribeViewport?.();
      closeResolutionEvents();
      if (avatarClockHandle !== null) globalThis.clearTimeout(avatarClockHandle);
      avatarClockHandle = null;
      domain?.close();
    }
  },
}));
