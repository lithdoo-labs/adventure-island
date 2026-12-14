/** Build-time Mob plan and exact input provenance for the shipping PWA closure. */
import { readFile, realpath, lstat } from "node:fs/promises";
import { resolve, join, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { contentVersionOf, projectionHash } from "../../../../src/content/identity/hash.mjs";
import { resolveBounds } from "../../../../src/content/map/bounds.mjs";
import { buildFootholdCollisionPlan } from "../../systems/adventure-map/content-build/foothold-collision-plan-build.mjs";
import { buildMapSimulationPlan, deriveMobMotionConfig, assertMapSimulationPlanHash } from "../../systems/adventure-map/content-build/map-simulation-plan-build.mjs";
import { requireMob } from "../../systems/adventure-map/combat/mob/mob-contract.mjs";
import { buildCanonicalMobOrdinaryAttackContent, assertPublishedMobOrdinaryAttackContent, ordinaryEntryIdentity, ordinaryPublishedBodyBytes, readReviewedOrdinarySourceBytes } from './read-mob-ordinary-attack-content.mjs';
import { ORDINARY_SOURCE_VERSIONS } from '../../systems/adventure-map/content-build/mob-ordinary-attack-adoption.mjs';
import { assertOrdinarySourceBytes } from '../../systems/adventure-map/content-build/mob-ordinary-attack-plan-build.mjs';

const defaultRoot = fileURLToPath(new URL("../../", import.meta.url));
export const MAP_SIMULATION_PLAN_NAMESPACE = "struct.AdventureMapSimulationPlan";
const jsonLines = (bytes) => bytes.toString("utf8").trim().split(/\r?\n/u).filter(Boolean).map((line) => JSON.parse(line));

export async function buildCanonicalAdventureMapSimulationPlanContent({ gameRoot = defaultRoot, mapId, explicitDepthAnchor, includeResources = false,
  formatVersion = 3, ordinaryContent, publishedEntries } = {}) {
  requireMob(typeof mapId === "string" && /^\d{9}$/u.test(mapId), "mapId must be canonical");
  requireMob([3, 4].includes(formatVersion), 'unsupported map plan version');
  requireMob(formatVersion === 4 || (!ordinaryContent && !publishedEntries), 'M8.5 source closure requires explicit map v4');
  const ordinary = formatVersion === 4 ? (ordinaryContent ? assertPublishedMobOrdinaryAttackContent(ordinaryContent.entries)
    : publishedEntries ? assertPublishedMobOrdinaryAttackContent(publishedEntries) : await buildCanonicalMobOrdinaryAttackContent({ gameRoot })) : null;
  const root = publishedEntries ? null : await realpath(join(resolve(gameRoot), "content", "[FSDB]adventure"));
  const sources = new Set(), sourceEntries = new Map();
  const published = publishedEntries ? new Map(publishedEntries.map(e => [`${e.kind}\0${e.namespace}\0${e.key}`, e])) : null;
  async function read(key, optional = false) {
    if (published) {
      const ref = ordinaryEntryIdentity(key), entry = published.get(`${ref.kind}\0${ref.namespace}\0${ref.key}`);
      if (optional && !entry) return null;
      requireMob(entry, `missing published map source ${key}`);
      const bytes = entry.bytes ?? Buffer.from(entry.body, 'base64');
      if (Object.hasOwn(ORDINARY_SOURCE_VERSIONS, key)) assertOrdinarySourceBytes(key, bytes, { published: true });
      requireMob(entry.mime === ref.mime && (entry.contentVersion === undefined || entry.contentVersion === contentVersionOf(bytes)), 'published map source MIME/version mismatch');
      sources.add(`content/[FSDB]adventure/${key}`); sourceEntries.set(key, { ...ref, bytes }); return bytes;
    }
    const path = join(root, key);
    try {
      const actual = await realpath(path), inside = relative(root, actual), facts = await lstat(path);
      requireMob(inside && !isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`)
        && facts.isFile() && !facts.isSymbolicLink(), "FSDB input must be a regular contained file");
      let bytes = await readFile(actual);
      if (formatVersion === 4 && Object.hasOwn(ORDINARY_SOURCE_VERSIONS, key)) {
        bytes = readReviewedOrdinarySourceBytes(key, bytes);
        assertOrdinarySourceBytes(key, bytes);
      }
      sources.add(`content/[FSDB]adventure/${key}`);
      if (formatVersion === 4 && !Object.hasOwn(ORDINARY_SOURCE_VERSIONS, key)) sourceEntries.set(key, { ...ordinaryEntryIdentity(key), bytes });
      return bytes;
    } catch (error) {
      if (optional && error.code === "ENOENT") return null;
      throw error;
    }
  }
  const imageEntries = new Map();
  const [mapBytes, footholdBytes, placementBytes, physicsBytes] = await Promise.all([
    read(`[struct]map.Map/map.${mapId}.json`), read(`[group]map.Foothold/map.${mapId}.jsonl`),
    read(`[group]mob.Placement/map.${mapId}.jsonl`, true), read("[struct]physics.Default/physics.default.json"),
  ]);
  const map = JSON.parse(mapBytes), physics = JSON.parse(physicsBytes);
  requireMob(map.mapId === mapId, "map record identity mismatch");
  const footholds = jsonLines(footholdBytes), placements = placementBytes === null ? [] : jsonLines(placementBytes);
  const { bounds } = resolveBounds(map, footholds, mapId); requireMob(bounds, "missing map bounds");
  const templateSources = [];
  // Per-build dedup only. Nothing retains templates from previously built maps.
  for (const templateId of [...new Set(placements.filter((p) => p.hide !== 1).map((p) => p.id))].sort()) {
    requireMob(typeof templateId === "string" && /^\d{7}$/u.test(templateId), "invalid template id");
    const [recordBytes, rawFrameBytes] = await Promise.all([
      read(`[struct]mob.Mob/mob.${templateId}.json`), read(`[group]mob.ActionFrame/mob.${templateId}.jsonl`),
    ]);
    const record = JSON.parse(recordBytes);
    const frameBytes = formatVersion === 4 ? ordinaryPublishedBodyBytes(record, rawFrameBytes) : rawFrameBytes;
    const frames = jsonLines(frameBytes), resources = new Map();
    requireMob(record.mobId === templateId, "template record identity mismatch");
    const actions = [...(record.actions.includes("fly") ? ["fly"] : record.actions.includes("move") ? ["stand", "move"] : ["stand"]), "hit1", "die1"];
    const ordinaryTemplate = ordinary?.plan.templates.find(t => t.templateId === templateId);
    if (formatVersion === 4) {
      requireMob(ordinaryTemplate, 'unreviewed map template');
      actions.push(...ordinaryTemplate.ordinaryAttacks.map(a => a.action));
    }
    for (const frame of frames.filter((f) => actions.includes(f.action))) {
      const key = frame.resource;
      requireMob(typeof key === "string" && /^mob\/[0-9]+\/[a-zA-Z0-9]+\/[0-9]+$/u.test(key), "invalid Mob resource path");
      if (resources.has(key)) continue;
      const bytes = await read(`[resource]Mob/${key}.png`);
      requireMob(bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        && bytes.readUInt32BE(8) === 13 && bytes.toString("ascii", 12, 16) === "IHDR", "invalid PNG header");
      resources.set(key, { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), contentVersion: contentVersionOf(bytes) });
      if (includeResources) imageEntries.set(key, { kind: "resource", namespace: "resource.Mob", key, mime: "image/png", bytes });
    }
    if (ordinaryTemplate) for (const attack of ordinaryTemplate.ordinaryAttacks) for (const clip of Object.values(attack.clips)) for (const frame of clip.frames) {
      const key = frame.resource.key;
      if (resources.has(key)) continue;
      const bytes = await read(`[resource]Mob/${key}.png`), version = contentVersionOf(bytes);
      requireMob(bytes.length >= 24 && bytes.readUInt32BE(16) === frame.width && bytes.readUInt32BE(20) === frame.height
        && version === frame.resource.contentVersion, 'ordinary auxiliary image/source mismatch');
      resources.set(key, { width: frame.width, height: frame.height, contentVersion: version });
      if (includeResources) imageEntries.set(key, { kind: 'resource', namespace: 'resource.Mob', key, mime: 'image/png', bytes });
    }
    templateSources.push({ record, frames, resources,
      contentStamp: projectionHash({ recordVersion: contentVersionOf(recordBytes), frameVersion: contentVersionOf(frameBytes) }) });
  }
  const plan = buildMapSimulationPlan({ mapId, worldBounds: bounds.sourceBounds, boundsSource: bounds.source,
    mapEnvironment: { swim: map.info.swim ?? 0, contentVersion: contentVersionOf(mapBytes) },
    footholdCollisionPlan: buildFootholdCollisionPlan(footholds, mapId), explicitDepthAnchor,
    motionConfig: deriveMobMotionConfig(physics, contentVersionOf(physicsBytes)), placements, templateSources,
    placementSourceVersion: placementBytes === null ? projectionHash({ status: "source-absent" }) : contentVersionOf(placementBytes),
    formatVersion, ...(ordinary ? { ordinaryPlan: ordinary.plan } : {}) });
  assertMapSimulationPlanHash(plan);
  const admitted = new Set(plan.templates.flatMap((t) => Object.values(t.actions).flatMap((a) => a.frames.map((f) => f.resource.key))));
  if (formatVersion === 4) for (const template of plan.templates) for (const ref of template.auxiliaryResources) admitted.add(ref.key);
  return { plan, sources: Object.freeze([...sources].sort()),
    ...(formatVersion === 4 ? { sourceEntries: [...sourceEntries.values()] } : {}),
    resources: [...imageEntries.values()].filter((entry) => admitted.has(entry.key)).sort((a, b) => a.key < b.key ? -1 : 1),
    entry: { kind: "record", namespace: MAP_SIMULATION_PLAN_NAMESPACE, key: `map.${mapId}`,
    mime: "application/json; charset=utf-8", bytes: Buffer.from(JSON.stringify(plan), "utf8") } };
}
