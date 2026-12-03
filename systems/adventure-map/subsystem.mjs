import { createMapSession, MAP_SESSION_DEFAULT_CONFIG } from "./map-session.mjs";
import { planCrossMapPortalCommit } from "./portal-transaction.mjs";
import { stableChildren } from "./world-rank-plan.mjs";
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
  prepareCrossMapPortalCommit,
} from "./portal-runtime-bridge.mjs";
import {
  findAvatarActionClip,
  PLAYER_AVATAR_KEY,
  PLAYER_WORLD_ITEM_KEY,
  projectAvatarLocomotionAttrs,
  projectPlayerWorldAttrs,
  withLiveWorldPlacement,
} from "./avatar-locomotion.mjs";
import {
  admitSkill,
  SKILL_BY_BUTTON,
  advancePresentation,
  applyAdmission,
  createPresentationState,
  crossMapBodyRoot,
  displayedBodyAction,
  effectRenderNode,
  loadSkillPresentationPlan,
  skillResourcesRenderNode,
  markPresentationBodyReady,
  markTransformEffectReady,
  morphRenderNode,
  presentationPhase,
  rekeyAvatarNode,
  scaledMovementConfig,
  tickMorph,
} from "./skill-presentation.mjs";
import { BODY_READY_CHANNEL, BODY_READY_EVENT, EFFECT_READY_CHANNEL, EFFECT_READY_EVENT, EFFECT_FAILED_EVENT } from "../../components/ms-avatar/src/body-presentation.mjs";
import { projectBackCameraUpdates } from "./back-view-projection.mjs";
import { projectObjFlowCameraUpdates } from "./obj-flow-view-projection.mjs";
import { applyProjectionPatches } from "./render-node-patches.mjs";
import { projectViewportRelayoutUpdates } from "./viewport-view-projection.mjs";
import { assertViewportRelayoutEnvelope } from "../../components/ms-map-adapter/src/viewport-envelope.mjs";
import {
  logicalViewportFromResolutionEvent,
  logicalViewportFromScreen,
  VIEWPORT_RESOLUTION_CHANNEL,
  wrapSceneWithViewportFrame,
} from "./viewport-frame.mjs";
import { movementIntentDuringSkillBody, movementIntentFromHeld } from "./movement-intent.mjs";
import {
  applyCrossMapPortalRenderReplace,
  authorityAfterCrossMapReplace,
} from "./portal-cross-map-commit.mjs";
import { applyMovementToFieldState, BUSINESS_TICK_MS } from "./movement-sim.mjs";
import {
  createMovementStateForMap,
  stepMovementForMap,
} from "./movement-step.mjs";
import { validateFootholdCollisionPlan } from "./foothold-collision-plan.mjs";
import { validateRopeCollisionPlan } from "./rope-collision-plan.mjs";
import { planSchedulerDrain } from "./simulation-scheduler.mjs";
import { validateMovementConfig } from "./movement-config.mjs";
import {
  playerStackRankPlan,
  projectInitialMovementRoot,
  projectPlayerDepthUpdate,
} from "./movement-render-projection.mjs";
import { applyCameraToFieldState } from "./camera-state.mjs";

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
    let fatalCause;
    let resolveFatal = null;
    const fatalPromise = new Promise((resolve) => { resolveFatal = resolve; });
    const applySafely = (work, code = ADVENTURE_FAILURE_CODES.inputProjectionFailed) => {
      if (closed || fatalCode !== null) return;
      try {
        work();
      } catch (cause) {
        fatalCode = code;
        fatalCause = cause;
        resolveFatal();
      }
    };

    let domain = null;
    let skillResourceDomain = null;
    let unsubscribeViewport = null;
    let consumer = null;
    let activePlan = null;
    let mapSession = null;
    let portalIndex = null;
    let sceneEpoch = 0;
    let sceneRootKey = FIELD_SCENE_ROOT_KEY;
    let portalPrepareGeneration = 0;
    let portalPrepareAbort = null;
    let heldButtons = [];
    let activeRenderChildren = null;
    let projection = null;
    let fieldState = null;
    let movementState = null;
    let footholdCollisionPlan = null;
    let ropeCollisionPlan = null;
    let movementConfig = null;
    let cameraX = null;
    let cameraY = null;
    let projectedWorldX = null;
    let projectedWorldY = null;
    let movementIntent = movementIntentFromHeld([]);
    let jumpLatch = false;
      let avatarAction = null;
      let avatarFacing = null;
      let avatarElapsedMs = 0;
      let avatarProjectedElapsed = "0";
      let avatarProjectedFrame = "0";
      let avatarProjectedOpacity = "255";
      let presentation = createPresentationState(0);
      let skillPlan = null;
      let avatarTemplate = null;
    let avatarNode = null;
    let simAccumulatorMs = 0;
    let wallClockHandle = null;
    let wallClockLast = null;
    let currentRanks = null;
    let currentRankCapacity = 4;
    let projectedControllerFlag = false;
    let projectedLayer = null;
    let projectedPlatform = null;
      let schedulerDiscardedTicks = 0;
      let hiddenPortalShown = new Map();
    let projectedViewportWidth = null;
    let projectedViewportHeight = null;
    let logicalViewport = logicalViewportFromScreen(scope.viewport.current);
    let closeResolutionEvents = () => {};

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
      cameraX = decimalAttr(cam0.cameraX);
      cameraY = decimalAttr(cam0.cameraY);
      if (logicalViewport) {
        projectedViewportWidth = logicalViewport.width;
        projectedViewportHeight = logicalViewport.height;
      }
      projectedWorldX = decimalAttr(fieldState.player.worldX);
      projectedWorldY = decimalAttr(fieldState.player.worldY);

      let renderRoot = projectInitialMovementRoot(projection.root, fieldState, cam0);
      let initialMapCandidate = null;
      if (activePlan.mobPlan) {
        mapSession = createMapSession(frame.params?.mapStateCache ?? MAP_SESSION_DEFAULT_CONFIG);
        initialMapCandidate = mapSession.prepare(activePlan, renderRoot, fieldState.player, sceneEpoch, performance.now());
        renderRoot = initialMapCandidate.renderRoot;
      }
      activeRenderChildren = renderRoot.children;
      currentRanks = new Map(renderRoot.children.map((child) => [child.key, child.attrs["stack-rank"]]));
      projectedLayer = fieldState.player.layer;
      projectedPlatform = fieldState.player.zM;
      projectedControllerFlag = Boolean(fieldState.player.controllerFlag);

      avatarNode = renderRoot.children
        .find((child) => child.key === ADVENTURE_PLAYER_NODE_KEY)
        ?.children?.[0] ?? null;
      avatarTemplate = avatarNode;
      presentation = createPresentationState(sceneEpoch);
      presentation.activeBody = { kind: "avatar", morphId: null, key: avatarNode?.key ?? PLAYER_AVATAR_KEY };
      if (typeof (scope.content ?? scope).group === "function") {
        try {
          skillPlan = await loadSkillPresentationPlan(scope.content ?? scope, frame.signal);
        } catch (error) {
          if (frame.signal.aborted) return cancelled();
          skillPlan = null;
        }
      }
      const avatarAttrs = projectAvatarLocomotionAttrs(fieldState);
      avatarFacing = avatarAttrs.facing;
      avatarAction = avatarAttrs.action;
      avatarProjectedElapsed = avatarAttrs["elapsed-ms"];
      avatarProjectedFrame = avatarAttrs["frame-index"];

      // Keep prepared resources alive across body/effect replacement and portal travel.
      // A separate, unchanged domain keeps the manifest out of moving field snapshots.
      if (skillPlan) skillResourceDomain = scope.createRenderDomain({
        zIndex: 0, roots: [skillResourcesRenderNode(skillPlan)],
      });
      // Publish preparation before its consuming scene, including a fully warm cache.
      domain = scope.createRenderDomain({
        zIndex: 0,
        roots: [wrapSceneWithViewportFrame(renderRoot)],
      });

      if (initialMapCandidate) mapSession.publish(initialMapCandidate, () => {});

      // A moving body, its effects and the camera describe one presentation
      // sample. Submit their attribute changes together so they cannot queue
      // separate full-scene projections ahead of resource/decode completions.
      let projectionBatch = null;
      const flushProjectionBatch = () => {
        if (!projectionBatch?.length) return;
        const byKey = new Map();
        for (const node of projectionBatch) {
          const previous = byKey.get(node.key);
          byKey.set(node.key, { key: node.key, attrs: { set: { ...previous?.attrs?.set, ...node.attrs?.set } },
            ...(previous?.data || node.data ? { data: { set: { ...previous?.data?.set, ...node.data?.set } } } : {}) });
        }
        projectionBatch.length = 0;
        domain.update({ nodes: [...byKey.values()] });
      };
      const updateProjection = (nodes) => {
        if (projectionBatch) projectionBatch.push(...nodes);
        else domain.update({ nodes });
      };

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
        const viewportChanged = width !== projectedViewportWidth || height !== projectedViewportHeight;
        const cameraProjection = applyCameraToFieldState(fieldState, size, activePlan);
        fieldState = cameraProjection.fieldState;
        const cam = cameraProjection.camera;
        const nextX = decimalAttr(cam.cameraX);
        const nextY = decimalAttr(cam.cameraY);
        const nodes = [];
        const sceneChanged = diffAttrs({ "camera-x": nextX, "camera-y": nextY }, { "camera-x": cameraX, "camera-y": cameraY }, ["camera-x", "camera-y"]);
        if (Object.keys(sceneChanged).length > 0) {
          nodes.push({ key: sceneRootKey, attrs: { set: sceneChanged } });
          cameraX = nextX;
          cameraY = nextY;
        }
        let relayoutChildren = activeRenderChildren;
        if (viewportChanged) {
          const relayoutNodes = projectViewportRelayoutUpdates(activeRenderChildren, size, cam);
          for (const node of relayoutNodes) nodes.push(node);
          if (relayoutNodes.length > 0) {
            relayoutChildren = applyProjectionPatches(activeRenderChildren, relayoutNodes);
          }
          projectedViewportWidth = width;
          projectedViewportHeight = height;
        }
        const backNodes = projectBackCameraUpdates(relayoutChildren, cam);
        for (const node of backNodes) nodes.push(node);
        const objFlowNodes = projectObjFlowCameraUpdates(relayoutChildren, cam);
        for (const node of objFlowNodes) nodes.push(node);
        const attrOnlyPatches = [...backNodes, ...objFlowNodes];
        if (attrOnlyPatches.length > 0) {
          activeRenderChildren = applyProjectionPatches(relayoutChildren, attrOnlyPatches);
        } else if (relayoutChildren !== activeRenderChildren) {
          activeRenderChildren = relayoutChildren;
        }
        if (nodes.length === 0) return;
        updateProjection(nodes);
      };

      const projectWorldPosition = () => {
        const next = projectPlayerWorldAttrs(fieldState.player);
        const worldItem = activeRenderChildren.find((child) => child.key === PLAYER_WORLD_ITEM_KEY);
        if (worldItem
          && (worldItem.attrs["world-x"] !== next["world-x"] || worldItem.attrs["world-y"] !== next["world-y"])) {
          activeRenderChildren = applyProjectionPatches(activeRenderChildren, [{
            key: PLAYER_WORLD_ITEM_KEY,
            attrs: { set: next },
          }]);
        }
        const changed = diffAttrs(next, { "world-x": projectedWorldX, "world-y": projectedWorldY }, ["world-x", "world-y"]);
        if (Object.keys(changed).length === 0) return;
        updateProjection([{ key: PLAYER_WORLD_ITEM_KEY, attrs: { set: changed } }]);
        projectedWorldX = next["world-x"];
        projectedWorldY = next["world-y"];
      };

      const projectPlayerDepth = () => {
        if (mapSession) {
          const effects = activeRenderChildren.filter((n) => n.tag === "ms-effect").map((n) => ({ key: n.key,
            relation: presentation.effects.find((e) => e.key === n.key)?.relation ?? "after", orderSerial: Number(n.key.match(/:fx(\d+)$/u)?.[1]) }));
          const nodes = mapSession.project(fieldState.player, effects);
          if (nodes.length) { updateProjection(nodes); activeRenderChildren = applyProjectionPatches(activeRenderChildren, nodes); }
          currentRanks = new Map(Object.entries(mapSession.active.ranks.ranks));
          currentRankCapacity = mapSession.active.ranks.capacity;
          return;
        }
        if (fieldState.player.layer === projectedLayer
          && fieldState.player.zM === projectedPlatform
          && Boolean(fieldState.player.controllerFlag) === projectedControllerFlag) return;
        const effectChildren = activeRenderChildren.filter((child) => child.tag === "ms-effect");
        const depth = projectPlayerDepthUpdate(
          activeRenderChildren,
          fieldState.player,
          currentRanks,
          effectChildren.map((child) => ({ key: child.key,
            relation: presentation.effects.find((effect) => effect.key === child.key)?.relation ?? "after",
            orderSerial: Number(child.key.match(/:fx(\d+)$/u)?.[1]) })),
          currentRankCapacity,
        );
        if (depth.nodes.length > 0) updateProjection(depth.nodes);
        currentRanks = depth.nextRanks;
        currentRankCapacity = depth.capacity;
        projectedLayer = fieldState.player.layer;
        projectedPlatform = fieldState.player.zM;
        projectedControllerFlag = Boolean(fieldState.player.controllerFlag);
      };

      const publishPresentation = () => {
        const locomotionAttrs = projectAvatarLocomotionAttrs(fieldState, {
          clip: findAvatarActionClip(avatarTemplate, projectAvatarLocomotionAttrs(fieldState).action),
          elapsedMs: presentation.activeCast?.body ? 0 : presentation.locomotionElapsedMs,
        });
        const phase = presentationPhase(presentation, {
          locomotion: fieldState.player.locomotion,
          avatarAction: locomotionAttrs.action,
          avatarClip: presentation.activeCast?.body?.clip ?? findAvatarActionClip(avatarTemplate, locomotionAttrs.action),
          plan: skillPlan,
        });
        const bodyFacing = phase.facing ?? locomotionAttrs.facing;
        const worldItem = activeRenderChildren.find((child) => child.key === PLAYER_WORLD_ITEM_KEY);
        const currentBody = worldItem?.children?.[0] ?? null;
        const currentEffects = activeRenderChildren.filter((child) => child.tag === "ms-effect");
        const structural = currentBody?.key !== presentation.activeBody.key
          || currentEffects.map((effect) => effect.key).sort().join() !== phase.effects.map((effect) => effect.key).sort().join();
        if (structural) {
          const restored = rekeyAvatarNode(avatarTemplate, presentation.activeBody.key);
          const body = presentation.activeBody.kind === "morph"
            ? morphRenderNode({
              key: presentation.activeBody.key,
              action: phase.action,
              facing: bodyFacing,
              timing: phase.timing,
              actions: skillPlan.morph.actions,
              sceneEpoch: presentation.sceneEpoch,
              opacity: phase.opacity,
            })
            : {
              ...restored,
              attrs: {
                ...restored.attrs,
                action: phase.action ?? restored.attrs.action,
                facing: bodyFacing,
                opacity: phase.opacity,
                "frame-index": phase.timing["frame-index"],
                "elapsed-ms": phase.timing["elapsed-ms"],
              },
              data: {
                ...restored.data,
                presentation: { sceneEpoch: presentation.sceneEpoch, bodyKey: restored.key },
              },
            };
          const placed = withLiveWorldPlacement(worldItem, fieldState.player);
          projectedWorldX = placed.attrs["world-x"];
          projectedWorldY = placed.attrs["world-y"];
          const withBody = {
            ...placed,
            data: {
              ...placed.data,
              presentation: { sceneEpoch: presentation.sceneEpoch, bodyKey: body.key },
            },
            children: [body],
          };
          const withoutEffect = activeRenderChildren.filter((child) => child.key !== PLAYER_WORLD_ITEM_KEY && child.tag !== "ms-effect");
          const effects = phase.effects.map((effect) => effectRenderNode({
              key: effect.key,
              worldX: fieldState.player.worldX,
              worldY: fieldState.player.worldY,
              rank: "1",
              facing: effect.facing ?? locomotionAttrs.facing,
              timing: effect.timing,
              clip: effect.clip,
              presentation: effect.presentation,
              visible: effect.visible ?? true,
            }));
          const assembled = [...withoutEffect, withBody, ...effects];
          const ranked = mapSession ? mapSession.rank(assembled, fieldState.player, phase.effects)
            : playerStackRankPlan(assembled, fieldState.player, phase.effects, currentRankCapacity);
          const byKey = new Map(assembled.map((child) => [child.key, child]));
          const rankedChildren = ranked.map(({ key, rank }) => {
            const child = byKey.get(key);
            return { ...child, attrs: { ...child.attrs, "stack-rank": rank } };
          });
          const previousKeys = new Set(activeRenderChildren.map((child) => child.key));
          const children = stableChildren(activeRenderChildren, new Map(rankedChildren.map((child) => [child.key, child])),
            assembled.filter((child) => !previousKeys.has(child.key)).map((child) => child.key));
          const scene = {
            ...projection.root,
            key: sceneRootKey,
            attrs: { ...projection.root.attrs, "camera-x": cameraX, "camera-y": cameraY },
            children,
          };
          flushProjectionBatch();
          domain.replace({ zIndex: 0, roots: [wrapSceneWithViewportFrame(scene)] });
          activeRenderChildren = children;
          currentRankCapacity = ranked.capacity;
          currentRanks = new Map(children.map((child) => [child.key, child.attrs["stack-rank"]]));
          avatarNode = body;
        }
        const bodyKey = presentation.activeBody.key;
        const timing = phase.timing;
        const action = displayedBodyAction({
          kind: presentation.activeBody.kind,
          locomotion: fieldState.player.locomotion,
          ropeLadder: false,
          avatarAction: locomotionAttrs.action,
          skillAction: presentation.activeCast?.body?.action ?? null,
        });
        const changed = diffAttrs({
          action,
          opacity: phase.opacity,
          facing: bodyFacing,
          "frame-index": timing["frame-index"],
          "elapsed-ms": timing["elapsed-ms"],
        }, {
          action: avatarAction,
          opacity: avatarProjectedOpacity,
          facing: avatarFacing,
          "frame-index": avatarProjectedFrame,
          "elapsed-ms": avatarProjectedElapsed,
        }, ["action", "facing", "frame-index", "elapsed-ms", "opacity"]);
        avatarProjectedOpacity = phase.opacity;
        avatarAction = action;
        avatarFacing = bodyFacing;
        avatarProjectedFrame = timing["frame-index"];
        avatarProjectedElapsed = timing["elapsed-ms"];
        avatarElapsedMs = presentation.activeCast?.body ? presentation.activeCast.elapsedMs : presentation.locomotionElapsedMs;
        const presentationUpdates = [];
        if (!structural && Object.keys(changed).length > 0) {
          presentationUpdates.push({ key: bodyKey, attrs: { set: changed } });
        }
        if (!structural) for (const effect of phase.effects) {
          presentationUpdates.push({
            key: effect.key,
            attrs: {
              set: {
                "world-x": String(fieldState.player.worldX),
                "world-y": String(fieldState.player.worldY),
                facing: effect.facing ?? locomotionAttrs.facing,
                visible: String(effect.visible ?? true),
                "frame-index": effect.timing["frame-index"],
                "elapsed-ms": effect.timing["elapsed-ms"],
              },
            },
          });
        }
        if (presentationUpdates.length > 0) updateProjection(presentationUpdates);
      };

      const syncAvatarOnActionChange = () => {
        publishPresentation();
      };

      const runSimulationTicks = (count) => {
        let poseAction = avatarAction;
        for (let index = 0; index < count; index += 1) {
          const sequenceActive = presentation.activeCast != null;
          if (sequenceActive) jumpLatch = false;
          const jumpPressed = sequenceActive ? false : jumpLatch;
          if (jumpPressed) jumpLatch = false;
          const intent = sequenceActive ? movementIntentDuringSkillBody(movementIntent, presentation.activeCast.facing) : movementIntent;
          const previousMode = movementState.mode;
          const previousY = movementState.worldY;
          const stepConfig = scaledMovementConfig(movementConfig, presentation);
          movementState = stepMovementForMap(
            movementState,
            intent,
            footholdCollisionPlan,
            ropeCollisionPlan,
            stepConfig,
            activePlan.mapEnvironment,
            {
              jumpPressed: jumpPressed && !intent.down,
              jumpHeld: intent.jump === true,
              dropPressed: jumpPressed && intent.down === true,
              portalEntries: portalIndex?.entries,
              fieldLimit: activePlan.mapEnvironment?.fieldLimit ?? 0,
            },
          );
          fieldState = applyMovementToFieldState(fieldState, movementState);
          mapSession?.tick();
          const locomotionName = displayedBodyAction({
            kind: presentation.activeBody.kind,
            locomotion: fieldState.player.locomotion,
            ropeLadder: false,
            avatarAction: projectAvatarLocomotionAttrs(fieldState).action,
            skillAction: null,
          });
          if (presentation.activeCast == null && locomotionName !== poseAction) {
            presentation.locomotionElapsedMs = 0;
            poseAction = locomotionName;
          }
          const climbing = movementState.mode === "climb" && presentation.activeCast == null;
          if (climbing) {
            advancePresentation(presentation, {
              deltaMs: BUSINESS_TICK_MS,
              climbStepMs: previousMode === "climb" && movementState.worldY !== previousY ? BUSINESS_TICK_MS : 0,
              climbing: true,
            });
          } else {
            advancePresentation(presentation, { deltaMs: BUSINESS_TICK_MS, climbing: false });
          }
          tickMorph(presentation, BUSINESS_TICK_MS, {
            plan: skillPlan, locomotion: fieldState.player.locomotion,
            facing: projectAvatarLocomotionAttrs(fieldState).facing,
          });
          if (!presentation.activeCast?.body) poseAction = locomotionName;
        }
        projectionBatch = [];
        try {
          projectWorldPosition();
          projectPlayerDepth();
          projectCamera();
          projectHiddenPortals();
          publishPresentation();
          flushProjectionBatch();
        } finally {
          projectionBatch = null;
        }
      };

      const drainSimulation = (elapsedMs) => {
        const plan = planSchedulerDrain(elapsedMs, simAccumulatorMs);
        simAccumulatorMs = plan.nextAccumulatorMs;
        if (plan.diagnostic) {
          schedulerDiscardedTicks += plan.diagnostic.discardedTicks;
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
        if (plan.ticksToRun > 0) runSimulationTicks(plan.ticksToRun);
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

      const rebindHiddenPortals = (children) => {
        hiddenPortalShown = new Map();
        for (const child of children ?? []) {
          if (child?.data?.phase === "sequence") {
            hiddenPortalShown.set(child.key, child.attrs?.visible ?? "false");
          }
        }
      };

      const projectHiddenPortals = () => {
        if (!portalIndex?.entries || !fieldState?.player) return;
        const nodes = [];
        for (const entry of portalIndex.entries) {
          if (entry.type !== 10 && entry.type !== 11) continue;
          const key = `portal:map${portalIndex.mapId}:${entry.sourceOrder}:visual${sceneEpoch ? `:e${sceneEpoch}` : ""}`;
          if (!hiddenPortalShown.has(key)) continue;
          const visible = playerInPortalRevealBox(fieldState.player, entry) ? "true" : "false";
          if (hiddenPortalShown.get(key) === visible) continue;
          hiddenPortalShown.set(key, visible);
          nodes.push({ key, attrs: { set: { visible } } });
        }
        if (nodes.length > 0) updateProjection(nodes);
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
        // A morph removes the plan avatar key. The next map must not insert it again.
        const retargetedRoot = crossMapBodyRoot(
          commit.renderRoot,
          presentation.activeBody?.key ?? null,
          commit.sceneEpoch,
        );
        const mapCandidate = mapSession?.prepare(commit.activePlan, retargetedRoot, commit.fieldState.player, commit.sceneEpoch, performance.now());
        const targetRoot = mapCandidate?.renderRoot ?? retargetedRoot;
        const applied = { ...commit, renderRoot: targetRoot };
        const next = authorityAfterCrossMapReplace(applied);
        const renderRoot = next.renderRoot;
        const nextRanks = new Map(renderRoot.children.map((child) => [child.key, child.attrs["stack-rank"]]));
        const nextAvatarNode = renderRoot.children
          .find((child) => child.key === PLAYER_WORLD_ITEM_KEY)
          ?.children?.[0] ?? null;
        const nextCameraX = decimalAttr(next.camera.cameraX);
        const nextCameraY = decimalAttr(next.camera.cameraY);
        const nextWorldX = decimalAttr(next.fieldState.player.worldX);
        const nextWorldY = decimalAttr(next.fieldState.player.worldY);
        const avatarAttrs = projectAvatarLocomotionAttrs(next.fieldState);
        const nextMovementIntent = movementIntentAfterPortal(heldButtons, false);

        const nextPresentation = createPresentationState(next.sceneEpoch);
        nextPresentation.activeBody = { kind: "avatar", morphId: null, key: nextAvatarNode?.key ?? PLAYER_AVATAR_KEY };
        const nextHiddenPortals = new Map(renderRoot.children.filter((child) => child?.data?.phase === "sequence")
          .map((child) => [child.key, child.attrs?.visible ?? "false"]));
        const committedViewport = viewportSize();
        if (mapCandidate) mapSession.publish(mapCandidate, () => applyCrossMapPortalRenderReplace(applied, domain));
        else applyCrossMapPortalRenderReplace(applied, domain);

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
        activeRenderChildren = next.activeRenderChildren;
        hiddenPortalShown = nextHiddenPortals;
        if (committedViewport && typeof committedViewport === "object") {
          projectedViewportWidth = committedViewport.width;
          projectedViewportHeight = committedViewport.height;
        } else {
          projectedViewportWidth = null;
          projectedViewportHeight = null;
        }
        currentRanks = nextRanks;
        currentRankCapacity = mapSession?.active.ranks.capacity ?? 4;
        projectedLayer = fieldState.player.layer;
        projectedPlatform = fieldState.player.zM;
        projectedControllerFlag = Boolean(fieldState.player.controllerFlag);
        avatarNode = nextAvatarNode;
        cameraX = nextCameraX;
        cameraY = nextCameraY;
        projectedWorldX = nextWorldX;
        projectedWorldY = nextWorldY;
        avatarFacing = avatarAttrs.facing;
        avatarAction = avatarAttrs.action;
        avatarProjectedElapsed = avatarAttrs["elapsed-ms"];
        avatarProjectedFrame = avatarAttrs["frame-index"];
        avatarElapsedMs = 0;
        presentation = nextPresentation;
        avatarTemplate = nextAvatarNode ?? avatarTemplate;
        simAccumulatorMs = 0;
        movementIntent = nextMovementIntent;
      };

      const startCrossMapPortalPrepare = (cross) => {
        cancelPortalPrepare();
        fieldState = cross.fieldState;
        portalPrepareGeneration += 1;
        const generation = portalPrepareGeneration;
        const travelToken = cross.travelToken;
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
              deferCommit: true, prepareGeneration: generation,
              sourceInstanceGeneration: mapSession?.active.runtime.instanceGeneration ?? null,
            });
            if (closed || fatalCode !== null || frame.signal.aborted) return;
            if (generation !== portalPrepareGeneration) return;
            if (travelToken !== fieldState.portalTravel?.activeToken) return;
            if (!prepared.ok) {
              applySafely(() => {
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState, prepared.code);
              });
              return;
            }
            applySafely(() => {
              try {
                const ticket = prepared.ticket;
                if (ticket.sourceMapId !== activePlan.mapId || ticket.prepareGeneration !== generation
                  || ticket.sourceInstanceGeneration !== (mapSession?.active.runtime.instanceGeneration ?? null)) return;
                onWallClock();
                if (fatalCode !== null) return;
                const commit = planCrossMapPortalCommit({ sourcePlan: activePlan, targetPlan: ticket.targetPlan,
                  fieldState, movementState, sourcePortal: ticket.sourcePortal, targetPortal: ticket.targetPortal,
                  viewport: viewportSize(), travelToken, nextSceneEpoch: mapSession ? mapSession.nextEpoch() : sceneEpoch + 1 });
                applyCrossMapPortalCommit(commit);
              } catch (cause) {
                // replace failed before the authority commit. Preserve the
                // current source-map movement state and only clear travel.
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
                throw cause;
              }
            }, ADVENTURE_FAILURE_CODES.portalSceneReplaceFailed);
          } catch (cause) {
            if (closed || fatalCode !== null || frame.signal.aborted) return;
            if (generation !== portalPrepareGeneration) return;
            if (travelToken !== fieldState.portalTravel?.activeToken) return;
            if (portalContentErrorCode(cause) === "CONTENT_CANCELLED" || abortController.signal.aborted) {
              applySafely(() => {
                fieldState = idlePortalTravelAfterFailedPrepare(fieldState);
              });
              return;
            }
            applySafely(() => { throw cause; }, ADVENTURE_FAILURE_CODES.portalSceneReplaceFailed);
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
        const now = performance.now();
        const elapsed = wallClockLast === null ? WALL_CLOCK_POLL_MS : Math.max(0, now - wallClockLast);
        wallClockLast = now;
        applySafely(() => { drainSimulation(elapsed); mapSession?.cleanup(now); }, ADVENTURE_FAILURE_CODES.simulationFailed);
      };

      wallClockLast = performance.now();
      wallClockHandle = globalThis.setInterval(onWallClock, WALL_CLOCK_POLL_MS);

      unsubscribeViewport = scope.viewport.subscribe(
        () => applySafely(
          () => adoptLogicalViewport(logicalViewportFromScreen(scope.viewport.current)),
          ADVENTURE_FAILURE_CODES.viewportProjectionFailed,
        ),
      );
      const resolutionSubscription = await scope.events.subscribe(
        [VIEWPORT_RESOLUTION_CHANNEL, BODY_READY_CHANNEL, EFFECT_READY_CHANNEL],
        (event) => applySafely(
          () => {
            if (event.channel === EFFECT_READY_CHANNEL && [EFFECT_READY_EVENT, EFFECT_FAILED_EVENT].includes(event.type)) {
              const binding = event.payload?.data;
              if (event.payload?.targetKey === binding?.effectKey) markTransformEffectReady(presentation, binding, event.type === EFFECT_FAILED_EVENT);
              return;
            }
            if (event.channel === BODY_READY_CHANNEL && event.type === BODY_READY_EVENT) {
              const binding = event.payload?.data;
              if (event.payload?.targetKey === binding?.bodyKey) markPresentationBodyReady(presentation, binding);
              return;
            }
            adoptLogicalViewport(logicalViewportFromResolutionEvent(event));
          },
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
            if (event?.action === "down" && event.repeat !== true && SKILL_BY_BUTTON[event.button]) {
              // Settle elapsed ticks before admission, not after the next key.
              onWallClock();
              if (closed || fatalCode !== null) return;
              const admission = admitSkill(presentation, {
                button: event.button,
                repeat: false,
                locomotion: fieldState.player.locomotion,
                plan: skillPlan,
                facing: projectAvatarLocomotionAttrs(fieldState).facing,
                fieldLimit: activePlan.mapEnvironment?.fieldLimit ?? 0,
              });
              if (admission.accepted) {
                applyAdmission(presentation, admission, skillPlan, {
                  locomotion: fieldState.player.locomotion,
                  facing: projectAvatarLocomotionAttrs(fieldState).facing,
                });
                publishPresentation();
                return;
              }
            }
            if (presentation.activeCast) return;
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
      rebindHiddenPortals(renderRoot.children);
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
      domain?.close();
      skillResourceDomain?.close();
      mapSession?.close(performance.now());
    }
  },
}));
