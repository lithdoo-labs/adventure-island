/** Isolated DR-03 departure snapshots. Session controls and transient casts never belong to a room. */
import { projectionHash } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';
import { freezeDeep, requireMob, record } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { MAP_STATE_CACHE_DEVELOPMENT_CONFIG as limits } from '../../systems/adventure-map/map/map-state-cache.mjs';
import { wordAt } from '../../systems/adventure-map/combat/mob/mob-skill-random.mjs';

const integer = (n, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const tick = n => integer(n) && n % 20 === 0;
function validateRoom(plan, room) {
  record(room, ['age','serial','randomSeed','random','randomCursor','tileRandom','tileCursor','generation','actors','areas','effects']);
  requireMob(tick(room.age) && integer(room.serial) && integer(room.generation) && room.generation > 0
    && [room.randomSeed, room.random, room.tileRandom].every(n => integer(n, 0xffffffff))
    && [room.randomCursor, room.tileCursor].every(n => integer(n))
    && room.random === wordAt(room.randomSeed, room.randomCursor)
    && room.tileRandom === wordAt((room.randomSeed ^ 0xb16c285f) >>> 0, room.tileCursor)
    && Array.isArray(room.areas) && !room.areas.length && Array.isArray(room.effects) && !room.effects.length, 'invalid departure clock or transient');
  requireMob(room.actors && Object.getPrototypeOf(room.actors) === Object.prototype, 'invalid departure population record');
  const placements = new Map(plan.placements.map(p => [p.placementId, p]));
  const templates = new Map(plan.templates.map(t => [t.templateId, t]));
  for (const id of placements.keys()) requireMob(Object.hasOwn(room.actors, id), 'missing authored population');
  const population = Object.entries(room.actors), children = new Map();
  requireMob(population.length <= placements.size + 80, 'invalid departure population');
  for (const [id,a] of population) {
    record(a, ['templateId','x','y','facing','alive','aggro','ready','cast','immunity','owner',
      'skillCursor','ordinaryCursor','castSerial','nextKind','ordinaryUntil','aggroUntil'],
      ['hitCasts','appeared','footholdId']);
    const t = templates.get(a.templateId), p = placements.get(id);
    requireMob(t && (p ? a.owner === null && p.templateId === a.templateId : typeof a.owner === 'string')
      && [a.x,a.y].every(Number.isFinite) && ['left','right'].includes(a.facing)
      && typeof a.alive === 'boolean' && typeof a.aggro === 'boolean' && tick(a.aggroUntil)
      && (!a.aggro || a.alive && a.aggroUntil > room.age)
      && a.cast === null && a.ordinaryUntil === 0 && ['skill','ordinary'].includes(a.nextKind)
      && integer(a.castSerial) && integer(a.hitCasts ?? 0, 3) && (!a.alive || (a.hitCasts ?? 0) < 3)
      && integer(a.skillCursor, Math.max(0,t.skillBindings.length-1))
      && integer(a.ordinaryCursor, Math.max(0,t.ordinaryAttacks.length-1)), 'invalid snapshot actor');
    if (!p) {
      const owner = room.actors[a.owner], prefix = 'summon:' + a.owner + ':';
      const serial = Number(id.slice(prefix.length));
      requireMob(owner?.alive && owner.templateId === '8220001' && a.templateId === '5100000' && a.alive
        && id === prefix + serial && integer(serial, room.serial) && serial > 0 && tick(a.appeared) && a.appeared <= room.age
        && plan.footholdCollisionPlan.segments.some(f => f.id === a.footholdId), 'invalid summoned instance');
      children.set(a.owner, (children.get(a.owner) ?? 0) + 1);
    }
    requireMob(a.ready && Object.getPrototypeOf(a.ready) === Object.prototype, 'invalid cooldown record');
    for (const [key,end] of Object.entries(a.ready)) {
      const b = t.skillBindings.find(b => key === b.skillId + '/' + b.level);
      const bound = key === 'common' ? Math.max(0, ...t.skillBindings.map(b=>b.bodyExitAgeMs),
        ...t.ordinaryAttacks.map(b=>b.bodyExitAgeMs)) + 1000 : b?.cooldownMs;
      requireMob(tick(end) && bound !== undefined && end <= room.age + bound, 'invalid snapshot cooldown');
    }
    if (a.immunity !== null) {
      record(a.immunity, ['key','domain','until']);
      const b = t.skillBindings.find(b => a.immunity.key === b.skillId + '/' + b.level);
      requireMob(a.alive && b && ['physical','magic'].includes(b.family) && b.family === a.immunity.domain
        && tick(a.immunity.until) && a.immunity.until > room.age && a.immunity.until <= room.age + b.sourceFields.time * 1000,
      'invalid snapshot immunity');
    }
  }
  requireMob([...children.values()].every(n => n <= 30) && (!children.size || population.filter(([,a]) => a.alive).length <= 80),
    'invalid summon quota');
}

export function captureSkillDeparture(plan, room, token) {
  const copy = structuredClone(room);
  copy.areas = []; copy.effects = [];
  for (const actor of Object.values(copy.actors)) { actor.cast = null; actor.ordinaryUntil = 0; }
  validateRoom(plan, copy);
  const payload = { kind: 'm86-skill-departure', formatVersion: 5, mapId: plan.mapId, compatibilityStamp: plan.compatibilityStamp,
    sessionToken: token, room: copy };
  return freezeDeep({ ...payload, stateStamp: projectionHash(payload) });
}

export function restoreSkillDeparture(plan, snapshot, token) {
  if (snapshot?.kind !== 'm86-skill-departure' || snapshot.formatVersion !== 5 || snapshot.mapId !== plan.mapId
      || snapshot.compatibilityStamp !== plan.compatibilityStamp || snapshot.sessionToken !== token) return null;
  record(snapshot, ['kind','formatVersion','mapId','compatibilityStamp','sessionToken','room','stateStamp']);
  const { stateStamp, ...payload } = snapshot;
  requireMob(stateStamp === projectionHash(payload), 'snapshot checksum mismatch');
  validateRoom(plan, snapshot.room);
  return structuredClone(snapshot.room);
}

export function switchSkillRoom(state, sourcePlan, destination, createRoom) {
  const session = state.session, cache = session.cache;
  const source = state.rooms[sourcePlan.mapId];
  const departure = captureSkillDeparture(sourcePlan, source, session.token);
  const valid = cache.filter(e => session.wallMs - e.leftAt < limits.inactiveTtlMs);
  if (sourcePlan.mapId === destination.mapId) {
    session.cache = valid;
    state.rooms = { [destination.mapId]: restoreSkillDeparture(destination, departure, session.token) };
    return;
  }
  const target = valid.find(e => e.snapshot.mapId === destination.mapId);
  const restored = target && restoreSkillDeparture(destination, target.snapshot, session.token);
  let room = restored;
  if (!room) {
    requireMob(Number.isSafeInteger(session.lastGeneration + 1), 'generation exhausted');
    room = createRoom(destination, state.seed, ++session.lastGeneration);
  }
  session.cache = valid.filter(e => e !== target && e.snapshot.mapId !== sourcePlan.mapId)
    .concat({ leftAt: session.wallMs, snapshot: departure }).slice(-limits.maxInactiveMaps);
  state.rooms = { [destination.mapId]: room };
}
