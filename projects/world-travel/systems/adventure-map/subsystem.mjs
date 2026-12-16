import {loadFormPlan} from './presentation/combat/form-plan.mjs';
import {withFormAttacks} from './combat/player/player-attack-content-plan.mjs';
import {repeatAttack} from '../../../../src/simulation/skills/skill-timing.mjs';
import {activeForm,resolveSkillCommand} from './avatar/form-skills.mjs';
import {prepareAudio, readAudioPlan, sceneRoots, emitSounds} from './presentation/audio/scene-audio.mjs';
import {collectSounds} from './presentation/audio/combat-audio.mjs';
import {combatBusiness} from './combat/map-combat-phases.mjs';
import {attackBusiness} from './combat/player/player-attack-runtime.mjs';
import {unpackField} from './map/field-record.mjs';
import {prepareActorTicks} from './avatar/actor-tick.mjs';
import {installBodyCarrier} from './avatar/body-carrier.mjs';
import {decimalAttr} from './presentation/render-attribute.mjs';
import { portalExecutionWrites } from './portal/logic/portal-execution-writes.mjs';
import { avatarExecutionWrites } from './avatar/avatar-execution-writes.mjs';
import { createAvatarSkillAdmission, avatarSkillWrites } from './avatar/avatar-skill-admission.mjs';
import {Handler} from "../../../../src/simulation/index.mjs";
import { createContactRuntime, contactMobPositions, contactBodySelection, prepareContactVisuals } from "./combat/contact/contact-runtime.mjs";
import { createDamageNumberProjection } from "./presentation/combat/damage-number-projection.mjs";
import { createScenePresentationGate, sceneEventFromOwnerPublication } from "./presentation/scene-presentation-gate.mjs";
import { createMapTransition } from "../../../../src/presentation/components/ms-viewport/src/map-transition.mjs";
import { SCENE_PRESENTATION_CHANNEL } from "../../../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs";
import { createMapSession, MAP_SESSION_DEFAULT_CONFIG } from "./map/map-session.mjs";
import { skillHandoff } from "./avatar/skill-handoff-config.mjs";
import { createPortalPreparation } from "./portal/host/portal-preparation.mjs";
import { stationPatch } from "./presentation/field/helios-door.mjs";
import { passengerTransfer } from "./transport/helios-elevator.mjs";
import { preparePortalHandoff } from "./portal/host/portal-handoff.mjs";
import { stableChildren } from "./presentation/field/world-rank-plan.mjs";
import { loadPlayerAttackContentPlan } from "./combat/player/player-attack-content-plan.mjs";
import { createPlayerAttackRuntime, stepPlayerAttackRuntime } from "./combat/player/player-attack-runtime.mjs";
import { createAttackFeedbackProjection, withAttackResources } from "./presentation/combat/attack-feedback-projection.mjs";
import { createMapCombatRuntime, nextCombatContext } from './combat/map-combat-runtime.mjs';
import { createMobOrdinaryFeedbackProjection } from './presentation/combat/mob-ordinary-feedback-projection.mjs';
import { loadMobOrdinaryAttackPlan } from './combat/mob/mob-ordinary-attack-plan.mjs';
import { playerDynamicOrderKey } from './presentation/field/world-depth-plan.mjs';
/**
 * Adventure Map Subsystem — authoritative Movement + Camera (M5) on the unified
 * Controls channel provided by Base's `game-controls-input`.
 */
