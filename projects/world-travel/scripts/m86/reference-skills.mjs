/** Offline behavior supplement for the nine reference-researched M8.6 skill levels. */
import { createHash, randomUUID } from 'node:crypto';
import facts from '../../design/references/M8.6-BLOCKED-SOURCE-REPAIRS.json' with { type: 'json' };
import baseline from '../../design/references/M8.6-ADOPTION-REGISTRY.json' with { type: 'json' };
import { freezeDeep, requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { CONTACT_TICK_MS as TICK, createContactState, resetContactContext,
  setContactAdmission } from '../../systems/adventure-map/combat/contact/contact-state.mjs';
import { createContactRandom } from '../../systems/adventure-map/combat/contact/contact-random.mjs';
import { findLandingSegment } from '../../../../src/simulation/movement/movement-sim.mjs';
import { buildArrivalMovementState } from '../../systems/adventure-map/portal/logic/portal-arrival.mjs';
import { mobOrdinaryGeometryReaches } from '../../systems/adventure-map/combat/mob/mob-combat-state.mjs';
import { switchSkillRoom } from './skill-departure.mjs';
import { advanceControlledMovement, requirePreparedMotion, settleSkillIncoming } from './skill-effects.mjs';

import { compileReferencePolicy, policy, REFERENCE_POLICY } from './reference-policy.mjs';
export { REFERENCE_POLICY };
export const { referenceLevels, referenceAdoption, REFERENCE_STAMP } = compileReferencePolicy(facts, baseline);

const selectionState = () => ({ skillCursor: 0, ordinaryCursor: 0, castSerial: 0, nextKind: 'skill', ordinaryUntil: 0, aggroUntil: 0 });
function initialMap(plan, seed, generation = 1) {
  const word = createHash('sha256').update(JSON.stringify([seed, plan.mapId, generation, REFERENCE_POLICY])).digest().readUInt32LE(0);
  return { age: 0, serial: 0, generation, randomSeed: word, random: word, randomCursor: 0, tileCursor: 0,
    tileRandom: (word ^ 0xb16c285f) >>> 0, actors: Object.fromEntries(plan.placements.map(p =>
    [p.placementId, { templateId: p.templateId, x: p.worldX, y: p.worldY, facing: p.facing,
      aggro: false, alive: true, ready: {}, cast: null, immunity: null, owner: null, ...selectionState() }])),
    areas: [], effects: [] };
}

export function createSkillSession(plan, { token = randomUUID(), playerId = 'player', movement, ...options } = {}) {
  requireMob(plan?.formatVersion === 5 && plan.skillPolicyId === REFERENCE_POLICY && plan.adoptionStamp === REFERENCE_STAMP
    && Array.isArray(plan.preparedImages) && typeof token === 'string' && token.length > 0
    && typeof playerId === 'string' && playerId.length > 0, 'complete DR-02 plan and session identity required');
  return freezeDeep({ ...createReferenceEncounter(plan, { ...options, playerId }), ...(movement && { movement: structuredClone(movement) }),
    session: { token, playerId, wallMs: 0, lastGeneration: 1,
    mapStamp: plan.compatibilityStamp, bodyReady: true, bodyVisualGeneration:0, cache: [], sequence: 0, slots: { seal: null, stun: null, slow: null } } });
}

export function skillControlView(session) {
  const { seal, stun, slow } = session.slots;
  return { allowNewSkill: !seal && !stun, allowActiveMovement: !stun, allowPortal: !stun,
    activeMotionScale: stun ? 0 : slow?.activeMotionScale ?? 1, allowMorphCancel: true };
}

/** Only the isolated caller supplies executed ticks. Preparing a batch has no side effects. */
export function createSkillSessionOwner(maps, plan, options) {
  let current = createSkillSession(plan, options);
  const pending = new WeakMap();
  return Object.freeze({
    get state() { return current; },
    prepare(inputs) {
      requireMob(current && Array.isArray(inputs) && inputs.length > 0 && inputs.length <= 8, 'invalid skill tick batch');
      let state = current;
      const ticks = [];
      for (const input of inputs) {
        const result = stepReferenceEncounter(maps, state, input, options?.motionPlans);
        state = result.state;
        const render = options?.projectRender?.(state, input.render);
        ticks.push({ events: result.events, controls: result.controls, ...(render && { render }) });
      }
      const ticket = Object.freeze({ state, ticks: freezeDeep(ticks) });
      pending.set(ticket, current);
      return ticket;
    },
    commit(ticket) {
      requireMob(current && pending.has(ticket) && pending.get(ticket) === current, 'stale or foreign skill ticket');
      pending.delete(ticket); current = ticket.state;
      return current;
    },
    close() { current = null; },
  });
}

// A map clock and per-map RNG stop while its room is cached. Player protection uses the session clock.
export function createReferenceEncounter(plan, { seed = 1, rect, morph = false, playerId = 'player:adventure' } = {}) {
  requireMob(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'invalid skill seed');
  validateRect(rect);
  const contact = createContactState({ admission: 'ready', targetId: playerId,
    resultRandom: createContactRandom({ id: 'reference-incoming', seed: (seed ^ 0x31dd5741) >>> 0 }),
    jitterRandom: createContactRandom({ id: 'reference-jitter', seed: (seed ^ 0xa379d1bc) >>> 0 }) });
  return freezeDeep({ policy: REFERENCE_STAMP, seed, time: 0, mapId: plan.mapId,
    rooms: { [plan.mapId]: initialMap(plan, seed) }, rect: { ...rect }, morph, contact,
    arrival: null, playerCast: null, lastPlayerSerial: 0 });
}

function validateRect(rect) {
  requireMob(rect && [rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite)
    && rect.left < rect.right && rect.top < rect.bottom, 'player main rectangle required');
}
function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
function region(actor, facing, fields) {
  if (!fields.lt) return null;
  const [left, top] = fields.lt, [right, bottom] = fields.rb;
  return { left: actor.x + (facing === 'left' ? left : -right), right: actor.x + (facing === 'left' ? right : -left),
    top: actor.y + top, bottom: actor.y + bottom };
}
function draw(room, stream = 'random') {
  const cursor = stream === 'random' ? 'randomCursor' : 'tileCursor';
  requireMob(Number.isSafeInteger(++room[cursor]), 'map random stream exhausted');
  room[stream] = (Math.imul(room[stream], 1664525) + 1013904223) >>> 0;
  let word = room[stream];
  word = Math.imul(word ^ (word >>> 16), 0x85ebca6b) >>> 0;
  word = Math.imul(word ^ (word >>> 13), 0xc2b2ae35) >>> 0;
  return (word ^ (word >>> 16)) >>> 0;
}
function effect(room, owner, key, branch, duration, source = owner) {
  room.effects.push({ owner, source, key, branch, start: room.age, until: room.age + duration,
    facing: room.actors[owner]?.cast?.facing ?? 'left' });
}
function begin(room, state, request) {
  const actor = room.actors[request.owner], spec = referenceLevels[request.key];
  const binding = spec?.bindings.find(b => b.templateId === actor?.templateId);
  requireMob(binding, 'skill is not bound to this source template');
  const box = region(actor, actor.facing, spec.sourceFields);
  if (!actor.aggro || !actor.alive || actor.cast || room.age < (actor.ready.common ?? 0)
      || room.age < (actor.ready[request.key] ?? 0)
      || (box && !overlaps(box, state.rect))) return false;
  actor.cast = { key: request.key, start: room.age, facing: actor.facing, resolved: false,
    release: room.age + binding.releaseMs, end: room.age + binding.bodyExitAgeMs };
  actor.ready[request.key] = room.age + spec.cooldownMs;
  actor.ready.common = actor.cast.end + policy.commonRecoveryAfterBodyMs;
  if (spec.visuals.some(f => f.path.startsWith('effect/'))) {
    effect(room, request.owner, request.key, 'effect', clipDuration(spec, 'effect'));
  }
  return true;
}
function clipDuration(spec, branch) {
  return spec.visuals.filter(f => f.path.startsWith(branch + '/')).reduce((n, f) => n + f.sourceDelay, 0);
}
function retire(room, id) {
  requireMob(Object.hasOwn(room.actors, id), 'unknown retiring actor');
  const actor = room.actors[id];
  actor.alive = false;
  actor.cast = actor.immunity = null;
  for (const [childId, child] of Object.entries(room.actors)) {
    if (child.owner === id) delete room.actors[childId];
  }
  if (actor.owner) delete room.actors[id];
  room.areas = room.areas.filter(a => a.owner !== id);
  room.effects = room.effects.filter(e => e.owner === 'player' || (e.owner !== id && room.actors[e.owner]?.alive));
}
function transfer(state, room, destination, point, sourcePlan) {
  const movement = buildArrivalMovementState(point, destination.footholdCollisionPlan, { mapEnvironment: destination.mapEnvironment });
  if (state.movement) state.movement = movement;
  const dx = movement.worldX - (state.rect.left + state.rect.right) / 2, dy = movement.worldY - state.rect.bottom;
  state.rect = { left: state.rect.left + dx, right: state.rect.right + dx, top: state.rect.top + dy, bottom: state.rect.bottom + dy };
  for (const actor of Object.values(room.actors)) actor.cast = null;
  room.areas = [];
  room.effects = [];
  if (state.session) {
    requireMob(destination.adoptionStamp === REFERENCE_STAMP && destination.skillContentStamp === sourcePlan.skillContentStamp,
      'incompatible destination skill plan');
    switchSkillRoom(state, sourcePlan, destination, initialMap);
    state.session.mapStamp = destination.compatibilityStamp;
  }
  state.mapId = destination.mapId;
  state.playerCast = null;
  state.rooms[state.mapId] ??= initialMap(destination, state.seed);
  state.contact = setContactAdmission(resetContactContext(state.contact, { kind: 'scene', sceneEpoch: state.contact.sceneEpoch + 1 }), 'ready');
  state.arrival = { mapId: state.mapId, sourceIndex: point.sourceIndex, x: movement.worldX, y: movement.worldY };
}
function spawn(room, plan, actor, owner, key, spec) {
  const population = Object.values(room.actors).filter(a => a.alive);
  const slots = [spec.sourceFields['0'], spec.sourceFields['1']];
  const free = Math.min(policy.summon.mapPopulation - population.length,
    spec.sourceFields.limit - population.filter(a => a.owner === owner).length);
  const support = findLandingSegment(actor.x, actor.y - 1, plan.worldBounds.bottom, plan.footholdCollisionPlan.segments);
  if (!support || free <= 0) return [];
  const ids = [];
  for (const template of slots.slice(0, free)) {
    const id = `summon:${owner}:${++room.serial}`;
    room.actors[id] = { templateId: String(template), owner, alive: true, x: actor.x, y: support.surfaceY,
      footholdId: support.footholdId, appeared: room.age, facing: actor.facing, aggro: false, ready: {}, cast: null, immunity: null, ...selectionState() };
    effect(room, id, key, 'externalSummon', spec.externalCandidate.frames.length * policy.summon.frameMs);
    ids.push(id);
  }
  return ids;
}
function release(state, room, maps, owner, actor, events) {
  const { key, facing } = actor.cast, spec = referenceLevels[key], fields = spec.sourceFields;
  const box = region(actor, facing, fields);
  if (box && !overlaps(box, state.rect)) return;
  if ((spec.family === 'physical' || spec.family === 'magic') && actor.immunity) return;
  const probability = fields.prop ?? 100;
  if (probability < 100 && draw(room) >= Math.floor(probability * 0x100000000 / 100)) return;
  switch (spec.family) {
    case 'dispel':
      state.morph = false;
      effect(room, 'player', key, 'affected', clipDuration(spec, 'affected'), owner);
      break;
    case 'banish': {
      const repair = spec.sourceRepair, dest = repair.patch[1].value.banMap['0'];
      const target = maps.get(String(dest.field));
      requireMob(target?.mapId === String(dest.field), 'missing prepared banishment destination');
      const point = repair.matchingPortals.find(p => p.pt === 0 && p.pn === dest.portal);
      requireMob(point, 'missing authored banishment entrance');
      transfer(state, room, target, point, maps.get(state.mapId));
      effect(state.rooms[state.mapId], 'player', key, 'affected', clipDuration(spec, 'affected'), owner);
      break;
    }
    case 'mist': {
      const tiles = [];
      for (let x = box.left; x < box.right; x += 35 + draw(room, 'tileRandom') % 20) {
        tiles.push({ x, y: box.bottom, variant: draw(room, 'tileRandom') % 11 });
      }
      room.areas.push({ id: ++room.serial, owner, key, box, tiles, start: room.age,
        until: room.age + fields.time * 1000, inside: false });
      break;
    }
    case 'physical':
    case 'magic':
      actor.immunity = { key, domain: spec.family, until: room.age + fields.time * 1000 };
      break;
    case 'summon': {
      const children = spawn(room, maps.get(state.mapId), actor, owner, key, spec);
      events.push({ kind: 'summoned', owner, key, children });
      return;
    }
  }
  events.push({ kind: spec.family, owner, key });
}

// These inputs are already selected/timed by the scenario's player-attack owner.
// Preserve a frozen target set across dispel; reduce one qualifying count at settlement.
function playerAttack(state, room, input, events, plan) {
  if (input.beginPlayerCast) {
    const { serial, skillId, targets } = input.beginPlayerCast;
    requireMob(!state.playerCast && state.morph && Number.isSafeInteger(serial) && serial > state.lastPlayerSerial
      && ['5121004', '5121005'].includes(skillId) && Array.isArray(targets)
      && targets.length <= (skillId === '5121004' ? 1 : 6) && new Set(targets).size === targets.length
      && targets.every(id => Object.hasOwn(room.actors, id) && room.actors[id].alive), 'invalid new player cast');
    state.lastPlayerSerial = serial;
    state.playerCast = { serial, skillId, targets: [...targets], qualified: [] };
  }
  for (const node of input.playerNodes ?? []) {
    const cast = state.playerCast, actor = room.actors[node.target];
    requireMob(cast && cast.serial === node.serial && cast.targets.includes(node.target), 'node outside frozen player cast');
    if (!actor?.alive) continue;
    const hit = referenceHit(actor, 'physical', node.amount);
    if (hit.qualifiesForCast) {
      actor.aggro = true;
      if (state.session) actor.aggroUntil = room.age + plan.ordinaryPolicy.aggroLeaseMs;
      if (!cast.qualified.includes(node.target)) cast.qualified.push(node.target);
    }
    events.push({ kind: 'player-node', target: node.target, ...hit });
  }
  if (input.settleSerial !== undefined) {
    const cast = state.playerCast;
    requireMob(cast && cast.serial === input.settleSerial, 'stale player settlement');
    for (const id of cast.qualified) {
      const actor = room.actors[id];
      if (!actor?.alive) continue;
      actor.hitCasts = (actor.hitCasts ?? 0) + 1;
      if (actor.hitCasts >= policy.playerAttackOutcome.lethalSkillHitCount) retire(room, id);
    }
    state.playerCast = null;
  }
}

const skillKey = b => b.skillId + '/' + b.level;
function canReach(actor, facing, binding, rect) {
  const box = region(actor, facing, binding.geometry ?? binding.sourceFields);
  return !box || overlaps(box, rect);
}

function selectAction(state, room, owner, actor, template, input, events) {
  if (!actor.alive || !actor.aggro || actor.cast || actor.ordinaryUntil > room.age || (actor.ready.common ?? 0) > room.age) return;
  const x = (state.rect.left + state.rect.right) / 2;
  const facing = x === actor.x ? actor.facing : x < actor.x ? 'left' : 'right';
  for (const kind of [actor.nextKind, actor.nextKind === 'skill' ? 'ordinary' : 'skill']) {
    const skill = kind === 'skill', choices = skill ? template.skillBindings : template.ordinaryAttacks;
    if (skill ? input.skillsPrepared === false : input.ordinaryPrepared === false) continue;
    const cursor = skill ? 'skillCursor' : 'ordinaryCursor';
    for (let offset = 0; offset < choices.length; offset++) {
      const i = (actor[cursor] + offset) % choices.length, b = choices[i];
      if (skill) {
        if ((actor.ready[skillKey(b)] ?? 0) > room.age || !canReach(actor, facing, b, state.rect)) continue;
      } else if (!mobOrdinaryGeometryReaches(b, { worldX: actor.x, worldY: actor.y }, facing, state.rect)) continue;
      const serial = actor.castSerial + 1;
      requireMob(Number.isSafeInteger(serial), 'source cast sequence exhausted');
      actor.castSerial = serial; actor[cursor] = (i + 1) % choices.length;
      actor.nextKind = skill ? 'ordinary' : 'skill';
      const end = room.age + b.bodyExitAgeMs;
      actor.ready.common = end + policy.commonRecoveryAfterBodyMs;
      if (skill) {
        const key = skillKey(b);
        actor.ready[key] = room.age + b.cooldownMs;
        actor.cast = { key, bindingIndex: i, serial, targetEpoch: state.contact.sceneEpoch, start: room.age, facing,
          resolved: false, release: room.age + b.releaseAgeMs, end };
        if (b.clips.effect) effect(room, owner, key, 'effect', b.clips.effect.frames.reduce((n,f) => n + f.durationMs, 0));
      } else actor.ordinaryUntil = end;
      events.push({ kind: kind + '-start', owner, action: b.action, key: skill ? skillKey(b) : b.action, serial, facing });
      return;
    }
  }
}

function applyControl(state, room, owner, actor, binding, events) {
  const session = state.session, family = binding.family;
  if (session.slots[family] || !canReach(actor, actor.cast.facing, binding, state.rect)) return;
  const p = binding.probabilityPercent;
  if (!p || (p < 100 && draw(room) >= Math.floor(p * 0x100000000 / 100))) return;
  requireMob(Number.isSafeInteger(++session.sequence), 'control application sequence exhausted');
  session.slots[family] = { family, key: skillKey(binding), sequence: session.sequence, durationMs: binding.durationMs,
    remainingMs: binding.durationMs, elapsedMs: 0, activeMotionScale: binding.activeMotionScale,
    source: { mapId: state.mapId, generation: room.generation, owner, serial: actor.cast.serial } };
  events.push({ kind: 'control-applied', family, owner, key: skillKey(binding), sequence: session.sequence });
}

/** One isolated 20 ms transaction. Requests are private scenario inputs, never live Frame events. */
export function stepReferenceEncounter(maps, prior, input = {}, motionPlans) {
  requireMob(prior.policy === REFERENCE_STAMP && maps.has(prior.mapId), 'incompatible reference encounter');
  const { contact, session: previousSession, ...mutable } = prior;
  const state = { ...structuredClone(mutable), contact }, room = state.rooms[state.mapId], events = [];
  if (previousSession) {
    const { cache, ...active } = previousSession;
    state.session = { ...structuredClone(active), cache };
  }
  const plan = maps.get(state.mapId), session = state.session;
  if (session && Object.hasOwn(input, 'rect')) {
    if (!session.bodyReady && input.rect !== null) session.bodyVisualGeneration++;
    session.bodyReady = input.rect !== null;
  }
  const available = input.ready !== false && !input.travelPending && input.targetValid !== false && (!session || session.bodyReady);
  const controls = session && skillControlView(session);
  if (session) {
    requireMob(plan.compatibilityStamp === session.mapStamp && !input.cast, 'stale plan or manual cast in automatic session');
    requireMob(input.sessionToken === undefined || input.sessionToken === session.token, 'stale skill session');
    requireMob(input.playerId === undefined || input.playerId === session.playerId, 'foreign skill target');
    requireMob(input.expectedTime === undefined || input.expectedTime === state.time, 'stale skill revision');
    const wall = input.nowMs ?? session.wallMs + TICK;
    requireMob(Number.isSafeInteger(wall) && wall >= session.wallMs, 'invalid cache clock');
    session.wallMs = wall;
    for (const [k,s] of Object.entries(session.slots)) if (s) {
      s.remainingMs -= TICK; s.elapsedMs += TICK;
      if (!s.remainingMs) session.slots[k] = null;
    }
  }
  const entries = [];
  state.time += TICK;
  room.age += TICK;
  state.arrival = null;
  if (input.rect) { validateRect(input.rect); state.rect = { ...input.rect }; }
  requireMob(!input.motion || state.movement, 'motion input requires a player movement state');
  if (state.movement && !input.acceptedTravel) advanceControlledMovement(state, plan, motionPlans?.get(plan.mapId), input, controls);
  if (input.pose) {
    const { owner, x, y, facing } = input.pose;
    requireMob(room.actors[owner]?.alive && Number.isFinite(x) && Number.isFinite(y)
      && ['left', 'right'].includes(facing), 'invalid source pose');
    Object.assign(room.actors[owner], { x, y, facing });
  }
  if (input.positiveHit) {
    const actor = room.actors[input.positiveHit];
    requireMob(actor?.alive, 'positive hit requires live source');
    actor.aggro = true;
    if (session) actor.aggroUntil = room.age + plan.ordinaryPolicy.aggroLeaseMs;
  }
  for (const id of input.retire ?? []) retire(room, id);
  room.effects = room.effects.filter(e => e.until > room.age);
  room.areas = room.areas.filter(a => a.until > room.age);
  for (const actor of Object.values(room.actors)) {
    if (actor.immunity && actor.immunity.until <= room.age) actor.immunity = null;
  }
  function dropLostTargets() {
    const x = (state.rect.left + state.rect.right) / 2;
    for (const [owner, a] of Object.entries(room.actors)) {
      if (a.aggro && (!a.alive || a.aggroUntil <= room.age || input.targetValid === false ||
          Math.hypot(x - a.x, state.rect.bottom - a.y) > plan.ordinaryPolicy.disengageDistancePx)) {
        a.aggro = false; a.aggroUntil = 0; a.cast = null; a.ordinaryUntil = 0;
        room.effects = room.effects.filter(e => e.owner !== owner || e.branch !== 'effect');
      }
    }
  }
  // An already accepted travel transaction wins over new releases in the old scene.
  const travel = input.acceptedTravel ?? (available && controls?.allowPortal && !state.playerCast && input.portalRequest);
  if (travel) {
    const target = maps.get(travel.mapId);
    requireMob(target && Number.isFinite(travel.point?.x) && Number.isFinite(travel.point?.y),
      'invalid accepted arrival');
    if (session) dropLostTargets();
    transfer(state, room, target, travel.point, plan);
  } else {
    let attacks = input;
    if (session && input.morph !== undefined && (!input.morph || controls.allowNewSkill)) {
      state.morph = !!input.morph;
      if (!state.morph) state.playerCast = null;
    }
    if (controls && !controls.allowNewSkill && input.beginPlayerCast) {
      attacks = { ...input, beginPlayerCast: null };
      events.push({ kind: 'player-cast-rejected', serial: input.beginPlayerCast.serial });
    }
    playerAttack(state, room, attacks, events, plan);
    if (session) dropLostTargets();
    // The map's authored order decides simultaneous family applications.
    const actors = session ? [...plan.placements].sort((a,b) => a.sourceOrder-b.sourceOrder || a.placementId.localeCompare(b.placementId))
      .map(p => [p.placementId, room.actors[p.placementId]]) : Object.entries(room.actors);
    for (const [owner, actor] of actors) {
      const cast = actor.cast;
      if (!cast) continue;
      if (!cast.resolved && room.age >= cast.release) {
        cast.resolved = true;
        if (!session) release(state, room, maps, owner, actor, events);
        else if (available && input.skillsPrepared !== false && cast.targetEpoch === state.contact.sceneEpoch) {
          const b = plan.templates.find(t => t.templateId === actor.templateId).skillBindings[cast.bindingIndex];
          if (Object.hasOwn(session.slots, b.family)) applyControl(state, room, owner, actor, b, events);
          else release(state, room, maps, owner, actor, events);
        }
        if (state.arrival) break;
      }
      if (room.age >= cast.end) actor.cast = null;
    }
    if (!state.arrival) {
      for (const area of room.areas) {
        const inside = (!session || session.bodyReady) && overlaps(area.box, state.rect);
        if (available && inside && !area.inside) entries.push(area);
        area.inside = inside;
      }
      if (input.cast) events.push({ kind: 'cast-request', accepted: begin(room, state, input.cast) });
      if (session && available) {
        for (const [owner, actor] of Object.entries(room.actors)) {
          if (!actor.aggro || input.busyOwners?.includes(owner)) continue;
          selectAction(state, room, owner, actor, plan.templates.find(t => t.templateId === actor.templateId), input, events);
        }
      }
    }
  }
  if (state.movement && state.arrival) requirePreparedMotion(maps.get(state.mapId), motionPlans?.get(state.mapId));
  if (session && !state.arrival && prior.morph !== state.morph) {
    state.contact = resetContactContext(state.contact, { kind: 'body' });
  }
  const { outcome, area } = settleSkillIncoming(state, room, plan, input, entries, available, REFERENCE_POLICY);
  if (area) {
    effect(room, 'player', area.key, 'affected', clipDuration(referenceLevels[area.key], 'affected'), area.owner);
    events.push({ kind: 'mist-contact', key: area.key, areaId: area.id, outcome });
  } else if (outcome) events.push({ kind: 'incoming-hit', outcome });
  return freezeDeep({ state, events, ...(controls ? { controls } : {}) });
}

/** Consume the player's existing roll once. Immunity is tracked by the skill state. */
export function referenceHit(actor, domain, rolled) {
  const { min, max, miss, knockbackAbove } = policy.playerAttackOutcome;
  requireMob(actor?.alive && ['physical', 'magic'].includes(domain) && Number.isInteger(rolled) && rolled >= min && rolled <= max,
    'invalid resolved player attack node');
  return { amount: rolled, qualifiesForCast: rolled !== miss, recoil: rolled > knockbackAbove };
}

/** Resolve frame identities and source metadata for an isolated render consumer. */
export function referenceFrame(key, branch, ageMs, loop = false) {
  const spec = referenceLevels[key];
  requireMob(spec && Number.isFinite(ageMs) && ageMs >= 0, 'invalid reference clip request');
  if (branch === 'externalSummon') {
    const frames = spec.externalCandidate?.frames;
    return frames?.[Math.floor(ageMs / policy.summon.frameMs)] ?? null;
  }
  const frames = spec.visuals.filter(f => f.path.slice(0, f.path.lastIndexOf('/')) === branch);
  if (!frames.length) return null;
  if (frames.length === 1 && frames[0].sourceDelay === null) return frames[0];
  const duration = frames.reduce((n, f) => n + f.sourceDelay, 0);
  let phase = loop ? ageMs % duration : ageMs;
  for (const frame of frames) {
    if (phase < frame.sourceDelay) return frame;
    phase -= frame.sourceDelay;
  }
  return null;
}

export function referenceScene(state, maps) {
  const room = state.rooms[state.mapId], map = maps.get(state.mapId), sprites = [];
  function compiledFrame(clip, age, loop = false) {
    let phase = loop ? age % clip.durationMs : age;
    for (const f of clip.frames) {
      if (phase < f.durationMs) return f;
      phase -= f.durationMs;
    }
    return null;
  }
  if (state.session) for (const slot of Object.values(state.session.slots)) {
    if (!slot) continue;
    const source = maps.get(slot.source.mapId);
    const t = source.placements.find(p => p.placementId === slot.source.owner).templateId;
    const binding = source.templates.find(v => v.templateId === t).skillBindings.find(b => skillKey(b) === slot.key);
    const frame = compiledFrame(binding.clips.affected, slot.elapsedMs, true);
    sprites.push({ owner: 'player', kind: 'affected', family: slot.family, x: (state.rect.left + state.rect.right) / 2,
      y: state.rect.top, frame, bitmap: frame.resource });
  }
  for (const [owner, actor] of Object.entries(room.actors)) {
    if (actor.immunity) sprites.push({ owner, kind: 'mob', x: actor.x, y: actor.y,
      frame: referenceFrame(actor.immunity.key, 'mob', 0) });
    if (actor.owner) {
      const template = map.templates.find(t => t.templateId === actor.templateId);
      const stand = template?.actions.stand;
      requireMob(stand?.frames.length, 'missing summoned template stand action');
      let phase = (room.age - actor.appeared) % stand.frames.reduce((ms, f) => ms + f.durationMs, 0);
      for (const frame of stand.frames) {
        if (phase < frame.durationMs) {
          sprites.push({ owner, kind: 'summoned-body', x: actor.x, y: actor.y, facing: actor.facing, frame });
          break;
        }
        phase -= frame.durationMs;
      }
    }
    if (!actor.cast) continue;
    if (state.session) {
      const t = map.templates.find(t => t.templateId === actor.templateId), binding = t.skillBindings[actor.cast.bindingIndex];
      const frame = compiledFrame(binding.clips.body, Math.min(binding.bodyDurationMs - 1, room.age - actor.cast.start));
      if (frame) sprites.push({ owner, kind: 'body', x: actor.x, y: actor.y, facing: actor.cast.facing, frame, bitmap: frame.resource });
      continue;
    }
    const spec = referenceLevels[actor.cast.key], binding = spec.bindings.find(b => b.templateId === actor.templateId);
    let age = room.age - actor.cast.start;
    for (const f of binding.bodyFrames) {
      if (age < f.properties.delay) {
        const action = map.preparedImages && map.templates.find(t => t.templateId === actor.templateId).actions[binding.action];
        const bitmap = action && action.frames[Number(f.frame)].resource;
        sprites.push({ owner, kind: 'body', x: actor.x, y: actor.y, facing: actor.cast.facing, frame: f,
          ...(bitmap ? { bitmap } : {}) });
        break;
      }
      age -= f.properties.delay;
    }
  }
  for (const e of room.effects) {
    const actor = room.actors[e.owner];
    const clip = !referenceLevels[e.key] && map.templates.find(t => t.templateId === actor?.templateId)
      ?.skillBindings.find(b => skillKey(b) === e.key)?.clips[e.branch];
    const frame = clip ? compiledFrame(clip, room.age - e.start) : referenceFrame(e.key, e.branch, room.age - e.start);
    if (frame) sprites.push({ owner: e.owner, kind: e.branch,
      x: actor?.x ?? (state.rect.left + state.rect.right) / 2, y: actor?.y ?? state.rect.top, frame });
  }
  for (const area of room.areas) {
    for (const tile of area.tiles) sprites.push({ owner: area.owner, kind: 'tile', x: tile.x, y: tile.y,
      frame: referenceFrame(area.key, 'tile/' + tile.variant, room.age - area.start, true) });
  }
  if (map.preparedImages) {
    for (const sprite of sprites) {
      if (sprite.bitmap) continue;
      const frameResource = sprite.frame.resource;
      const key = sprite.kind === 'externalSummon' ? 'reference/Summon/1/' + sprite.frame.index : frameResource?.key ?? frameResource;
      const ns = sprite.kind === 'summoned-body' ? 'resource.Mob' : 'resource.MobSkill';
      sprite.bitmap = map.preparedImages.find(r => r.namespace === ns && r.key === key);
      requireMob(sprite.bitmap, 'sprite image outside prepared map: ' + key);
    }
  }
  return sprites;
}
