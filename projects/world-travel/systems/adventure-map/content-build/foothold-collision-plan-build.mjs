/**
 * Node-only: build + hash-verify footholdCollisionPlan at bundle time.
 */
import { projectionHash } from "../../../../../src/content/identity/hash.mjs";
import {
  FOOTHOLD_COLLISION_PLAN_MAX_SEGMENTS,
  finiteFootholdSegment,
  validateFootholdCollisionPlan,
} from "../../../../../src/simulation/movement/foothold-collision-plan.mjs";

export { FOOTHOLD_COLLISION_PLAN_MAX_SEGMENTS };

/**
 * @param {ReadonlyArray<object>} footholds from ResolvedMapScene
 */
export function buildFootholdCollisionPlan(footholds, mapId) {
  if (!Array.isArray(footholds)) throw new TypeError("footholds must be an array");
  const tower = mapId === '221022200' && footholds.length === 798;
  if (!tower && footholds.length > FOOTHOLD_COLLISION_PLAN_MAX_SEGMENTS) {
    throw new RangeError(`foothold segment count ${footholds.length} exceeds cap ${FOOTHOLD_COLLISION_PLAN_MAX_SEGMENTS}`);
  }
  const normalized = Object.freeze(footholds.map((row) => finiteFootholdSegment({
    layer: Number(row.layer),
    platform: Number(row.platform),
    id: Number(row.id),
    x1: Number(row.x1),
    y1: Number(row.y1),
    x2: Number(row.x2),
    y2: Number(row.y2),
    prev: integerLink(row.prev),
    next: integerLink(row.next),
    force: row.force,
    drag: row.drag,
    forbidFallDown: row.forbidFallDown,
  })));
  const segments = tower ? compactTowerWalls(normalized) : normalized;
  const ids = new Set(segments.map((segment) => segment.id));
  for (const segment of segments) {
    if (segment.prev !== 0 && !ids.has(segment.prev)) {
      throw new TypeError(`foothold ${segment.id} prev ${segment.prev} does not resolve`);
    }
    if (segment.next !== 0 && !ids.has(segment.next)) {
      throw new TypeError(`foothold ${segment.id} next ${segment.next} does not resolve`);
    }
  }
  const body = Object.freeze({ formatVersion: 1, segments });
  return Object.freeze({
    ...body,
    hash: projectionHash(body),
  });
}

export function assertFootholdCollisionPlanHash(plan) {
  validateFootholdCollisionPlan(plan);
  const expect = projectionHash({ formatVersion: 1, segments: plan.segments });
  if (plan.hash !== expect) throw new TypeError("footholdCollisionPlan.hash does not match segments");
}

// The long toy-tower shaft has four vertical boundaries split into short WZ rows.
// Only the audited map may use this representation. Keep every walkable ID and
// preserve the outer prev/next links, direction and endpoints of each wall.
function compactTowerWalls(rows) {
  if (projectionHash(rows) !== 'sha256:7f6710a05591d0a673922cd900494ab4c66d4a56cf780f60c26b2ec6e5420c59') {
    throw new TypeError('Unreviewed toy tower footholds');
  }
  const byId = new Map(rows.map(row => [row.id, row]));
  const representative = new Map();
  const ends = new Map();
  const adjacent = (a,b) => a && b && a.next === b.id && b.prev === a.id
    && a.layer === b.layer && a.platform === b.platform
    && a.x1 === a.x2 && b.x1 === b.x2 && a.x2 === b.x1 && a.y2 === b.y1
    && (a.y2-a.y1)*(b.y2-b.y1) > 0;
  for (const first of rows) {
    if (first.x1 !== first.x2 || adjacent(byId.get(first.prev),first)) continue;
    let last = first;
    while (adjacent(last,byId.get(last.next))) {
      last = byId.get(last.next);
      representative.set(last.id, first.id);
    }
    ends.set(first.id, last);
  }
  const kept = rows.filter(row => !representative.has(row.id));
  if (kept.length !== 290) throw new Error('Unexpected tower wall topology');
  return Object.freeze(kept.map(row => {
    const last = ends.get(row.id) ?? row;
    return Object.freeze({...row, y2:last.y2, prev:representative.get(row.prev) ?? row.prev,
      next:representative.get(last.next) ?? last.next});
  }));
}

function integerLink(value) {
  const id = Number(value ?? 0);
  if (!Number.isSafeInteger(id)) throw new TypeError("foothold prev/next must be an integer");
  return id;
}

export function buildAndAssertFootholdCollisionPlan(footholds) {
  const plan = buildFootholdCollisionPlan(footholds);
  assertFootholdCollisionPlanHash(plan);
  return plan;
}
