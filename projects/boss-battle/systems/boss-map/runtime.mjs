import {repeatAttack} from '../../../../src/simulation/skills/skill-timing.mjs';
import {finishSpells, inflict, projectSpells} from './boss/spells.mjs';
import {ailmentIntent, ailmentPolicy, stepAilments} from '../../../../src/simulation/actor/ailments.mjs';
import {skillSound, attackSounds, damageSounds, incomingSound} from './audio.mjs';
import {enterIncoming, playerContact, receive, projectIncoming} from './boss/incoming.mjs';
import {prepareAvatarVisual} from '../../../../src/presentation/projection/contact/body-visual-plan.mjs';
import {projectContactFeedbackAttrs} from '../../../../src/presentation/projection/contact/contact-feedback-projection.mjs';
import {deckDropLimit, skillLimit} from './deck.mjs';
import {receivers, settle} from './boss/combat.mjs';
import {createBoss, stepBoss, projectBoss} from './boss/boss-runtime.mjs';
import {stepRush} from './skill/rush-motion.mjs';
import {skillRegistry, initialSkills, admitSkill, stepSkills} from './skill/skill-runtime.mjs';
import {placeTracks, projectTracks} from './skill/skill-presentation.mjs';
import {Handler} from '../../../../src/simulation/orchestration/handler.mjs';
import {movementIntentDuringSkillBody, movementIntentFromHeldForState} from '../../../../src/simulation/movement/movement-intent.mjs';
import {cameraForViewport, stepCameraFollow} from '../../../../src/presentation/components/ms-field/src/camera.mjs';
import {projectBackCameraUpdates} from '../../../../src/presentation/components/ms-field/src/back-view-projection.mjs';
import {projectObjFlowCameraUpdates} from '../../../../src/presentation/components/ms-field/src/obj-flow-view-projection.mjs';
import {projectViewportRelayoutUpdates} from '../../../../src/presentation/components/ms-field/src/viewport-view-projection.mjs';
import {compareWorldOrder, playerWorldOrderKey} from '../../../../src/content/map/world-order.mjs';
import {presentationTimingAttrs} from '../../../../src/presentation/components/ms-avatar/src/presentation-attrs.mjs';

export function actionFor(movement, actions) {
  if (movement.mode === 'climb' && movement.ropeContact?.l === 1) return 'ladder';
  return actions[movement.locomotion] ?? actions.stand;
}

/** Original ambient NPC clip timing; no quest overrides or NPC business system. */
export function ambientNpcState(data, timeMs, sequence) {
  function seek(clip) {
    const phase = timeMs % clip.durationMs;
    let end = 0;
    return {phase, frame: clip.frames.findIndex(f => (end += f.delayMs) > phase)};
  }
  const body = seek(data.bodyClip), media = data.screenPlan ? seek(data.screenPlan.media) : null;
  return {sequence, bodyPhaseMs: body.phase, bodyFrame: body.frame,
    markerSemantic: 'none', markerPhaseMs: 0, markerFrame: null,
    mediaPhaseMs: media?.phase ?? null, mediaFrame: media?.frame ?? null};
}

