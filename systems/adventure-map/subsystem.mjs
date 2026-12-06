import { createContactRuntime, contactMobPositions, contactBodySelection, prepareContactVisuals } from "./contact-runtime.mjs";
import { createDamageNumberProjection } from "./damage-number-projection.mjs";
import { createScenePresentationGate, sceneEventFromOwnerPublication } from "./scene-presentation-gate.mjs";
import { SCENE_PRESENTATION_CHANNEL } from "../../components/ms-viewport/src/scene-presentation-contract.mjs";
import { createMapSession, MAP_SESSION_DEFAULT_CONFIG } from "./map-session.mjs";
import { planCrossMapPortalCommit } from "./portal-transaction.mjs";
import { stableChildren } from "./world-rank-plan.mjs";
import { loadPlayerAttackContentPlan } from "./player-attack-content-plan.mjs";
import { createPlayerAttackRuntime, admitPlayerAttack, cancelPlayerAttackRuntime, stepPlayerAttackRuntime } from "./player-attack-runtime.mjs";
import { createAttackFeedbackProjection, withAttackResources } from "./attack-feedback-projection.mjs";
import { createMapCombatRuntime, nextCombatContext } from './map-combat-runtime.mjs';
import { createMobOrdinaryFeedbackProjection } from './mob-ordinary-feedback-projection.mjs';
import { loadMobOrdinaryAttackPlan } from './mob-ordinary-attack-plan.mjs';
import { playerDynamicOrderKey } from './world-depth-plan.mjs';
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
import { createAutomaticPortalGate } from "./portal-automatic.mjs";
import {
  bootstrapPortalState,
  contentErrorCode as portalContentErrorCode,
  evaluatePortalOnUpEdge,
  evaluatePortalCandidate,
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
  PortalRenderPublicationError,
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
    const sceneGate = createScenePresentationGate();
    let sceneListener = null;
    let contactRuntime = null, contactVisuals = null, numberProjection = null;
    let attackContent = null, attackOwner = null, attackProjection = null, eventSequence = 0;
    let combatOwner = null, ordinaryProjection = null, ordinaryPlan = null;
    const playerSessionToken = globalThis.crypto.randomUUID();
    let skillResourceDomain = null;
    let unsubscribeViewport = null;
    let consumer = null;
    let activePlan = null;
    let mapSession = null;
    let portalIndex = null;
    const automaticPortalGate = createAutomaticPortalGate();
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
        initialMapCandidate = mapSession.prepare(activePlan, renderRoot, fieldState.player, sceneEpoch, performance.now(), undefined,
          activePlan.mobPlan.formatVersion===4 ? {playerId:PLAYER_WORLD_ITEM_KEY,playerSessionToken,sceneEpoch,contextRevision:0}:undefined);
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
          skillPlan = await loadSkillPresentationPlan(scope.content ?? scope, frame.signal, { includeDamageGlyphs: true });
        } catch (error) {
          if (frame.signal.aborted) return cancelled();
          throw error;
        }
      }
      const avatarAttrs = projectAvatarLocomotionAttrs(fieldState);
      avatarFacing = avatarAttrs.facing;
      avatarAction = avatarAttrs.action;
      avatarProjectedElapsed = avatarAttrs["elapsed-ms"];
      avatarProjectedFrame = avatarAttrs["frame-index"];
      contactRuntime = createContactRuntime({sceneEpoch});
      contactVisuals = prepareContactVisuals(avatarTemplate,skillPlan);
      numberProjection = createDamageNumberProjection(skillPlan.damageGlyphs);
      if (initialMapCandidate) {
        const v4=activePlan.mobPlan.formatVersion===4;
        attackContent = await loadPlayerAttackContentPlan(scope.content ?? scope, frame.signal, v4?2:1);
        if(v4){
          ordinaryPlan=await loadMobOrdinaryAttackPlan(scope.content??scope,frame.signal);
          if(ordinaryPlan.compatibilityStamp!==activePlan.mobPlan.ordinaryContentStamp)throw new TypeError('foreign ordinary content stamp');
          contactRuntime.close();
          combatOwner=createMapCombatRuntime(mapSession,initialMapCandidate.next.runtime,{contentPlan:attackContent,eventSequence});
          contactRuntime=combatOwner;attackOwner=combatOwner.attack;ordinaryProjection=createMobOrdinaryFeedbackProjection();
        } else attackOwner = createPlayerAttackRuntime(initialMapCandidate.next.runtime, { contentPlan: attackContent, sceneEpoch, eventSequence });
        attackProjection = createAttackFeedbackProjection(attackContent);
      }

      // Fixed framework owner-only publications use SessionEvents, not top-frame events.
      // Await actual subscription installation before any preparation/scene publication.
      sceneListener = await scope.events.subscribe([SCENE_PRESENTATION_CHANNEL],event=>applySafely(()=>{
        sceneGate.receive(sceneEventFromOwnerPublication(event),binding=>domain.update({nodes:[{key:"viewport:frame",data:{set:{presentation:binding}}}]}));
      },ADVENTURE_FAILURE_CODES.viewportProjectionFailed));
      sceneListener.closed.then(({reason})=>{
        if(reason!=='closed')applySafely(()=>{sceneGate.close();throw new Error(`scene subscription closed: ${reason}`);},ADVENTURE_FAILURE_CODES.viewportProjectionFailed);
      });
      const initialSceneBinding = sceneGate.prepare(renderRoot.key,sceneEpoch);
      sceneGate.commit(initialSceneBinding);

      // Keep prepared resources alive across body/effect replacement and portal travel.
      // A separate, unchanged domain keeps the manifest out of moving field snapshots.
      if (skillPlan) skillResourceDomain = scope.createRenderDomain({
        zIndex: 0, roots: [attackContent ? withAttackResources(skillResourcesRenderNode(skillPlan), attackContent) : skillResourcesRenderNode(skillPlan)],
      });
      // Publish preparation before its consuming scene, including a fully warm cache.
      domain = scope.createRenderDomain({
        zIndex: 0,
        roots: [wrapSceneWithViewportFrame(renderRoot, sceneGate.binding)],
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

      // Build a complete candidate without installing render caches or player authority.
      const stagePresentation = (nextField = fieldState, contactState = contactRuntime.state, camera = {cameraX:Number(cameraX),cameraY:Number(cameraY)}, outgoing = attackOwner?.feedback, attackRuntime = mapSession?.active.runtime, ordinaryFeedback = combatOwner?.ordinary) => {
        const selection = contactBodySelection(contactState,presentation,nextField,avatarTemplate,skillPlan);
        const {phase,bodyAttrs,hostAttrs} = selection;
        const numbers = numberProjection.project(contactState.numbers);
        const attack = outgoing ? attackProjection.project(outgoing, attackRuntime) : { nodes: [], dynamics: [] };
        const ordinary=ordinaryFeedback ? ordinaryProjection.project(ordinaryFeedback,attackRuntime,playerDynamicOrderKey(nextField.player,mapSession.active.depth))
          : {nodes:[],effects:[]};
        const worldItem = activeRenderChildren.find(child=>child.key===PLAYER_WORLD_ITEM_KEY);
        const currentBody = worldItem.children[0];
        const restored = rekeyAvatarNode(avatarTemplate,presentation.activeBody.key);
        const sourceBody = currentBody.key===presentation.activeBody.key ? currentBody : phase.bodyKind==='morph'
          ? morphRenderNode({key:presentation.activeBody.key,action:phase.action,facing:bodyAttrs.facing,
            timing:phase.timing,actions:skillPlan.morph.actions,sceneEpoch,opacity:phase.opacity})
          : {...restored,data:{...restored.data,presentation:{sceneEpoch,bodyKey:restored.key}}};
        const body = {...sourceBody,attrs:{...sourceBody.attrs,...bodyAttrs}};
        const placed = withLiveWorldPlacement(worldItem,nextField.player);
        const player = {...placed,attrs:{...placed.attrs,...hostAttrs},
          data:{...placed.data,presentation:{sceneEpoch,bodyKey:body.key}},children:[body]};
        const effects = phase.effects.map(effect=>effectRenderNode({key:effect.key,
          worldX:nextField.player.worldX,worldY:nextField.player.worldY,rank:'1',
          facing:effect.facing ?? bodyAttrs.facing,timing:effect.timing,clip:effect.clip,
          presentation:effect.presentation,visible:effect.visible ?? true}));
        const statics = activeRenderChildren.filter(child=>child.key!==PLAYER_WORLD_ITEM_KEY
          && child.tag!=='ms-effect' && child.tag!=='ms-damage-number');
        let assembled = [...statics,player,...effects,...numbers.nodes,...attack.nodes,...ordinary.nodes];
        const renderCandidate = mapSession?.prepareRender(nextField.player,[...phase.effects,...ordinary.effects],[...numbers.dynamics,...attack.dynamics],attackRuntime);
        if (renderCandidate) assembled=applyProjectionPatches(assembled,renderCandidate.nodes);
        const ranked = renderCandidate ? Object.entries(renderCandidate.ranks.ranks).map(([key,rank])=>({key,rank}))
          : playerStackRankPlan(assembled,nextField.player,phase.effects,currentRankCapacity,numbers.dynamics);
        const byKey = new Map(assembled.map(child=>[child.key,child]));
        const rankedChildren = new Map(ranked.map(({key,rank})=>{
          const child=byKey.get(key);if(!child)throw new Error(`missing live rank node ${key}`);
          return [key,{...child,attrs:{...child.attrs,'stack-rank':rank}}];
        }));
        const oldKeys = new Set(activeRenderChildren.map(child=>child.key));
        let children = stableChildren(activeRenderChildren,rankedChildren,assembled.filter(child=>!oldKeys.has(child.key)).map(child=>child.key));
        const cameraPatches = [...projectBackCameraUpdates(children,camera),...projectObjFlowCameraUpdates(children,camera)];
        for (const entry of portalIndex?.entries ?? []) if(entry.type===10 || entry.type===11) {
          const key=`portal:map${portalIndex.mapId}:${entry.sourceOrder}:visual${sceneEpoch ? `:e${sceneEpoch}` : ''}`;
          cameraPatches.push({key,attrs:{set:{visible:playerInPortalRevealBox(nextField.player,entry) ? 'true':'false'}}});
        }
        children=applyProjectionPatches(children,cameraPatches);
        const structural = currentBody.key!==body.key || children.length!==activeRenderChildren.length
          || children.some(child=>!oldKeys.has(child.key))
          || [...attack.nodes,...ordinary.nodes].some(child=>activeRenderChildren.find(old=>old.key===child.key)?.data!==child.data);
        const patches=[];
        const previous=new Map();
        const index=nodes=>{for(const node of nodes){previous.set(node.key,node);index(node.children ?? []);}};
        index(activeRenderChildren);
        const diff=nodes=>{for(const node of nodes){const old=previous.get(node.key);if(old===node)continue;
          if(old){const set=diffAttrs(node.attrs,old.attrs,Object.keys(node.attrs));if(Object.keys(set).length)patches.push({key:node.key,attrs:{set}});}
          diff(node.children ?? []);
        }};
        if(!structural)diff(children);
        const root={...projection.root,key:sceneRootKey,
          attrs:{...projection.root.attrs,'camera-x':decimalAttr(camera.cameraX),'camera-y':decimalAttr(camera.cameraY)},children};
        return {root,patches,structural,commit() {
          renderCandidate?.commit();activeRenderChildren=children;avatarNode=body;
          currentRanks=new Map(ranked.map(({key,rank})=>[key,rank]));
          currentRankCapacity=renderCandidate?.ranks.capacity ?? ranked.capacity;
          avatarAction=bodyAttrs.action;avatarFacing=bodyAttrs.facing;
          avatarProjectedFrame=bodyAttrs['frame-index'];avatarProjectedElapsed=bodyAttrs['elapsed-ms'];
          avatarProjectedOpacity=bodyAttrs.opacity;
          rebindHiddenPortals(children);
        }};
      };

      const publishPresentation = () => {
        const staged = stagePresentation();
        if(staged.structural) {
          flushProjectionBatch();
          domain.replace({zIndex:0,roots:[wrapSceneWithViewportFrame(staged.root,sceneGate.binding)]});
        } else updateProjection(staged.patches);
        staged.commit();
      };

      const syncAvatarOnActionChange = () => {
        publishPresentation();
      };

      const runCombatTick = () => {
        // Keep player motion/presentation local until the whole map candidate has passed preflight.
        const nextPresentation=structuredClone(presentation),previousBodyKey=presentation.activeBody.key;
        const expired=nextPresentation.activeBody.kind==='morph'&&nextPresentation.morphRemainingMs<=BUSINESS_TICK_MS;
        if(expired)tickMorph(nextPresentation,BUSINESS_TICK_MS,{plan:skillPlan,locomotion:fieldState.player.locomotion,
          facing:projectAvatarLocomotionAttrs(fieldState).facing});
        const sequenceActive=nextPresentation.activeCast!=null,jumpPressed=!sequenceActive&&jumpLatch;
        const intent=sequenceActive?movementIntentDuringSkillBody(movementIntent,nextPresentation.activeCast.facing):movementIntent;
        const moved=stepMovementForMap(movementState,intent,footholdCollisionPlan,ropeCollisionPlan,scaledMovementConfig(movementConfig,nextPresentation),activePlan.mapEnvironment,
          {jumpPressed:jumpPressed&&!intent.down,jumpHeld:intent.jump===true,dropPressed:jumpPressed&&intent.down===true,
            portalEntries:portalIndex?.entries,fieldLimit:activePlan.mapEnvironment?.fieldLimit??0});
        const movedField=applyMovementToFieldState(fieldState,moved);
        const beforeAction=projectAvatarLocomotionAttrs(fieldState).action,afterAction=projectAvatarLocomotionAttrs(movedField).action;
        if(!nextPresentation.activeCast&&beforeAction!==afterAction)nextPresentation.locomotionElapsedMs=0;
        const climbing=moved.mode==='climb'&&nextPresentation.activeCast==null;
        advancePresentation(nextPresentation,{deltaMs:BUSINESS_TICK_MS,climbing,
          ...(climbing?{climbStepMs:movementState.mode==='climb'&&moved.worldY!==movementState.worldY?BUSINESS_TICK_MS:0}:{})});
        if(!expired)tickMorph(nextPresentation,BUSINESS_TICK_MS,{plan:skillPlan,locomotion:movedField.player.locomotion,
          facing:projectAvatarLocomotionAttrs(movedField).facing});
        const contact=combatOwner.step({ready:sceneGate.ready,ordinaryPrepared:sceneGate.ready&&ordinaryPlan!==null,
          travelPending:fieldState.portalTravel?.phase==='preparing',previousPlayer:movementState,movement:moved,
          presentation:nextPresentation,fieldState:movedField,avatar:avatarTemplate,skillPlan,visuals:contactVisuals,
          bodyChanged:previousBodyKey!==nextPresentation.activeBody.key,morphExpired:expired});
        movementState=contact.movement;fieldState=applyMovementToFieldState(movedField,movementState);
        attackOwner=combatOwner.attack;eventSequence=combatOwner.eventSequence;jumpLatch=false;
        if(!nextPresentation.activeCast&&projectAvatarLocomotionAttrs(fieldState).action!==afterAction)nextPresentation.locomotionElapsedMs=0;
        presentation=nextPresentation;
        if(previousBodyKey!==presentation.activeBody.key&&!expired){combatOwner.bodyChanged();attackOwner=combatOwner.attack;}
      };

      const runSimulationTicks = (count) => {
        let poseAction = avatarAction;
        for (let index = 0; index < count; index += 1) {
          if(combatOwner){
            runCombatTick();
            if(tryAutomaticPortalTravel()){simAccumulatorMs+=(count-index-1)*BUSINESS_TICK_MS;break;}
            continue;
          }
          const sequenceActive = presentation.activeCast != null;
          if (sequenceActive) jumpLatch = false;
          const jumpPressed = sequenceActive ? false : jumpLatch;
          if (jumpPressed) jumpLatch = false;
          const intent = sequenceActive ? movementIntentDuringSkillBody(movementIntent, presentation.activeCast.facing) : movementIntent;
          const previousPlayer = movementState;
          const previousMobs = contactMobPositions(mapSession?.active.runtime);
          const previousBodyKey = presentation.activeBody.key;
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
          let locomotionName = displayedBodyAction({
            kind: presentation.activeBody.kind,
            locomotion: fieldState.player.locomotion,
            ropeLadder: fieldState.movement?.ropeContact?.l === 1,
            avatarAction: projectAvatarLocomotionAttrs(fieldState).action,
            skillAction: null,
          });
          if (presentation.activeCast == null && locomotionName !== poseAction) {
            presentation.locomotionElapsedMs = 0;
            poseAction = locomotionName;
          }
          if (attackOwner) {
            const attack = stepPlayerAttackRuntime(mapSession, attackOwner, { presentation, player: fieldState.player, eventSequence });
            if (attack.error && !attackOwner.state.error) {
              try { globalThis.console?.error?.('[adventure-map] attack settlement error', attack.error); }
              catch { /* Diagnostics cannot change an already settled business transaction. */ }
            }
            attackOwner = attack.owner; eventSequence = attack.eventSequence;
          }
          const contact = contactRuntime.step({ready:sceneGate.ready,previousPlayer,movement:movementState,
            runtime:mapSession?.active.runtime,previousMobs,presentation,fieldState,avatar:avatarTemplate,
            skillPlan,visuals:contactVisuals,eventSequence});
          eventSequence = contact.state.eventSequence;
          movementState=contact.movement;
          fieldState=applyMovementToFieldState(fieldState,movementState);
          const afterContactAction=displayedBodyAction({kind:presentation.activeBody.kind,
            locomotion:fieldState.player.locomotion,ropeLadder:fieldState.movement?.ropeContact?.l === 1,
            avatarAction:projectAvatarLocomotionAttrs(fieldState).action,skillAction:null});
          if(presentation.activeCast==null && afterContactAction!==locomotionName) presentation.locomotionElapsedMs=0;
          locomotionName=afterContactAction;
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
          if (presentation.activeBody.key!==previousBodyKey) {
            contactRuntime.bodyChanged();
            if (attackOwner) attackOwner = cancelPlayerAttackRuntime(attackOwner);
          }
          if (!presentation.activeCast?.body) poseAction = locomotionName;
          if (tryAutomaticPortalTravel()) {
            simAccumulatorMs += (count - index - 1) * BUSINESS_TICK_MS;
            break;
          }
        }
        projectionBatch = [];
        try {
          projectWorldPosition();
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
        if(combatOwner){
          const ticket=combatOwner.prepareTransition({kind:'teleport',context:nextCombatContext(combatOwner.context)});
          const staged=stagePresentation(commit.fieldState,ticket.state,commit.camera,ticket.attack.feedback,ticket.runtime,ticket.ordinary);
          try{combatOwner.publishTransition(ticket,()=>{
            applyCrossMapPortalRenderReplace({renderRoot:staged.root},domain,sceneGate.binding);staged.commit();
          });}catch(error){if(error instanceof PortalRenderPublicationError)return;throw error;}
          attackOwner=combatOwner.attack;eventSequence=combatOwner.eventSequence;
          fieldState=commit.fieldState;movementState=commit.movementState;ordinaryProjection.clear();
          automaticPortalGate.arrive(portalIndex,fieldState.player);
          cameraX=decimalAttr(commit.camera.cameraX);cameraY=decimalAttr(commit.camera.cameraY);
          projectedWorldX=decimalAttr(fieldState.player.worldX);projectedWorldY=decimalAttr(fieldState.player.worldY);return;
        }
        const ticket=contactRuntime.prepareTransition({kind:'teleport'});
        const nextAttack = attackOwner && cancelPlayerAttackRuntime(attackOwner, { numbers: true, runtime: mapSession.active.runtime });
        const staged=stagePresentation(commit.fieldState,ticket.state,commit.camera,nextAttack?.feedback,nextAttack?.ticket.runtime);
        nextAttack?.ticket.assertCurrent();
        contactRuntime.publishTransition(ticket,()=>domain.replace({zIndex:0,roots:[wrapSceneWithViewportFrame(staged.root,sceneGate.binding)]}));
        staged.commit();
        nextAttack?.ticket.commit();
        attackOwner = nextAttack;
        fieldState=commit.fieldState;movementState=commit.movementState;
        automaticPortalGate.arrive(portalIndex, fieldState.player);
        cameraX=decimalAttr(commit.camera.cameraX);cameraY=decimalAttr(commit.camera.cameraY);
        projectedWorldX=decimalAttr(fieldState.player.worldX);projectedWorldY=decimalAttr(fieldState.player.worldY);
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
        if(combatOwner&&(commit.activePlan.mobPlan?.formatVersion!==4
          ||commit.activePlan.mobPlan.ordinaryContentStamp!==ordinaryPlan.compatibilityStamp))throw new TypeError('incompatible target combat plan');
        const nextContext=combatOwner?nextCombatContext(combatOwner.context,commit.sceneEpoch):undefined;
        const contactTicket=contactRuntime.prepareTransition(combatOwner?{kind:'scene',context:nextContext}:{kind:"scene",sceneEpoch:commit.sceneEpoch});
        let retargetedRoot = crossMapBodyRoot(
          commit.renderRoot,
          presentation.activeBody?.key ?? null,
          commit.sceneEpoch,
        );
        const targetAvatar=retargetedRoot.children.find(child=>child.key===PLAYER_WORLD_ITEM_KEY).children[0];
        const nextContactVisuals=prepareContactVisuals(targetAvatar,skillPlan);
        const targetPresentation=createPresentationState(commit.sceneEpoch);
        targetPresentation.activeBody={kind:'avatar',morphId:null,key:targetAvatar.key};
        const targetFeedback=contactBodySelection(contactTicket.state,targetPresentation,commit.fieldState,targetAvatar,skillPlan);
        retargetedRoot={...retargetedRoot,children:applyProjectionPatches(retargetedRoot.children,[
          {key:PLAYER_WORLD_ITEM_KEY,attrs:{set:targetFeedback.hostAttrs}},
          {key:targetAvatar.key,attrs:{set:targetFeedback.bodyAttrs}},
        ])};
        const sourceAttack = !combatOwner&&attackOwner ? cancelPlayerAttackRuntime(attackOwner, { numbers: true, runtime: mapSession.active.runtime }):null;
        const mapCandidate = mapSession?.prepare(commit.activePlan, retargetedRoot, commit.fieldState.player, commit.sceneEpoch, performance.now(),
          combatOwner?contactTicket.runtime:sourceAttack?.ticket.runtime,nextContext);
        const nextCombat= combatOwner&&mapCandidate ? createMapCombatRuntime(mapSession,mapCandidate.next.runtime,
          {contentPlan:attackContent,incomingState:contactTicket.state,eventSequence}):null;
        const nextAttack = nextCombat?.attack??(mapCandidate&&createPlayerAttackRuntime(mapCandidate.next.runtime,
          { contentPlan: attackContent, sceneEpoch: commit.sceneEpoch, eventSequence }));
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
        const nextSceneBinding=sceneGate.prepare(next.sceneRootKey,next.sceneEpoch);
        sourceAttack?.ticket.assertCurrent();
        contactRuntime.publishTransition(contactTicket,()=>{
          if (mapCandidate) mapSession.publish(mapCandidate, () => applyCrossMapPortalRenderReplace(applied, domain, nextSceneBinding));
          else applyCrossMapPortalRenderReplace(applied, domain, nextSceneBinding);
        });
        sourceAttack?.ticket.commit();
        if(nextCombat){combatOwner=nextCombat;contactRuntime=nextCombat;ordinaryProjection.clear();}
        contactVisuals=nextContactVisuals;numberProjection.clear();
        attackOwner = nextAttack; attackProjection?.clear();
        sceneGate.commit(nextSceneBinding);

        activePlan = next.activePlan;
        projection = next.projection;
        footholdCollisionPlan = next.footholdCollisionPlan;
        ropeCollisionPlan = next.ropeCollisionPlan;
        movementConfig = next.movementConfig;
        portalIndex = next.portalIndex;
        fieldState = next.fieldState;
        movementState = next.movementState;
        automaticPortalGate.arrive(portalIndex, fieldState.player);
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
        const sourceContext=combatOwner?{...combatOwner.context}:null;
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
                if(sourceContext&&['playerSessionToken','sceneEpoch','contextRevision'].some(key=>combatOwner?.context?.[key]!==sourceContext[key]))return;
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
                if(combatOwner&&cause instanceof PortalRenderPublicationError)return;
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

      const tryAutomaticPortalTravel = () => {
        const candidate = automaticPortalGate.poll(portalIndex, fieldState.player,
          !sceneGate.ready || presentation.activeCast != null || fieldState.portalTravel?.phase === "preparing");
        if (!candidate) return false;
        const decision = evaluatePortalCandidate({ activePlan, portalIndex, fieldState, movementState,
          viewport: viewportSize(), candidate });
        if (decision.type === "none") return false;
        if (decision.type === "same-map") applySameMapPortalCommit(decision.commit);
        else startCrossMapPortalPrepare(decision);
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
              const attacking = SKILL_BY_BUTTON[event.button] !== "5121003";
              if (attacking && (!sceneGate.ready || fieldState.portalTravel?.phase === "preparing" || attackOwner?.state.error)) return;
              const admission = admitSkill(presentation, {
                button: event.button,
                repeat: false,
                locomotion: fieldState.player.locomotion,
                plan: skillPlan,
                facing: projectAvatarLocomotionAttrs(fieldState).facing,
                fieldLimit: activePlan.mapEnvironment?.fieldLimit ?? 0,
              });
              if (admission.accepted) {
                const previousBodyKey=presentation.activeBody.key;
                applyAdmission(presentation, admission, skillPlan, {
                  locomotion: fieldState.player.locomotion,
                  facing: projectAvatarLocomotionAttrs(fieldState).facing,
                });
                if (attacking && attackOwner) attackOwner = combatOwner
                  ? combatOwner.admit(presentation.activeCast,{ready:sceneGate.ready,crossMapPreparing:fieldState.portalTravel?.phase==='preparing'})
                  : admitPlayerAttack(attackOwner, presentation.activeCast,
                    { ready: sceneGate.ready, crossMapPreparing: fieldState.portalTravel?.phase === "preparing" });
                if(previousBodyKey!==presentation.activeBody.key) {
                  contactRuntime.bodyChanged();
                  if (combatOwner) attackOwner=combatOwner.attack;
                  else if (attackOwner) attackOwner = cancelPlayerAttackRuntime(attackOwner);
                }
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
      sceneGate.close();
      contactRuntime?.close();numberProjection?.clear();contactVisuals=null;
      combatOwner?.close();combatOwner=null;ordinaryProjection?.clear();ordinaryPlan=null;
      attackOwner=null;attackProjection?.clear();attackContent=null;
      sceneListener?.close();
      domain?.close();
      skillResourceDomain?.close();
      mapSession?.close(performance.now());
    }
  },
}));
