/** Check western geometry, NPC placements and basic monster projections independently of combat. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildNpc } from './build-corridor.mjs';
import { readReviewedBaseline } from '../test-hub/reviewed-baseline.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent as buildMobs } from '../pwa/read-adventure-map-simulation-plan.mjs';
import assert from 'node:assert/strict';
import { buildCanonicalAdventureFieldPlanContent as build } from '../pwa/read-adventure-field-plan.mjs';
import { validateFieldTree } from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import { finiteFootholdSegment } from '../../../../src/simulation/movement/foothold-collision-plan.mjs';
import {
  sweepAirMotion,
  physicalBoundsFromFootholds,
} from '../../../../src/simulation/movement/movement-dynamics.mjs';
import { resolveTravelTarget } from '../../systems/adventure-map/portal/logic/portal-target-resolve.mjs';

const gameRoot = process.argv[2];
const route = JSON.parse(
  await readFile(new URL('../../design/references/M9-HELIOS-ROUTE.json', import.meta.url)),
);
const publishedMapIds = ['220000000', ...route.west.map(String)];
const indexes = new Map();
let probes = 0;
const actors = JSON.parse(await readFile(join(gameRoot, 'npc.json')));
const baseline = await readReviewedBaseline();
const plans = baseline.content
  .filter((e) => e.namespace === 'struct.AdventureNpcMapPlan')
  .map((e) => JSON.parse(Buffer.from(e.body, 'base64')));
const reference = plans.find((n) => n.mapId === '222000000');
const known = new Map(plans.flatMap((n) => n.templates.map((t) => [t.templateId, t])));
const monsters = new Set();
let residents = 0,
  placements = 0;

async function checkWalls(compact) {
  const path = join(gameRoot, 'content/[FSDB]adventure/[group]map.Foothold/map.221022200.jsonl');
  const original = (await readFile(path, 'utf8'))
    .trim()
    .split(/\r?\n/u)
    .map(JSON.parse)
    .map(finiteFootholdSegment);
  const floors = (rows) => rows.filter((s) => s.x1 !== s.x2).map(({ prev, next, ...r }) => r);
  assert.deepEqual(floors(compact), floors(original));
  assert.deepEqual(physicalBoundsFromFootholds(compact), physicalBoundsFromFootholds(original));
  assert.equal(floors(compact).length, 284);
  assert.equal(compact.length, 290);
  // Sweep both sides of every original joint and the middle of every wall.
  for (const s of original.filter((row) => row.x1 === row.x2)) {
    for (const y of [s.y1, s.y2, (s.y1 + s.y2) / 2]) {
      for (const dx of [-6, 6]) {
        for (const dy of [-8, 0, 8]) {
          const probe = (segments) =>
            sweepAirMotion({
              segments,
              x0: s.x1 - dx,
              y0: y - dy,
              x1: s.x1 + dx,
              y1: y + dy,
              velocityX0: 100 * dx,
              velocityX1: 100 * dx,
              velocityY0: 100 * dy,
              velocityY1: 100 * dy,
              contactPlatform: s.platform,
              spacePlatform: 0,
              horizontalInput: Math.sign(dx),
              remainingMs: 20,
            });
          const a = probe(original),
            b = probe(compact);
          for (const k of ['worldX', 'worldY', 'velocityX', 'velocityY'])
            assert.ok(Math.abs(a[k] - b[k]) < 1e-6, JSON.stringify({ s, y, dx, dy, a, b }));
          assert.equal(a.grounded, b.grounded);
          assert.equal(a.landed, b.landed);
          assert.equal(a.segment?.id, b.segment?.id);
          probes++;
        }
      }
    }
  }
}

for (const mapId of publishedMapIds) {
  const { plan } = await build({
    gameRoot,
    repoRoot: gameRoot,
    mapId,
    publishedMapIds,
    viewport: { width: 1000, height: 700 },
  });
  assert.ok(validateFieldTree(plan.root).ok, mapId);
  indexes.set(mapId, plan.portalLogicalIndex);
  if (mapId !== '220000000') {
    const { plan: mob } = await buildMobs({ gameRoot, mapId });
    // Mob route evaluation sorts by ID. Field collision keeps authored iteration order.
    const ordered = (p) => [...p.segments].sort((a, b) => a.id - b.id);
    assert.equal(mob.footholdCollisionPlan.hash, plan.footholdCollisionPlan.hash);
    assert.deepEqual(ordered(mob.footholdCollisionPlan), ordered(plan.footholdCollisionPlan));
    assert.deepEqual(mob.excludedPlacements, []);
    for (const t of mob.templates) monsters.add(t.templateId);
    placements += mob.placements.length;
    const npc = buildNpc(plan, { mapId, ...actors[mapId] }, reference, known, 'm9-west-v1');
    residents += npc.placements.length;
  }
  if (mapId === '221022200') await checkWalls(plan.footholdCollisionPlan.segments);
}
let crossings = 0;
function check(a, b, [source, target]) {
  const entry = indexes.get(String(a)).entries.find((p) => p.name === source);
  assert.equal(entry.targetMap, b);
  const landing = resolveTravelTarget(entry, indexes.get(String(b)));
  assert.ok(landing.ok, source);
  assert.equal(landing.portal.name, target);
  crossings++;
}
for (const link of route.walkingLinks.filter((edge) => route.west.includes(edge.b))) {
  check(link.a, link.b, link.forward);
  check(link.b, link.a, link.reverse);
}
assert.equal(crossings, 98);
assert.equal(residents, 42);
assert.equal(placements, 771);
assert.equal(monsters.size, 14);
console.log({ maps: indexes.size, crossings, probes, residents, placements, monsters: monsters.size });