/** Same sparse rank allocation as the original, for this host's player, boss and ambient NPCs. */
export function worldRanks(field, movement) {
  const dynamics = [...field.npcOrderKeys, ...(field.boss?.slots ?? []), {key: field.player.nodeKey,
    orderKey: playerWorldOrderKey({...field.player, layer: movement.layer, zM: movement.platform})}]
    .sort((a, b) => compareWorldOrder(a.orderKey, b.orderKey));
  const capacity = 2 ** Math.ceil(Math.log2(Math.max(4, dynamics.length))), width = capacity + 1;
  const buckets = field.staticUnits.map(() => []); buckets.push([]);
  for (const d of dynamics) {
    let i = 0;
    while (i < field.staticUnits.length && compareWorldOrder(field.staticUnits[i].lastOrderKey, d.orderKey) < 0) i++;
    if (i < field.staticUnits.length && compareWorldOrder(d.orderKey, field.staticUnits[i].firstOrderKey) >= 0)
      throw new Error('dynamic depth inside an unsplit static unit');
    buckets[i].push(d.key);
  }
  const ranks = {};
  buckets.forEach((keys, i) => {
    keys.forEach((key, j) => { ranks[key] = String(width * i + j + 1); });
    if (i < field.staticUnits.length) ranks[field.staticUnits[i].key] = String(width * (i + 1));
  });
  // These exits double as spawn points. Keep the light behind the avatar.
  const exit = field.root.children.find(n => n.tag === 'ms-portal-visual');
  if (exit) {
    const playerRank = Number(ranks[field.player.nodeKey]);
    for (const key of Object.keys(ranks)) {
      if (Number(ranks[key]) >= playerRank) ranks[key] = String(Number(ranks[key]) + 1);
    }
    ranks[exit.key] = String(playerRank);
  }
  if (field.skillSet) placeTracks(ranks, field.player.nodeKey, field.skillSet.tracks,
    field.root.children.filter(node => node.tag === 'ms-effect' && node.key.startsWith('use:')));
  if (field.boss) {
    const {backdropKey} = field.boss.event;
    if (backdropKey) {
      // The encounter backdrop sits in front of the sky but behind the deck.
      const firstBatch = field.root.children.find(node => node.tag === 'ms-map-batch');
      const before = Math.min(Number(ranks[firstBatch.key]), Number(ranks[field.player.nodeKey]),
        ...field.boss.slots.map(slot => Number(ranks[slot.key])));
      for (const key of Object.keys(ranks)) if (Number(ranks[key]) >= before) ranks[key] = String(Number(ranks[key]) + 1);
      ranks[backdropKey] = String(before);
    }
    let next = Math.max(...Object.values(ranks).map(Number));
    for (const slot of field.boss.slots) for (const key of Object.values(slot.effects)) ranks[key] = String(++next);
    for (const key of Object.values(field.boss.tracks ?? {})) ranks[key] = String(++next);
    for (const key of field.boss.numbers) ranks[key] = String(++next);
    if (field.boss.incomingKey) ranks[field.boss.incomingKey] = String(++next);
  }
  if (field.boss?.tracks) {
    for (const key of Object.keys(ranks)) ranks[key] = String(Number(ranks[key]) * 8);
    for (const slot of field.boss.slots) {
      let offset = 0;
      for (const [id, key] of Object.entries(slot.effects)) {
        if (id.endsWith(':pose')) ranks[key] = String(Number(ranks[slot.key]) + ++offset);
      }
    }
  }
  return ranks;
}

