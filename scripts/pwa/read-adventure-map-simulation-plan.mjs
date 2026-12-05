/** Build-time Mob plan and exact input provenance for the shipping PWA closure. */
import { readFile, realpath, lstat } from "node:fs/promises";
import { resolve, join, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { contentVersionOf, projectionHash } from "../../components/ms-map-adapter/src/hash.mjs";
import { resolveBounds } from "../../components/ms-map-adapter/src/bounds.mjs";
import { buildFootholdCollisionPlan } from "../../systems/adventure-map/foothold-collision-plan-build.mjs";
import { buildMapSimulationPlan, deriveMobMotionConfig, assertMapSimulationPlanHash } from "../../systems/adventure-map/map-simulation-plan-build.mjs";
import { requireMob } from "../../systems/adventure-map/mob-contract.mjs";

const defaultRoot = fileURLToPath(new URL("../../", import.meta.url));
export const MAP_SIMULATION_PLAN_NAMESPACE = "struct.AdventureMapSimulationPlan";
const jsonLines = (bytes) => bytes.toString("utf8").trim().split(/\r?\n/u).filter(Boolean).map((line) => JSON.parse(line));

export async function buildCanonicalAdventureMapSimulationPlanContent({ gameRoot = defaultRoot, mapId, explicitDepthAnchor, includeResources = false } = {}) {
  requireMob(typeof mapId === "string" && /^\d{9}$/u.test(mapId), "mapId must be canonical");
  const root = await realpath(join(resolve(gameRoot), "content", "[FSDB]adventure"));
  const sources = new Set();
  async function read(key, optional = false) {
    const path = join(root, key);
    try {
      const actual = await realpath(path), inside = relative(root, actual), facts = await lstat(path);
      requireMob(inside && !isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`)
        && facts.isFile() && !facts.isSymbolicLink(), "FSDB input must be a regular contained file");
      const bytes = await readFile(actual);
      sources.add(`content/[FSDB]adventure/${key}`);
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
    const [recordBytes, frameBytes] = await Promise.all([
      read(`[struct]mob.Mob/mob.${templateId}.json`), read(`[group]mob.ActionFrame/mob.${templateId}.jsonl`),
    ]);
    const record = JSON.parse(recordBytes), frames = jsonLines(frameBytes), resources = new Map();
    requireMob(record.mobId === templateId, "template record identity mismatch");
    const actions = [...(record.actions.includes("fly") ? ["fly"] : record.actions.includes("move") ? ["stand", "move"] : ["stand"]), "hit1", "die1"];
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
    templateSources.push({ record, frames, resources,
      contentStamp: projectionHash({ recordVersion: contentVersionOf(recordBytes), frameVersion: contentVersionOf(frameBytes) }) });
  }
  const plan = buildMapSimulationPlan({ mapId, worldBounds: bounds.sourceBounds, boundsSource: bounds.source,
    mapEnvironment: { swim: map.info.swim ?? 0, contentVersion: contentVersionOf(mapBytes) },
    footholdCollisionPlan: buildFootholdCollisionPlan(footholds), explicitDepthAnchor,
    motionConfig: deriveMobMotionConfig(physics, contentVersionOf(physicsBytes)), placements, templateSources,
    placementSourceVersion: placementBytes === null ? projectionHash({ status: "source-absent" }) : contentVersionOf(placementBytes) });
  assertMapSimulationPlanHash(plan);
  const admitted = new Set(plan.templates.flatMap((t) => Object.values(t.actions).flatMap((a) => a.frames.map((f) => f.resource.key))));
  return { plan, sources: Object.freeze([...sources].sort()),
    resources: [...imageEntries.values()].filter((entry) => admitted.has(entry.key)).sort((a, b) => a.key < b.key ? -1 : 1),
    entry: { kind: "record", namespace: MAP_SIMULATION_PLAN_NAMESPACE, key: `map.${mapId}`,
    mime: "application/json; charset=utf-8", bytes: Buffer.from(JSON.stringify(plan), "utf8") } };
}
