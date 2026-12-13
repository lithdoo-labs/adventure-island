/** Offline M85-DR-02 Content candidate, deliberately separate from the shipping bundle entry. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { contentVersionOf, projectionHash } from '../../../../src/content/identity/hash.mjs';
import { requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { buildCanonicalMobOrdinaryAttackContent, assertPublishedMobOrdinaryAttackContent } from './read-mob-ordinary-attack-content.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent, MAP_SIMULATION_PLAN_NAMESPACE } from './read-adventure-map-simulation-plan.mjs';
import { buildCanonicalAdventureSkillContent } from './read-adventure-skill-content.mjs';
import { assertPublishedPlayerAttackContent } from './validate-player-attack-content.mjs';
import { M85_MAP_IDS } from '../../systems/adventure-map/content-build/mob-ordinary-attack-adoption.mjs';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
const identity = e => `${e.kind}\0${e.namespace}\0${e.key}`;
const canonicalMaps = async gameRoot => (await readFile(join(gameRoot, 'scripts/wz_fsdb/village-walk-map-ids.txt'), 'utf8')).trim().split(/\r?\n/u).sort();

export async function buildM85PreparedContent({ gameRoot = defaultRoot } = {}) {
  const mapIds = await canonicalMaps(gameRoot);
  requireMob(mapIds.length === 122 && new Set(mapIds).size === 122 && mapIds.every(id => /^[0-9]{9}$/u.test(id)), 'M8.5 requires the reviewed 122-map population');
  requireMob(JSON.stringify(mapIds) === JSON.stringify(M85_MAP_IDS), 'unreviewed M8.5 map identity');
  const ordinary = await buildCanonicalMobOrdinaryAttackContent({ gameRoot });
  const player = await buildCanonicalAdventureSkillContent({ gameRoot, playerAttackFormat: 2 });
  const entries = new Map(), maps = [], sources = new Set([...ordinary.sources, ...player.sources]);
  const add = entry => {
    const key = identity(entry), prior = entries.get(key), version = contentVersionOf(entry.bytes);
    requireMob(!prior || (prior.contentVersion === version && prior.mime === entry.mime), `conflicting Content identity ${entry.namespace}/${entry.key}`);
    if (!prior) entries.set(key, { ...entry, contentVersion: version });
  };
  ordinary.entries.forEach(add); player.entries.forEach(add);
  for (const mapId of mapIds) {
    const built = await buildCanonicalAdventureMapSimulationPlanContent({ gameRoot, mapId, formatVersion: 4, ordinaryContent: ordinary, includeResources: true });
    built.sourceEntries.forEach(add); built.resources.forEach(add); add(built.entry);
    built.sources.forEach(path => sources.add(path)); maps.push(built.plan);
  }
  return { entries: [...entries.values()].sort((a, b) => identity(a).localeCompare(identity(b))),
    maps, ordinaryPlan: ordinary.plan, sources: [...sources].sort() };
}

export const serializeM85PreparedContent = built => ({ formatVersion: 1,
  entries: built.entries.map(({ bytes, ...entry }) => ({ ...entry, body: bytes.toString('base64') })) });

/** Verifies actual serialized publication bytes; zero source-directory reads. */
export async function assertPublishedM85PreparedContent(candidate, { mapIds } = {}) {
  requireMob(candidate?.formatVersion === 1 && Array.isArray(candidate.entries), 'invalid M8.5 prepared content');
  const entries = candidate.entries;
  const ordinary = assertPublishedMobOrdinaryAttackContent(entries);
  const player = assertPublishedPlayerAttackContent(entries, { formatVersion: 2 });
  const records = entries.filter(e => e.kind === 'record' && e.namespace === MAP_SIMULATION_PLAN_NAMESPACE);
  const actualIds = records.map(e => e.key.replace(/^map\./u, '')).sort();
  requireMob(actualIds.length === 122 && new Set(actualIds).size === 122, 'incomplete published M8.5 maps');
  requireMob(JSON.stringify(actualIds) === JSON.stringify([...(mapIds ?? M85_MAP_IDS)].sort()), 'published map identity population mismatch');
  const maps = [];
  for (const entry of records) {
    const bytes = entry.bytes ?? Buffer.from(entry.body, 'base64');
    requireMob(entry.mime === 'application/json; charset=utf-8' && (!entry.contentVersion || entry.contentVersion === contentVersionOf(bytes)), 'published map record version/MIME mismatch');
    const actual = JSON.parse(bytes);
    requireMob(entry.key === `map.${actual.mapId}` && actual.formatVersion === 4, 'published map key/version mismatch');
    const rebuilt = await buildCanonicalAdventureMapSimulationPlanContent({ mapId: actual.mapId, formatVersion: 4,
      publishedEntries: entries, includeResources: true });
    requireMob(bytes.equals(rebuilt.entry.bytes), `published map plan differs from final source/resource bytes: ${actual.mapId}`);
    maps.push(rebuilt.plan);
  }
  return { maps, ordinaryPlan: ordinary.plan, playerAttackPlan: player,
    contentStamp: projectionHash(entries.map(e => ({ identity: identity(e), contentVersion: contentVersionOf(e.bytes ?? Buffer.from(e.body, 'base64')) })).sort((a, b) => a.identity.localeCompare(b.identity))) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  requireMob(args.length === 2 && args[0] === '--out', 'usage: node scripts/pwa/build-m85-prepared-content.mjs --out <new-file.json>');
  const built = await buildM85PreparedContent(), serialized = serializeM85PreparedContent(built);
  const checked = await assertPublishedM85PreparedContent(JSON.parse(JSON.stringify(serialized)), { mapIds: built.maps.map(p => p.mapId) });
  await writeFile(resolve(args[1]), JSON.stringify(serialized), { flag: 'wx' });
  console.log(JSON.stringify({ maps: checked.maps.length, entries: built.entries.length, contentStamp: checked.contentStamp,
    ordinaryStamp: checked.ordinaryPlan.compatibilityStamp }));
}
