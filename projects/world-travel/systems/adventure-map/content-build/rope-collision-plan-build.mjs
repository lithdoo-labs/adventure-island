/**
 * Node-only: build and hash-verify ropeCollisionPlan at bundle time.
 */
import { projectionHash } from "../../../../../src/content/identity/hash.mjs";
import {
  SOURCE_ABSENT,
  SOURCE_EMPTY,
  SOURCE_PRESENT,
} from "../../../../../src/content/map/status.mjs";
import {
  ROPE_COLLISION_PLAN_MAX_SEGMENTS,
  finiteRopeSegment,
  validateRopeCollisionPlan,
} from "../../../../../src/simulation/movement/rope-collision-plan.mjs";

export { ROPE_COLLISION_PLAN_MAX_SEGMENTS };

/**
 * @param {string} mapId
 * @param {ReadonlyArray<object>} ropes from ResolvedMapScene
 * @param {string} groupStatus adapter groupStatus.rope
 * @param {{ groupFileKey: string, contentVersion: string | null }} source
 */
export function buildRopeCollisionPlan(mapId, ropes, groupStatus, source) {
  if (groupStatus === SOURCE_EMPTY) {
    throw new TypeError(`map ${mapId} [group]map.Rope is SOURCE_EMPTY - fail-closed`);
  }
  if (groupStatus === SOURCE_ABSENT) {
    const body = Object.freeze({
      formatVersion: 1,
      groupStatus: SOURCE_ABSENT,
      source: Object.freeze({
        groupFileKey: source.groupFileKey,
        contentVersion: null,
      }),
      segments: Object.freeze([]),
    });
    const plan = Object.freeze({ ...body, hash: projectionHash(body) });
    assertRopeCollisionPlanHash(plan);
    return plan;
  }
  if (groupStatus !== SOURCE_PRESENT) {
    throw new TypeError(`map ${mapId} rope group status ${groupStatus} is not publishable`);
  }
  if (!Array.isArray(ropes)) throw new TypeError("ropes must be an array");
  if (ropes.length > ROPE_COLLISION_PLAN_MAX_SEGMENTS) {
    throw new RangeError(`rope segment count ${ropes.length} exceeds cap ${ROPE_COLLISION_PLAN_MAX_SEGMENTS}`);
  }
  // The source hash includes the reversed rung. Only omit the exact unusable
  // source entry from the grab index, retaining every other id and order.
  const usable = ropes.filter(row => {
    if (row.l !== 1 || row.uf !== 0) return true;
    if (mapId === "222020400" && row.sourceOrder === 0 && row.id === 1 &&
        row.x === 218 && row.y1 === -23 && row.y2 === -55 && row.page === 5) return false;
    if (mapId === "221040000" && row.sourceOrder === 1 && row.id === 2 &&
        row.x === -2312 && row.y1 === 763 && row.y2 === 761 && row.page === 6) return false;
    return true;
  });
  const segments = Object.freeze(usable.map((row) => finiteRopeSegment({
    stableId: row.stableId,
    sourceOrder: Number(row.sourceOrder),
    x: Number(row.x),
    y1: Number(row.y1),
    y2: Number(row.y2),
    l: Number(row.l),
    uf: Number(row.uf),
    page: Number(row.page),
    id: Number(row.id),
  })));
  const body = Object.freeze({
    formatVersion: 1,
    groupStatus: SOURCE_PRESENT,
    source: Object.freeze({
      groupFileKey: source.groupFileKey,
      contentVersion: source.contentVersion,
    }),
    segments,
  });
  const plan = Object.freeze({ ...body, hash: projectionHash(body) });
  assertRopeCollisionPlanHash(plan);
  return plan;
}

export function assertRopeCollisionPlanHash(plan) {
  validateRopeCollisionPlan(plan);
  const expect = projectionHash({
    formatVersion: 1,
    groupStatus: plan.groupStatus,
    source: plan.source,
    segments: plan.segments,
  });
  if (plan.hash !== expect) throw new TypeError("ropeCollisionPlan.hash does not match body");
}
