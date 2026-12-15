import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { projectionHash } from '../../../../src/content/identity/hash.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../pwa/read-adventure-map-simulation-plan.mjs';

// These maps contain either the exact Retz template already admitted on floor 2 or no enemies.
// Recover source geometry independently. Keep the matching v5 policy and image envelope intact.
const geometryKeys = [
  'mapId',
  'mapEnvironment',
  'worldBounds',
  'boundsSource',
  'footholdCollisionPlan',
  'motionConfig',
  'placements',
  'routes',
  'excludedPlacements',
  'placementSourceVersion',
];

export async function easternMobs(gameRoot, fields, emptyMaps = []) {
  const maps = new Map();
  const ids = (await readFile(join(gameRoot, 'east.txt'), 'utf8')).trim().split(/\s+/u);
  for (const mapId of [...ids, ...emptyMaps]) {
    const { plan } = await buildCanonicalAdventureMapSimulationPlanContent({ gameRoot, mapId });
    const ref = fields.find(
      (f) => f.mapId === (plan.placements.length ? '222020100' : '222000000'),
    ).mobPlan;
    assert.deepEqual(
      plan.templates.map((t) => t.templateId),
      ref.templates.map((t) => t.templateId),
    );
    assert.deepEqual(plan.excludedPlacements, []);
    assert.equal(plan.placements.length, { 222020200: 13, 222020300: 15 }[mapId] ?? 0);
    const next = structuredClone(ref);
    for (const key of geometryKeys) next[key] = plan[key];
    delete next.compatibilityStamp;
    next.compatibilityStamp = projectionHash(next);
    maps.set(mapId, next);
  }
  return maps;
}
