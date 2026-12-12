/** Per-wire visual allocation. Never store this owner or its bindings in map snapshots. */
import { freezeDeep, id, list, number, requireMob } from "./mob-contract.mjs";
import { MOB_PLAN_LIMITS } from "./map-simulation-plan.mjs";

/** Initial counters support an existing wire epoch, not restoring cached visual state. */
export function createMobVisualAllocator({ lastSceneEpoch = -1, lastVisualSerial = 0 } = {}) {
  number(lastSceneEpoch, -1, Number.MAX_SAFE_INTEGER, true);
  number(lastVisualSerial, 0, Number.MAX_SAFE_INTEGER, true);
  let epoch = lastSceneEpoch, serial = lastVisualSerial;
  return Object.freeze({
    createScene(sceneEpoch = epoch + 1) {
      number(sceneEpoch, 0, Number.MAX_SAFE_INTEGER, true);
      requireMob(sceneEpoch > epoch, "scene epochs must increase for the lifetime of the wire");
      epoch = sceneEpoch;
      let revision = 0, retired = false, live = Object.freeze({});
      const candidates = new WeakMap();
      const assertOpen = () => requireMob(!retired, "visual scene is retired");
      function assertCandidate(candidate) {
        assertOpen();
        requireMob(candidates.has(candidate) && candidates.get(candidate) === revision, "stale or cancelled visual candidate");
        requireMob(revision < Number.MAX_SAFE_INTEGER, "visual revision exhausted");
      }
      return Object.freeze({
        sceneEpoch,
        /** Only reservation consumes counters; a failed publication can discard the candidate. */
        prepareBindings(instanceIds) {
          assertOpen(); list(instanceIds, MOB_PLAN_LIMITS.maxInstances);
          const unique = new Set();
          for (const instanceId of instanceIds) {
            id(instanceId); requireMob(!unique.has(instanceId), "duplicate business instance"); unique.add(instanceId);
          }
          const newCount = instanceIds.filter((key) => !Object.hasOwn(live, key)).length;
          requireMob(newCount <= Number.MAX_SAFE_INTEGER - serial, "visual serial exhausted");
          const bindings = {};
          for (const instanceId of instanceIds) {
            if (Object.hasOwn(live, instanceId)) bindings[instanceId] = live[instanceId];
            else {
              const prefix = `mob:e${sceneEpoch}:v${++serial}`;
              bindings[instanceId] = Object.freeze({ hostKey: `${prefix}:host`, bodyKey: `${prefix}:body`,
                sceneEpoch, actorVisualId: prefix });
            }
          }
          const candidate = freezeDeep({ sceneEpoch, bindings });
          candidates.set(candidate, revision); return candidate;
        },
        assertCandidate,
        /** Caller publishes first, then installs this prechecked candidate synchronously. */
        commitBindings(candidate) {
          assertCandidate(candidate); live = candidate.bindings;
          candidates.delete(candidate); revision++; return live;
        },
        cancelBindings(candidate) { candidates.delete(candidate); },
        getBindings() { return live; },
        isCurrent(instanceId, binding) {
          const current = Object.hasOwn(live, instanceId) ? live[instanceId] : null;
          return !retired && Boolean(current && binding && current.hostKey === binding.hostKey
            && current.bodyKey === binding.bodyKey && current.sceneEpoch === binding.sceneEpoch
            && current.actorVisualId === binding.actorVisualId);
        },
        retire() { retired = true; live = Object.freeze({}); },
      });
    },
  });
}