import { ContentReadError, cancelled, defineSubsystem, failed } from "@loomrealm/subsystem";
import { ADVENTURE_DATABASE_PATH } from "./map/content-database.mjs";
import { createControlsConsumer } from "@loomrealm-game/common-controls/subsystem";
import {
  FIELD_PLAN_KEY,
  FIELD_PLAN_NAMESPACE,
} from "./map/field-plan-model.mjs";
import {
  FIELD_SCENE_ROOT_KEY,
  projectAdventureMapFieldSceneFromPlan,
} from "./presentation/field/field-scene-runtime.mjs";
import {
  controlsUpEdgeFromEvent,
  movementIntentAfterPortal,
  movementIntentFromHeldForState,
} from "./portal/host/portal-controls.mjs";
import { playerInPortalRevealBox } from "./portal/logic/portal-trigger.mjs";
import { createAutomaticPortalGate } from "./portal/logic/portal-automatic.mjs";
import {
  bootstrapPortalState,
  evaluatePortalOnUpEdge,
  evaluatePortalCandidate,
} from "./portal/host/portal-runtime-bridge.mjs";
import {
  findAvatarActionClip,
  PLAYER_AVATAR_KEY,
  PLAYER_WORLD_ITEM_KEY,
  projectAvatarLocomotionAttrs,
  projectPlayerWorldAttrs,
  withLiveWorldPlacement,
} from "./avatar/avatar-locomotion.mjs";
import {
  createPresentationState,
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
} from "./presentation/combat/skill-presentation.mjs";
import { BODY_READY_CHANNEL, BODY_READY_EVENT, EFFECT_READY_CHANNEL, EFFECT_READY_EVENT, EFFECT_FAILED_EVENT } from "../../../../src/presentation/components/ms-avatar/src/body-presentation.mjs";
import { projectBackCameraUpdates } from "./presentation/field/back-view-projection.mjs";
import { projectObjFlowCameraUpdates } from "./presentation/field/obj-flow-view-projection.mjs";
import { applyProjectionPatches } from "./presentation/render-node-patches.mjs";
import { projectViewportRelayoutUpdates } from "./presentation/field/viewport-view-projection.mjs";
import { assertViewportRelayoutEnvelope } from "../../../../src/presentation/projection/map-adapter/viewport-envelope.mjs";
import {
  logicalViewportFromResolutionEvent,
  logicalViewportFromScreen,
  VIEWPORT_RESOLUTION_CHANNEL,
} from "./presentation/field/viewport-frame.mjs";
import { movementIntentDuringSkillBody, movementIntentFromHeld } from "../../../../src/simulation/movement/movement-intent.mjs";
import {
  applyCrossMapPortalRenderReplace,
  PortalRenderPublicationError,
} from "./portal/host/portal-cross-map-commit.mjs";
import {BUSINESS_TICK_MS} from "../../../../src/simulation/movement/movement-sim.mjs";
import {applyMovementToFieldState} from "./avatar/movement-field-projection.mjs";
import { validateFootholdCollisionPlan } from "../../../../src/simulation/movement/foothold-collision-plan.mjs";
import { validateRopeCollisionPlan } from "../../../../src/simulation/movement/rope-collision-plan.mjs";
import { projectControlFeedback, projectCasterEffects } from "./presentation/combat/mob-skill-feedback.mjs";
import { prepareSkillField, hasOrdinaryCombat } from "./combat/mob/mob-skill-content.mjs";
import { prepareAdventureField } from './map/prepare-field-content.mjs';
const npcFrameOwners=new WeakMap();
export function replaceNpcDisplayBatch(frame,batch){const session=npcFrameOwners.get(frame);if(!session)throw new TypeError('NPC Frame is not active');return session.replaceNpcDisplayBatch(batch);}
export function npcFrameDiagnostics(frame){return npcFrameOwners.get(frame)?.diagnostics()??null;}
import { planSchedulerDrain } from "../../../../src/simulation/movement/simulation-scheduler.mjs";
import { validateMovementConfig } from "./avatar/movement-config.mjs";
import {
  playerStackRankPlan,
  projectInitialMovementRoot,
  projectPlayerDepthUpdate,
} from "./presentation/field/movement-render-projection.mjs";
import { applyCameraToFieldState } from "./presentation/field/camera-state.mjs";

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
    let ordinaryProjection = null, ordinaryPlan = null;
    const playerSessionToken = globalThis.crypto.randomUUID();
    const lrss = new Handler({avatarId:PLAYER_WORLD_ITEM_KEY});
    let skillResourceDomain = null;
    let unsubscribeViewport = null;
    let consumer = null;
    let activePlan = null;
    let portalIndex = null;
    let transportMs = 0;
    let automaticPortalGate = createAutomaticPortalGate();
    let sceneEpoch = 0;
    let sceneRootKey = FIELD_SCENE_ROOT_KEY;
    let heldButtons = [];
    let repeatButton = null;
    let repeatBody = null;
    let activeRenderChildren = null;
    let projection = null;
    let fieldState = null;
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
      let presentation = installBodyCarrier(lrss,createPresentationState(0));
      let skillPlan = null;
      let avatarTemplate = null;
    let avatarNode = null;
    let simAccumulatorMs = 0;
    let wallClockHandle = null;
    let wallClockLast = null;
    const transition = createMapTransition(sceneGate, patch => domain.update(patch), () => {
      wallClockLast = performance.now();
      simAccumulatorMs = 0;
      jumpLatch = false;
      movementIntent = movementIntentFromHeldForState(heldButtons);
    });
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
      const audioPlan = bootstrap.value?.audio ? await readAudioPlan(scope.content, frame.signal) : null;
      if (frame.signal.aborted) return cancelled();
      const portalBootstrap = bootstrapPortalState(await prepareAdventureField(await unpackField(bootstrap.value, frame.signal),scope.content,frame.signal));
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

      lrss.movement = lrss.createMovement({
        mapEnvironment: activePlan.mapEnvironment,
        worldX: projection.fieldState.player.worldX,
        worldY: projection.fieldState.player.worldY,
        facing: projection.fieldState.player.facing ?? "right",
        layer: projection.fieldState.player.layer ?? 0,
        platform: projection.fieldState.player.zM ?? 0,
        segments: footholdCollisionPlan.segments,
      });
      fieldState = applyMovementToFieldState(projection.fieldState, lrss.movement);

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
        lrss.maps = createMapSession(frame.params?.mapStateCache ?? MAP_SESSION_DEFAULT_CONFIG);
        const skillSeed = activePlan.mobPlan.formatVersion === 5 ? await lrss.maps.prepareSkillSeed(activePlan.mobPlan) : undefined;
        initialMapCandidate = lrss.maps.prepare(activePlan, renderRoot, fieldState.player, sceneEpoch, performance.now(), undefined,
          hasOrdinaryCombat(activePlan.mobPlan) ? {playerId:PLAYER_WORLD_ITEM_KEY,playerSessionToken,sceneEpoch,contextRevision:0}:undefined, skillSeed);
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
      presentation = installBodyCarrier(lrss,createPresentationState(sceneEpoch));
      presentation.activeBody = { kind: "avatar", morphId: null, key: avatarNode?.key ?? PLAYER_AVATAR_KEY };
      if (typeof (scope.content ?? scope).group === "function") {
        try {
          skillPlan = await loadSkillPresentationPlan(scope.content ?? scope, frame.signal, { includeDamageGlyphs: true });
        } catch (error) {
          if (frame.signal.aborted) return cancelled();
          throw error;
        }
      }
      if (bootstrap.value?.skillStamp) {
        skillPlan = await loadFormPlan(scope.content ?? scope,frame.signal,bootstrap.value.skillStamp,avatarTemplate,skillPlan);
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
        const playerFormat=activePlan.mobPlan.ordinaryPolicy?.playerAttackContentFormat ?? 1;
        attackContent = await loadPlayerAttackContentPlan(scope.content ?? scope, frame.signal, playerFormat,activePlan.mobPlan);
        attackContent = withFormAttacks(attackContent,skillPlan);
        if(hasOrdinaryCombat(activePlan.mobPlan)){
          ordinaryPlan=await loadMobOrdinaryAttackPlan(scope.content??scope,frame.signal);
          if(ordinaryPlan.compatibilityStamp!==activePlan.mobPlan.ordinaryContentStamp)throw new TypeError('foreign ordinary content stamp');
          contactRuntime.close();
          lrss.combat=createMapCombatRuntime(lrss.maps,initialMapCandidate.next.runtime,{contentPlan:attackContent,eventSequence});
          contactRuntime=lrss.combat;attackOwner=lrss.combat.attack;ordinaryProjection=createMobOrdinaryFeedbackProjection();
        } else attackOwner = createPlayerAttackRuntime(initialMapCandidate.next.runtime, { contentPlan: attackContent, sceneEpoch, eventSequence });
        attackProjection = createAttackFeedbackProjection(attackContent);
      }

      // Fixed framework owner-only publications use SessionEvents, not top-frame events.
      // Await actual subscription installation before any preparation/scene publication.
      sceneListener = await scope.events.subscribe([SCENE_PRESENTATION_CHANNEL],event=>applySafely(()=>{
        sceneGate.receive(sceneEventFromOwnerPublication(event),binding=>domain.update({nodes:[{key:"viewport:frame",data:{set:{presentation:binding}}}]}));
        transition.sync();
      },ADVENTURE_FAILURE_CODES.viewportProjectionFailed));
      sceneListener.closed.then(({reason})=>{
        if(reason!=='closed')applySafely(()=>{sceneGate.close();throw new Error(`scene subscription closed: ${reason}`);},ADVENTURE_FAILURE_CODES.viewportProjectionFailed);
      });
      const initialSceneBinding = sceneGate.prepare(renderRoot.key,sceneEpoch);
      sceneGate.commit(initialSceneBinding);

      // Hold preparation outside the moving scene. A v5 target can add caster-only frames.
      const skillImages = plan => plan.mobPlan?.preparedImages?.filter(r=>r.namespace==='resource.MobSkill') ?? [];
      const prepareResourceDomain = (plan, epoch, fromMapId, token) => {
        const manifest = skillResourcesRenderNode(skillPlan);
        if (skillHandoff && plan.mobPlan?.formatVersion === 5) {
          manifest.attrs = {'handoff-map':plan.mapId, 'handoff-epoch':String(epoch),
            ...(fromMapId ? {'handoff-from':fromMapId,'handoff-token':token} : {})};
        }
        return scope.createRenderDomain({ zIndex: 0, roots: [
          attackContent ? withAttackResources(manifest,attackContent,skillImages(plan)) : manifest,
        ] });
      };
      if (skillPlan) skillResourceDomain = prepareResourceDomain(activePlan, sceneEpoch);
      // Publish preparation before its consuming scene, including a fully warm cache.
      const initialArrival = lrss.prepareArrival(initialMapCandidate?.next.map ?? null, lrss.movement);
      initialArrival.assertCurrent();
      let sound = prepareAudio(audioPlan, activePlan, sceneEpoch);
      domain = scope.createRenderDomain({
        zIndex: 0,
        roots: sceneRoots(renderRoot, sceneGate.binding, transition.data, sound),
      });

      if (initialMapCandidate) lrss.maps.publish(initialMapCandidate, () => {});
      initialArrival.install();
      if(lrss.maps?.active.npc)npcFrameOwners.set(frame,lrss.maps);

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
      const stagePresentation = (nextField = fieldState, contactState = contactRuntime.state, camera = {cameraX:Number(cameraX),cameraY:Number(cameraY)}, outgoing = attackOwner?.feedback, attackRuntime = lrss.maps?.active.runtime, ordinaryFeedback = lrss.combat?.ordinary,
        {playerPresentation=presentation,prepareMobRender=lrss.maps?.prepareRender,relayout=false,slow=lrss.combat?.slow,stun=lrss.combat?.stun,seal=lrss.combat?.seal,playerEffects=lrss.combat?.playerEffects ?? [],clock=transportMs}={}) => {
        const selection = contactBodySelection(contactState,playerPresentation,nextField,avatarTemplate,skillPlan);
        const {phase,bodyAttrs,hostAttrs} = selection;
        const numberTicket = numberProjection.prepare(contactState.numbers);
        const attackTicket = outgoing && attackProjection.prepare(outgoing,attackRuntime);
        const ordinaryTicket = ordinaryFeedback && ordinaryProjection.prepare(ordinaryFeedback,attackRuntime,playerDynamicOrderKey(nextField.player,lrss.maps.active.depth));
        const numbers = numberTicket.output, attack = attackTicket?.output ?? {nodes:[],dynamics:[]};
        const ordinary = ordinaryTicket?.output ?? {nodes:[],effects:[]};
        const worldItem = activeRenderChildren.find(child=>child.key===PLAYER_WORLD_ITEM_KEY);
        const currentBody = worldItem.children[0];
        const restored = rekeyAvatarNode(avatarTemplate,playerPresentation.activeBody.key);
        const sourceBody = currentBody.key===playerPresentation.activeBody.key ? currentBody : phase.bodyKind==='morph'
          ? morphRenderNode({key:playerPresentation.activeBody.key,action:phase.action,facing:bodyAttrs.facing,
            timing:phase.timing,actions:activeForm(skillPlan,playerPresentation.activeBody).actions,sceneEpoch,opacity:phase.opacity})
          : {...restored,data:{...restored.data,presentation:{sceneEpoch,bodyKey:restored.key}}};
        const body = {...sourceBody,attrs:{...sourceBody.attrs,...bodyAttrs}};
        const placed = withLiveWorldPlacement(worldItem,nextField.player);
        const player = {...placed,attrs:{...placed.attrs,...hostAttrs},
          data:{...placed.data,presentation:{sceneEpoch,bodyKey:body.key}},children:[body]};
        const effects = phase.effects.map(effect=>effectRenderNode({key:effect.key,
          worldX:effect.origin?.worldX ?? nextField.player.worldX,
          worldY:effect.origin?.worldY ?? nextField.player.worldY,rank:'1',
          facing:effect.facing ?? bodyAttrs.facing,timing:effect.timing,clip:effect.clip,
          presentation:effect.presentation ?? {sceneEpoch,effectKey:effect.key},visible:effect.visible ?? true}));
        const skillEffects = projectCasterEffects(attackRuntime);
        for (const slot of [seal, stun, slow, ...playerEffects]) if (slot) skillEffects.push(
          projectControlFeedback(slot,attackRuntime.combatContext,body.key,contactVisuals[playerPresentation.activeBody.morphId] ?? contactVisuals[phase.bodyKind],bodyAttrs,nextField.player));
        effects.push(...skillEffects.map(entry => entry.node));
        const statics = activeRenderChildren.filter(child=>child.key!==PLAYER_WORLD_ITEM_KEY
          && child.tag!=='ms-effect' && child.tag!=='ms-damage-number');
        let assembled = [...statics,player,...effects,...numbers.nodes,...attack.nodes,...ordinary.nodes];
        const renderCandidate = prepareMobRender?.(nextField.player,[...phase.effects,...ordinary.effects,...skillEffects.map(entry => entry.effect)],[...numbers.dynamics,...attack.dynamics],attackRuntime);
        if (renderCandidate) assembled=applyProjectionPatches([...assembled,...(renderCandidate.births ?? [])],renderCandidate.nodes);
        const ranked = renderCandidate ? Object.entries(renderCandidate.ranks.ranks).map(([key,rank])=>({key,rank}))
          : playerStackRankPlan(assembled,nextField.player,phase.effects,currentRankCapacity,numbers.dynamics);
        const byKey = new Map(assembled.map(child=>[child.key,child]));
        const rankedChildren = new Map(ranked.map(({key,rank})=>{
          const child=byKey.get(key);if(!child)throw new Error(`missing live rank node ${key}`);
          return [key,{...child,attrs:{...child.attrs,'stack-rank':rank}}];
        }));
        const oldKeys = new Set(activeRenderChildren.map(child=>child.key));
        let children = stableChildren(activeRenderChildren,rankedChildren,assembled.filter(child=>!oldKeys.has(child.key)).map(child=>child.key));
        const layoutPatches=relayout ? projectViewportRelayoutUpdates(children,logicalViewport,camera) : [];
        children=applyProjectionPatches(children,layoutPatches);
        const cameraPatches = [...projectBackCameraUpdates(children,camera),...projectObjFlowCameraUpdates(children,camera)];
        for (const entry of portalIndex?.entries ?? []) if(entry.type===10 || entry.type===11) {
          const key=`portal:map${portalIndex.mapId}:${entry.sourceOrder}:visual${sceneEpoch ? `:e${sceneEpoch}` : ''}`;
          cameraPatches.push({key,attrs:{set:{visible:playerInPortalRevealBox(nextField.player,entry) ? 'true':'false'}}});
        }
        children=applyProjectionPatches(children,cameraPatches);
        const door=stationPatch(portalIndex,children,clock);
        if(door) children=applyProjectionPatches(children,[door]);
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
        if(!structural){
          diff(children);
          if(door) patches.push(door);
          for(const {key,data} of layoutPatches)if(data){
            const patch=patches.find(node=>node.key===key);
            if(patch)patch.data=data;
            else patches.push({key,data});
          }
        }
        const root={...projection.root,key:sceneRootKey,
          data:{...projection.root.data,...(lrss.maps?.active.npc?{npcSource:{planStamp:lrss.maps.active.npc.plan.compatibilityStamp,sceneEpoch}}:{})},
          attrs:{...projection.root.attrs,'camera-x':decimalAttr(camera.cameraX),'camera-y':decimalAttr(camera.cameraY)},children};
        return {root,patches,structural,commit() {
          renderCandidate?.commit?.();numberTicket.commit();attackTicket?.commit();ordinaryTicket?.commit();
          activeRenderChildren=children;avatarNode=body;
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
          domain.replace({zIndex:0,roots:sceneRoots(staged.root,sceneGate.binding,transition.data,sound)});
        } else updateProjection(staged.patches);
        staged.commit();
      };

      const syncAvatarOnActionChange = () => {
        publishPresentation();
      };

      const stepAvatarMovement=(state,intent,body,jumpPressed,activeMotionScale)=>lrss.stepMovement(
        state,intent,footholdCollisionPlan,ropeCollisionPlan,scaledMovementConfig(movementConfig,body),activePlan.mapEnvironment,
        {jumpPressed:jumpPressed&&!intent.down,jumpHeld:intent.jump===true,dropPressed:jumpPressed&&intent.down===true,
          ...(activeMotionScale===undefined?{}:{activeMotionScale}),portalEntries:portalIndex?.entries,fieldLimit:activePlan.mapEnvironment?.fieldLimit??0});

      const locomotionBodyAction=()=>displayedBodyAction({kind:presentation.activeBody.kind,
        locomotion:fieldState.player.locomotion,ropeLadder:fieldState.movement?.ropeContact?.l===1,
        avatarAction:projectAvatarLocomotionAttrs(fieldState).action,skillAction:null});

      let retryingCombatPublication = false;
      const runCombatTicks = (count) => {
        const cues = [];
        let portalDecision=null;
        const gate=automaticPortalGate.fork();
        let clock=transportMs;
        let {ticket,field:nextField,movement:nextMovement,body:nextPresentation,jump}=prepareActorTicks({
          handler:lrss,combat:lrss.combat,count,segments:footholdCollisionPlan.segments,body:presentation,field:fieldState,movement:lrss.movement,jump:jumpLatch,intent:movementIntent,
          stepMovement:stepAvatarMovement,writes:body=>avatarExecutionWrites(body,skillPlan),ready:sceneGate.ready,
          ordinaryPrepared:sceneGate.ready&&ordinaryPlan!==null,travelPending:field=>field.portalTravel?.phase==='preparing',
          avatar:avatarTemplate,skillPlan,visuals:contactVisuals,
          afterTick(result,{body,field,movement,stunned,runtime}){
            if (sound) collectSounds(cues, sound, runtime, field.player, {
              outgoing: combatBusiness(result)?.outgoing, incoming: result.outcome, starts: result.source.starts, skills: true,
            });
            clock+=BUSINESS_TICK_MS;
            portalDecision=automaticPortalDecision(gate,field,movement,body,stunned);
            const transfer=!portalDecision && sceneGate.ready && passengerTransfer(field,clock);
            if(transfer) portalDecision=evaluatePortalCandidate({activePlan,fieldState:field,candidate:transfer});
            if(!portalDecision&&result.banish){
              const binding=result.banish,decision=evaluatePortalCandidate({activePlan,fieldState:field,candidate:{
                name:'mobSkill/'+binding.skillId+'/'+binding.level,targetMap:binding.destination.field,targetName:binding.destination.portal}});
              if(decision.type==='cross-map')portalDecision={...decision,banish:binding};
            }
            return !portalDecision;
          },
        });
        const view=logicalViewport ? applyCameraToFieldState(nextField,logicalViewport,activePlan)
          : {fieldState:nextField,camera:{cameraX:Number(cameraX),cameraY:Number(cameraY)}};
        nextField=view.fieldState;
        const relayout=logicalViewport && (logicalViewport.width!==projectedViewportWidth || logicalViewport.height!==projectedViewportHeight);
        const staged=stagePresentation(nextField,ticket.state,view.camera,ticket.attack.feedback,ticket.runtime,ticket.ordinary,
          {clock,playerPresentation:nextPresentation,prepareMobRender:ticket.prepareRender,relayout,slow:ticket.slow,stun:ticket.stun,seal:ticket.seal,playerEffects:ticket.playerEffects});
        const sceneAttrs=diffAttrs(staged.root.attrs,{'camera-x':cameraX,'camera-y':cameraY},['camera-x','camera-y']);
        if(Object.keys(sceneAttrs).length)staged.patches.push({key:sceneRootKey,attrs:{set:sceneAttrs}});
        const replacement=staged.structural && {zIndex:0,roots:sceneRoots(staged.root,sceneGate.binding,transition.data,sound)};
        let rejected=false;
        try {
          ticket.publish(()=>{
            try {
              if(replacement)domain.replace(replacement);
              else if(staged.patches.length)domain.update({nodes:staged.patches});
            } catch(error){rejected=true;throw error;}
          });
        } catch(error){
          if(!rejected)throw error;
          simAccumulatorMs+=count*BUSINESS_TICK_MS;
          if(!retryingCombatPublication){
            retryingCombatPublication=true;
            try { globalThis.console?.warn?.('[adventure-map] combat render rejected, retry pending',error.message); }
            catch { /* Diagnostics must not consume the pending ticks. */ }
          }
          return;
        }
        retryingCombatPublication=false;
        transportMs=clock;
        staged.commit();
        fieldState=nextField;lrss.movement=nextMovement;presentation=installBodyCarrier(lrss,nextPresentation);jumpLatch=jump;
        attackOwner=lrss.combat.attack;eventSequence=lrss.combat.eventSequence;automaticPortalGate=gate;
        cameraX=staged.root.attrs['camera-x'];cameraY=staged.root.attrs['camera-y'];
        const world=projectPlayerWorldAttrs(nextField.player);
        projectedWorldX=world['world-x'];projectedWorldY=world['world-y'];
        if(relayout){projectedViewportWidth=logicalViewport.width;projectedViewportHeight=logicalViewport.height;}
        emitSounds(domain, cues);
        if(portalDecision){
          if(portalDecision.type==='same-map'){
            simAccumulatorMs+=(count-ticket.executed)*BUSINESS_TICK_MS;
            applySameMapPortalCommit(portalDecision.commit);
          }
          else startCrossMapPortalPrepare(portalDecision);
        }
      };

      const runSimulationTicks = (count) => {
        if (lrss.combat) {
          // Retry on a simulation boundary, never via browser key-repeat or a recursive wall clock.
          while (count > 0) {
            if (repeatBody !== presentation.activeBody.key || !heldButtons.includes(repeatButton)) repeatButton = null;
            if (!repeatButton) return runCombatTicks(count);
            if (!presentation.activeCast) admitAvatarSkill({action:'down',button:repeatButton},true);
            runCombatTicks(1);
            count--;
            if (retryingCombatPublication || !transition.playable || fieldState.portalTravel?.phase === 'preparing') {
              simAccumulatorMs += count*BUSINESS_TICK_MS;
              break;
            }
          }
          return;
        }
        const cues = [];
        let poseAction = avatarAction;
        for (let index = 0; index < count; index += 1) {
          const sequenceActive = presentation.activeCast != null;
          if (sequenceActive) jumpLatch = false;
          const jumpPressed = sequenceActive ? false : jumpLatch;
          if (jumpPressed) jumpLatch = false;
          const intent = sequenceActive ? movementIntentDuringSkillBody(movementIntent, presentation.activeCast.facing) : movementIntent;
          const previousPlayer = lrss.movement;
          const previousMobs = contactMobPositions(lrss.maps?.active.runtime);
          const previousBodyKey = presentation.activeBody.key;
          lrss.movement=stepAvatarMovement(lrss.movement,intent,presentation,jumpPressed);
          fieldState = applyMovementToFieldState(fieldState, lrss.movement);
          lrss.maps?.tick();
          let locomotionName = locomotionBodyAction();
          if (presentation.activeCast == null && locomotionName !== poseAction) {
            presentation.locomotionElapsedMs = 0;
            poseAction = locomotionName;
          }
          if (attackOwner) {
            const attack = stepPlayerAttackRuntime(lrss.maps, attackOwner, { presentation, player: fieldState.player, eventSequence });
            if (sound) collectSounds(cues, sound, lrss.maps.active.runtime, fieldState.player, {outgoing: attackBusiness(attack)});
            if (attack.error && !attackOwner.state.error) {
              try { globalThis.console?.error?.('[adventure-map] attack settlement error', attack.error); }
              catch { /* Diagnostics cannot change an already settled business transaction. */ }
            }
            attackOwner = attack.owner; eventSequence = attack.eventSequence;
          }
          const contact = contactRuntime.step({ready:sceneGate.ready,previousPlayer,movement:lrss.movement,
            runtime:lrss.maps?.active.runtime,previousMobs,presentation,fieldState,avatar:avatarTemplate,
            skillPlan,visuals:contactVisuals,eventSequence});
          eventSequence = contact.state.eventSequence;
          lrss.movement=contact.movement;
          fieldState=applyMovementToFieldState(fieldState,lrss.movement);
          const afterContactAction=locomotionBodyAction();
          if(presentation.activeCast==null && afterContactAction!==locomotionName) presentation.locomotionElapsedMs=0;
          locomotionName=afterContactAction;
          lrss.withAvatarWrites({...avatarExecutionWrites(presentation,skillPlan),
            bodyChanged:avatarSkillWrites(skillAdmissionHost).bodyChanged},writes=>{
          writes.write('advance',previousPlayer,lrss.movement);
          writes.write('morph',fieldState);
          if (presentation.activeBody.key!==previousBodyKey) writes.write('bodyChanged');
          });
          if (!presentation.activeCast?.body) poseAction = locomotionName;
          if (tryAutomaticPortalTravel()) {
            if (transition.playable) simAccumulatorMs += (count - index - 1) * BUSINESS_TICK_MS;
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
          emitSounds(domain, cues);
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

      const applySameMapPortalCommit = commit => {
        repeatButton = null;
        return commitSameMap(commit);
      };
      const commitSameMap = (commit) => lrss.withAvatarWrites(
        portalExecutionWrites(contactRuntime,attackOwner,()=>lrss.maps.active.runtime),writes=>{
        const combat=lrss.combat;
        const ticket=writes.write('transition',combat?{kind:'teleport',context:nextCombatContext(combat.context)}:{kind:'teleport'});
        const nextAttack=combat?ticket.attack:writes.write('cancel');
        const staged=stagePresentation(commit.fieldState,ticket.state,commit.camera,
          combat?ticket.attack.feedback:nextAttack?.feedback,combat?ticket.runtime:nextAttack?.ticket.runtime,
          combat?ticket.ordinary:undefined,combat?{playerEffects:ticket.playerEffects}:undefined);
        if(combat){
          try{combat.publishTransition(ticket,()=>{
            applyCrossMapPortalRenderReplace({renderRoot:staged.root,sound},domain,sceneGate.binding);staged.commit();
          });}catch(error){if(error instanceof PortalRenderPublicationError)return;throw error;}
          attackOwner=combat.attack;eventSequence=combat.eventSequence;
        }else{
          nextAttack?.ticket.assertCurrent();
          contactRuntime.publishTransition(ticket,()=>domain.replace({zIndex:0,roots:sceneRoots(staged.root,sceneGate.binding,transition.data,sound)}));
          staged.commit();
          nextAttack?.ticket.commit();
          attackOwner=nextAttack;
        }
        fieldState=commit.fieldState;lrss.movement=commit.movementState;
        if(combat)ordinaryProjection.clear();
        automaticPortalGate.arrive(portalIndex,fieldState.player);
        cameraX=decimalAttr(commit.camera.cameraX);cameraY=decimalAttr(commit.camera.cameraY);
        projectedWorldX=decimalAttr(fieldState.player.worldX);projectedWorldY=decimalAttr(fieldState.player.worldY);
      });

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

      const applyCrossMapPortalCommit = (commit, skillSeed, banish, preparedResources) => {
        const handoff = preparePortalHandoff({
          lrss, activePlan, ordinaryPlan, contactRuntime, presentation, skillPlan,
          attackOwner, attackContent, eventSequence, heldButtons, viewportSize, sceneGate,
          skillImages, prepareResourceDomain, domain, decimalAttr, transition,
          prepareAudio: (plan, epoch) => prepareAudio(audioPlan, plan, epoch),
          installResources(nextResources) {
            skillResourceDomain.close();
            skillResourceDomain = nextResources;
          },
          installCombat({nextCombat,nextContactVisuals,nextAttack,nextSceneBinding}) {
            if(nextCombat){lrss.combat=nextCombat;contactRuntime=nextCombat;ordinaryProjection.clear();}
            contactVisuals=nextContactVisuals;numberProjection.clear();
            attackOwner = nextAttack; attackProjection?.clear();
            sceneGate.commit(nextSceneBinding);

          },
          installPresentation({next,targetAvatar,sound:nextSound,nextRanks,nextAvatarNode,nextCameraX,nextCameraY,nextWorldX,nextWorldY,avatarAttrs,nextMovementIntent,nextPresentation,nextHiddenPortals,committedViewport,arrival}) {
            sound = nextSound;
            activePlan = next.activePlan;
            projection = next.projection;
            footholdCollisionPlan = next.footholdCollisionPlan;
            ropeCollisionPlan = next.ropeCollisionPlan;
            movementConfig = next.movementConfig;
            portalIndex = next.portalIndex;
            fieldState = next.fieldState;
            arrival.install();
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
            currentRankCapacity = lrss.maps?.active.ranks.capacity ?? 4;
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
            presentation = installBodyCarrier(lrss,nextPresentation);
            avatarTemplate = targetAvatar ?? nextAvatarNode ?? avatarTemplate;
            simAccumulatorMs = 0;
            movementIntent = nextMovementIntent;
          },
        }, commit, skillSeed, banish, preparedResources);
        handoff.commit();
      };

      const startCrossMapPortalPrepare = decision => {
        repeatButton = null;
        return prepareCrossMap(decision);
      };
      const prepareCrossMap = createPortalPreparation({
        lifetime: lrss.transfers, scope, domain, transition, signal: frame.signal, bootstrapMapId: bootstrap.value.mapId,
        get transportMs() { return transportMs; },
        get fieldState() { return fieldState; }, set fieldState(value) { fieldState = value; },
        get activePlan() { return activePlan; }, get sceneEpoch() { return sceneEpoch; },
        get movement() { return lrss.movement; }, get maps() { return lrss.maps; },
        get combat() { return lrss.combat; }, get closed() { return closed; }, get fatalCode() { return fatalCode; },
        viewport: viewportSize, prepareResourceDomain, applySafely, applyCrossMapPortalCommit,
        onWallClock: () => onWallClock(),
      }, ADVENTURE_FAILURE_CODES.portalSceneReplaceFailed);

      const tryPortalTravel = (upEdge) => {
        if (!upEdge || lrss.combat?.stun) return false;
        const decision = evaluatePortalOnUpEdge({
          transportMs, activePlan,
          portalIndex,
          fieldState,
          movementState: lrss.movement,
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

      function automaticPortalDecision(gate,field,movement,playerPresentation,stunned=false) {
        const blocked=stunned || !sceneGate.ready || playerPresentation.activeCast!=null || field.portalTravel?.phase==='preparing';
        const candidate=gate.poll(portalIndex,field.player,blocked);
        if(!candidate)return null;
        const decision=evaluatePortalCandidate({activePlan,portalIndex,fieldState:field,movementState:movement,viewport:logicalViewport,candidate});
        return decision.type==='none' ? null : decision;
      }

      const tryAutomaticPortalTravel = () => {
        const decision=automaticPortalDecision(automaticPortalGate,fieldState,lrss.movement,presentation);
        if(!decision)return false;
        if (decision.type === "same-map") applySameMapPortalCommit(decision.commit);
        else startCrossMapPortalPrepare(decision);
        return true;
      };

      const onWallClock = () => {
        if (closed || fatalCode !== null) return;
        const now = performance.now();
        const elapsed = wallClockLast === null ? WALL_CLOCK_POLL_MS : Math.max(0, now - wallClockLast);
        wallClockLast = now;
        applySafely(() => {
          if (transition.running) drainSimulation(elapsed);
          else { simAccumulatorMs = 0; jumpLatch = false; }
          lrss.maps?.cleanup(now);
        }, ADVENTURE_FAILURE_CODES.simulationFailed);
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

      const skillAdmissionHost={
        onWallClock,publishPresentation,transition,
        skillAccepted(skillId, serial) {
          if (sound) emitSounds(domain, [sound.cue('skill', 'player', skillId, serial)]);
        },
        get closed(){return closed;},get fatalCode(){return fatalCode;},
        get presentation(){return presentation;},get skillPlan(){return skillPlan;},
        get fieldState(){return fieldState;},get activePlan(){return activePlan;},
        get sceneGate(){return sceneGate;},get combat(){return lrss.combat;},
        get runtime(){return lrss.maps?.active.runtime;},
        get contactRuntime(){return contactRuntime;},
        get attackOwner(){return attackOwner;},set attackOwner(value){attackOwner=value;},
        withWrites(work){
          return lrss.withAvatarWrites(avatarSkillWrites(skillAdmissionHost),work);
        },
      };
      const admitAvatarSkill=createAvatarSkillAdmission(skillAdmissionHost);

      consumer = createControlsConsumer(scope.presentationEvents, frame, {
        onState(state) {
          applySafely(() => {
            const down = Array.isArray(state?.down) ? state.down : [];
            heldButtons = [...down];
            if (!heldButtons.includes(repeatButton)) repeatButton = null;
            const nextIntent = movementIntentFromHeldForState(down);
            if (transition.playable && nextIntent.jump && !movementIntent.jump && !lrss.combat?.stun) jumpLatch = true;
            movementIntent = nextIntent;
          });
        },
        onEvent(event) {
          applySafely(() => {
            if (skillPlan?.forms && (event.button === 'east' || event.button === 'north')
              && heldButtons.includes('east') && heldButtons.includes('north')) return;
            if (!transition.playable) return;
            if (admitAvatarSkill(event)) {
              if (skillPlan?.forms && event.action === 'down' && !event.repeat && sceneGate.ready && transition.playable) {
                repeatBody = presentation.activeBody.key;
                repeatButton = repeatAttack(null,[event.button],heldButtons,
                  key => resolveSkillCommand(skillPlan,presentation.activeBody,key)?.kind === 'attack');
              }
              return;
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
              if (lrss.movement.mode === "climb") {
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
      npcFrameOwners.delete(frame);
      closed = true;
      lrss.transfers.cancel();
      abortWait.dispose();
      if (wallClockHandle !== null) globalThis.clearInterval(wallClockHandle);
      wallClockHandle = null;
      consumer?.close();
      unsubscribeViewport?.();
      closeResolutionEvents();
      transition.close();
      sceneGate.close();
      contactRuntime?.close();numberProjection?.clear();contactVisuals=null;
      lrss.combat?.close();lrss.combat=null;ordinaryProjection?.clear();ordinaryPlan=null;
      attackOwner=null;attackProjection?.clear();attackContent=null;
      sceneListener?.close();
      domain?.close();
      skillResourceDomain?.close();
      lrss.close(performance.now());
    }
  },
}));