/** A publication failure leaves logical movement, animation and camera at the last commit. */
export function createMapHost(field, arrival, priorIncoming) {
  const set = field.skillSet;
  const registry = set && skillRegistry(set);
  const tracks = set && field.root.children.filter(node => node.tag === 'ms-effect' && node.key.startsWith('use:'));
  const handler = new Handler({avatarId: 'boss-battle-player'});
  handler.movement = arrival ?? handler.createMovement({...field.player, platform: field.player.zM,
    mapEnvironment: field.mapEnvironment, segments: field.footholdCollisionPlan.segments});
  const avatar = field.root.children.find(n => n.key === field.player.nodeKey).children[0];
  const clips = new Map(avatar.children.map(n => [n.attrs.name, n.data.clip]));
  const contact = enterIncoming(field, priorIncoming);
  const visual = contact && prepareAvatarVisual(avatar);
  function appearance(incoming, movement, cast, action, elapsedMs) {
    const bodyAttrs = {action, facing: cast?.facing ?? movement.facing, ...presentationTimingAttrs(clips.get(action), elapsedMs)};
    if (!incoming) return {bodyAttrs};
    return projectContactFeedbackAttrs(incoming, {bodyKind: 'avatar', locomotion: movement.locomotion,
      skillActive: !!cast, bodyAttrs, actionClips: {alert: clips.get('alert')}});
  }
  const fighting = Boolean(field.boss?.damage);
  const bossNodes = new Map();
  if (field.boss) for (const node of field.root.children) {
    bossNodes.set(node.key, node);
    if (node.children[0]?.tag === 'ms-mob') bossNodes.set(node.children[0].key, node.children[0]);
  }
  let current = {incoming: contact, boss: createBoss(field), skills: set && initialSkills(), movement: handler.movement, action: actionFor(handler.movement, field.locomotionActions), elapsedMs: 0,
    repeatButton: null, follow: null, root: field.root, viewport: null};
  let closed = false;
  function stage(ticks, held, jumpPressed, viewport, presses, combat, readyAction) {
    if (closed) throw new Error('map host closed');
    if (!Number.isInteger(ticks) || ticks < 0 || ticks > 8) throw new TypeError('invalid tick drain');
    let {movement, action, elapsedMs, skills, boss, incoming, repeatButton} = current;
    const requests = [], sounds = [];
    const rawIntent = movementIntentFromHeldForState(held);
    // Only a fresh skill press in this map can start repeating. Never inherit a held key on entry.
    if (set && ticks) {
      repeatButton = repeatAttack(repeatButton, presses, held, key => Boolean(set.buttons[key]));
    }
    for (let i = 0; i < ticks; i++) {
      const previous = movement;
      if (boss?.ailments) boss = {...boss, ailments: stepAilments(boss.ailments, boss.time + 20,
        i === 0 && presses.includes('west'))};
      const external = ailmentPolicy(boss?.ailments ?? [], (boss?.time ?? 0) + 20);
      const policy = skills?.selfStunMs > 0
        ? {...external, stunned: true, canCast: false, canJump: false} : external;
      const intent = ailmentIntent(policy, rawIntent);
      if (set && policy.canCast && !skills.activeCast) {
        const buttons = i === 0 ? presses : [];
        for (const button of repeatButton ? [...buttons, repeatButton] : buttons) {
          const id = set.buttons[button];
          if (!registry.has(id)) continue;
          const next = admitSkill(skills, registry.get(id), movement, skillLimit(field, id),
            fighting ? receivers(boss, field.boss).receivers : combat?.receivers);
          if (next === skills) continue;
          if (set.sounds) sounds.push(skillSound(field, next));
          skills = next;
          break;
        }
      }
      const casting = skills?.activeCast;
      const stepIntent = casting ? movementIntentDuringSkillBody(intent, casting.facing) : intent;
      const dropPressed = policy.canJump && !casting && i === 0 && jumpPressed && intent.down;
      movement = handler.stepMovement(movement, stepIntent, field.footholdCollisionPlan, field.ropeCollisionPlan,
        field.movementConfig, field.mapEnvironment, {jumpPressed: policy.canJump && !casting && i === 0 && jumpPressed && !intent.down,
          jumpHeld: stepIntent.jump, dropPressed, fieldLimit: dropPressed ? deckDropLimit(field, movement) : field.mapEnvironment.fieldLimit ?? 0});
      const before = boss;
      let player;
      if (incoming) {
        const pose = casting?.skill.action ?? actionFor(movement, field.locomotionActions);
        const age = casting?.elapsedMs ?? (pose === action ? elapsedMs : 0);
        const {bodyAttrs} = appearance(incoming, movement, casting, pose, age);
        player = playerContact(incoming, previous, movement, bodyAttrs, visual);
      }
      if (boss) {
        boss = stepBoss(boss, field, bossNodes, movement, player, readyAction);
        if (fighting) attackSounds(sounds, before, boss, movement, field.boss);
      }
      const pending = requests.length;
      if (skills) skills = stepSkills(skills, previous, field.sceneEpoch, 20, requests,
        fighting ? receivers(boss, field.boss) : combat);
      if (fighting && requests.length > pending) {
        settle(boss, requests[pending], field);
        damageSounds(sounds, boss, requests[pending], movement, field.boss);
      }
      // Match World Travel's simultaneous-hit order. A defeated mob cannot
      // deal contact or ordinary damage on its killing tick.
      if (incoming) {
        const result = receive(incoming, before, fighting ? boss : null, field, player, movement);
        if (boss?.ailments) {
          finishSpells(boss, field, movement);
          const outcome = result.outcome;
          if (outcome?.kind === 'damage' && outcome.amount > 0 && outcome.sourceKind === 'ordinary') {
            const caster = boss.mobs.find(m => m.key === outcome.sourceInstanceId);
            const attack = field.boss.templates[caster.templateId].attacks[outcome.action];
            if (attack?.disease) inflict(boss, field.boss, attack.disease + '/' + attack.level);
          }
        }
        if (boss && result.outcome) {
          const sound = incomingSound(field, boss, result.outcome, movement);
          if (sound) sounds.push(sound);
        }
        ({incoming, movement} = result);
      }
      if (skills?.rush) {
        const next = stepRush(movement, skills.rush, 20, field.footholdCollisionPlan.segments);
        movement = next.movement;
        skills = {...skills, rush: next.rush};
      }
      if (casting) {
        action = skills.activeCast?.skill.action ?? actionFor(movement, field.locomotionActions);
        elapsedMs = skills.activeCast?.elapsedMs ?? skills.remainder;
        continue;
      }
      const nextAction = actionFor(movement, field.locomotionActions);
      if (nextAction !== action) elapsedMs = 0;
      action = nextAction;
      if (movement.mode !== 'climb' || previous.mode === 'climb' && previous.worldY !== movement.worldY) elapsedMs += 20;
    }
    const follow = stepCameraFollow(current.follow, movement, movement.simulationTimeMs);
    const camera = cameraForViewport({worldX: follow.x, worldY: follow.y}, viewport, field.root.data.bounds);
    const root = {...current.root, attrs: {...current.root.attrs, 'camera-x': String(camera.cameraX), 'camera-y': String(camera.cameraY)}};
    const patches = new Map(), add = patch => {
      const previous = patches.get(patch.key) ?? {key: patch.key};
      patches.set(patch.key, {...previous,
        ...(patch.attrs ? {attrs: {set: {...previous.attrs?.set, ...patch.attrs.set}}} : {}),
        ...(patch.data ? {data: {set: {...previous.data?.set, ...patch.data.set}}} : {})});
    };
    add({key: root.key, attrs: {set: root.attrs}});
    const ranks = worldRanks(field, movement);
    for (const [key, rank] of Object.entries(ranks)) add({key, attrs: {set: {'stack-rank': rank}}});
    add({key: field.player.nodeKey, attrs: {set: {'world-x': String(movement.worldX), 'world-y': String(movement.worldY)}}});
    if (boss) projectSpells(boss, field.boss, bossNodes, add, movement);
    if (boss) projectBoss(boss, field, bossNodes, add, current.boss);
    if (skills) projectTracks(set.tracks, tracks, skills, movement, add);
    const appearanceAttrs = appearance(incoming, movement, skills?.activeCast, action, elapsedMs);
    if (appearanceAttrs.hostAttrs) add({key: field.player.nodeKey, attrs: {set: appearanceAttrs.hostAttrs}});
    add({key: avatar.key, attrs: {set: appearanceAttrs.bodyAttrs}});
    if (fighting) projectIncoming(incoming, current.incoming, field.boss, add);
    for (const host of root.children) {
      if (host.tag === 'ms-reactor' && host.data.frames.length > 1) {
        const duration = host.data.frames.reduce((sum, f) => sum + f.delay, 0);
        const phase = movement.simulationTimeMs % duration;
        let end = 0;
        const frameIndex = host.data.frames.findIndex(f => (end += f.delay) > phase);
        if (frameIndex !== host.data.frameIndex) add({key: host.key, data: {set: {frameIndex}}});
      }
      const npc = host.children?.find(n => n.tag === 'ms-npc');
      if (npc) add({key: npc.key, attrs: {set: {'visual-state': JSON.stringify(ambientNpcState(npc.data, movement.simulationTimeMs, movement.tickIndex))}}});
    }
    for (const patch of [...projectBackCameraUpdates(root.children, camera), ...projectObjFlowCameraUpdates(root.children, camera),
      ...projectViewportRelayoutUpdates(root.children, viewport, camera)]) add(patch);
    function project(node) {
      const patch = patches.get(node.key);
      return {...node, ...(patch?.attrs ? {attrs: {...node.attrs, ...patch.attrs.set}} : {}),
        ...(patch?.data ? {data: {...node.data, ...patch.data.set}} : {}), children: node.children.map(project)};
    }
    // Remove unchanged scalar patches, while retaining relayout data when the viewport changes.
    const before = new Map();
    const index = n => { before.set(n.key, n); n.children.forEach(index); }; index(current.root);
    const nodes = [...patches.values()].flatMap(p => {
      const attrs = Object.fromEntries(Object.entries(p.attrs?.set ?? {}).filter(([k, v]) => before.get(p.key)?.attrs?.[k] !== v));
      return Object.keys(attrs).length || p.data ? [{key: p.key, ...(Object.keys(attrs).length ? {attrs: {set: attrs}} : {}), ...(p.data ? {data: p.data} : {})}] : [];
    });
    return {next: {movement, action, elapsedMs, follow, root: project(root), viewport, skills, repeatButton, boss, incoming, requests}, nodes, sounds};
  }
  return {
    get state() { return current; },
    publish({ticks = 0, held = [], jumpPressed = false, viewport, presses = [], combat, readyAction}, publish, emit) {
      const candidate = stage(ticks, held, jumpPressed, viewport, presses, combat, readyAction);
      publish(candidate.nodes, candidate.next.root, candidate.next.boss);
      handler.movement = candidate.next.movement;
      current = candidate.next;
      if (emit) for (const sound of candidate.sounds) emit(sound);
      return current;
    },
    close() { closed = true; handler.close(); },
  };
}
