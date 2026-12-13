/** Pure, bounded inactive-map cache. The owner installs a returned value only after commit. */
import { freezeDeep, number, record, requireMob, stamp } from "../combat/mob/mob-contract.mjs";
import { copyMapRuntimeSnapshot } from "./map-runtime-state.mjs";
import { validateMapSimulationPlan } from "./map-simulation-plan.mjs";
import { captureNpcSnapshot } from '../npc/npc-runtime-state.mjs';

export const MAP_STATE_CACHE_DEVELOPMENT_CONFIG = Object.freeze({ maxInactiveMaps: 3, inactiveTtlMs: 300000 });
const ownedCaches = new WeakSet();
function owned(value) { freezeDeep(value); ownedCaches.add(value); return value; }
function assertCache(cache, now) {
  requireMob(ownedCaches.has(cache), "cache must be created by createMapStateCache");
  number(now, cache.lastMutationMs);
}
const enabled = (cache) => cache.config.maxInactiveMaps > 0 && cache.config.inactiveTtlMs > 0;
const expired = (cache, entry, now) => now - entry.leftAtMs >= cache.config.inactiveTtlMs;

export function createMapStateCache(config) {
  record(config, ["maxInactiveMaps", "inactiveTtlMs"]);
  number(config.maxInactiveMaps, 0, 16, true); number(config.inactiveTtlMs, 0, 3600000, true);
  return owned({ config: { ...config }, entries: [], serial: 0, lastMutationMs: 0 });
}

/** A read never removes a target, advances LRU or refreshes TTL. */
export function peek(cache, mapId, compatibilityStamp, now) {
  assertCache(cache, now); stamp(compatibilityStamp);
  requireMob(typeof mapId === "string" && /^\d{9}$/u.test(mapId), "invalid lookup map");
  if (!enabled(cache)) return Object.freeze({ kind: "miss", reason: "disabled" });
  const entry = cache.entries.find((e) => e.mapId === mapId);
  const reason = !entry ? "absent" : expired(cache, entry, now) ? "expired"
    : entry.compatibilityStamp !== compatibilityStamp ? "incompatible" : null;
  return reason ? Object.freeze({ kind: "miss", reason }) : Object.freeze({ kind: "hit", entryRevision: entry.entryRevision, entry });
}

/** Source is the just-captured final state, not an early travel-preparation snapshot. */
export function planTransition(cache, { sourcePlan, sourceSnapshot, targetMapId,sourceNpc,
  captureSidecars = () => sourceNpc ? {npcSidecar:{plan:sourceNpc.plan,snapshot:captureNpcSnapshot(sourceNpc.plan,sourceNpc.state)}} : {} }, now) {
  assertCache(cache, now);
  requireMob(typeof targetMapId === "string" && /^\d{9}$/u.test(targetMapId), "invalid target map");
  const plan = validateMapSimulationPlan(sourcePlan);
  // Same-map portals do not capture/reset/reinsert the current population.
  if (plan.mapId === targetMapId) return pruneMapStateCache(cache, now);
  if (!enabled(cache)) return owned({ ...cache, entries: [], lastMutationMs: now });
  const snapshot = copyMapRuntimeSnapshot(plan, sourceSnapshot);
  requireMob(cache.serial < Number.MAX_SAFE_INTEGER, "cache revision exhausted");
  const serial = cache.serial + 1;
  const entry = { mapId: plan.mapId, compatibilityStamp: plan.compatibilityStamp, entryRevision: serial,
    leftAtMs: now, lruSerial: serial, plan, snapshot, ...captureSidecars() };
  const entries = cache.entries.filter((e) => e.mapId !== targetMapId && e.mapId !== plan.mapId && !expired(cache, e, now));
  entries.push(entry);
  entries.sort((a, b) => a.lruSerial - b.lruSerial);
  return owned({ ...cache, entries: entries.slice(-cache.config.maxInactiveMaps), serial, lastMutationMs: now });
}

/** One owner may call this on its low-frequency cleanup cadence; no timer is created here. */
export function pruneMapStateCache(cache, now) {
  assertCache(cache, now);
  return owned({ ...cache, entries: enabled(cache) ? cache.entries.filter((e) => !expired(cache, e, now)) : [], lastMutationMs: now });
}

export function clearMapStateCache(cache, now) {
  assertCache(cache, now);
  return owned({ ...cache, entries: [], lastMutationMs: now });
}
