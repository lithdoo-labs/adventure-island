/** Node-only content derivation. Product motion policy, not CMS079 parity. */
import { deriveMobAttack, reactionDuration } from "../combat/mob/mob-attack-plan.mjs";
import { PLAYER_ATTACK_POLICY, M85_PLAYER_ATTACK_POLICY } from "../combat/player/player-attack-policy.mjs";
import { MOB_ORDINARY_POLICY } from '../combat/mob/mob-ordinary-attack-policy.mjs';
import { ordinaryBodyAppearance, validateMobOrdinaryAttackPlan } from '../combat/mob/mob-ordinary-attack-plan.mjs';
import { assertMobOrdinaryAttackPlanHash } from './mob-ordinary-attack-plan-build.mjs';
import { projectionHash } from "../../../../../src/content/identity/hash.mjs";
import { footholdYAtX } from "../../../../../src/simulation/movement/foothold-collision-plan.mjs";
import { MOB_POLICY, M85_MOB_POLICY, validateMapSimulationPlan } from "../map/map-simulation-plan.mjs";
import { deriveMobContact } from "../combat/contact/contact-plan.mjs";
import { contains, number, oneOf, rect, requireMob, stamp, uniqueBy } from "../combat/mob/mob-contract.mjs";

export function deriveMobMotionConfig(physics, physicsVersion) {
  stamp(physicsVersion);
  for (const name of ["flyForce", "swimForce", "flySpeed", "swimSpeed", "swimSpeedDec"]) {
    number(physics[name], Number.MIN_VALUE, 1_000_000);
  }
  const profile = (speed, force) => ({ maxSpeedPxPerSec: speed, maxAccelerationPxPerSec2: force / 100,
    responseTimeSec: 0.25, linearDragPerSec: 0, arrivalRadiusPx: 10, facingEpsilonPxPerSec: 1, goalLeaseMs: 5000 });
  return { policy: "mob-motion-product-v1", physicsVersion, referenceMass: 100,
    groundBaseSpeedPxPerSec: 60, waterGroundMultiplier: physics.swimSpeedDec,
    air: profile(physics.flySpeed, physics.flyForce), water: profile(physics.swimSpeed, physics.swimForce) };
}

function deriveTemplate({ record: source, frames, contentStamp, resources }, ordinaryTemplate) {
  requireMob(source && Array.isArray(source.actions), "missing template actions");
  const kind = source.actions.includes("fly") ? "free" : source.actions.includes("move") ? "ground" : "stationary";
  const names = [...(kind === "free" ? ["fly"] : kind === "ground" ? ["stand", "move"] : ["stand"]), "hit1", "die1"];
  const actions = {};
  for (const name of names) {
    requireMob(source.actions.includes(name), "missing required source action");
    const rows = frames.filter((f) => f.action === name);
    const indices = new Set();
    for (const row of rows) {
      requireMob(typeof row.frame === "string" && /^(0|[1-9]\d*)$/u.test(row.frame), "invalid frame index");
      const index = number(Number(row.frame), 0, 1_000_000, true);
      requireMob(!indices.has(index), "duplicate action frame"); indices.add(index);
    }
    rows.sort((a, b) => Number(a.frame) - Number(b.frame));
    // Source frame names may be sparse (8141300/stand skips 8 and 9).
    // Playback indexes the sorted dense array; resource keys retain source names.
    const derived = rows.map((f) => {
      const resource = resources.get(f.resource);
      requireMob(resource, "missing Mob image identity");
      requireMob(resource.width === f.width && resource.height === f.height, "PNG dimensions differ from frame");
      return { durationMs: reactionDuration(source.mobId, name, f), width: f.width, height: f.height,
        origin: f.properties?.origin, resource: { namespace: "resource.Mob", key: f.resource, contentVersion: resource.contentVersion } };
    });
    actions[name] = { sourceFacing: "left", playback: { mode: ["hit1", "die1"].includes(name) ? "once" : derived.some((f) => f.durationMs === null) ? "freeze-first" : "loop" }, frames: derived };
  }
  const ordinaryFields = {};
  if (ordinaryTemplate) {
    requireMob(source.artworkId === ordinaryTemplate.artworkId, 'ordinary artwork differs from template');
    ordinaryFields.artworkId = ordinaryTemplate.artworkId;
    ordinaryFields.ordinaryAttacks = ordinaryTemplate.ordinaryAttacks;
    const auxiliary = new Map();
    for (const attack of ordinaryTemplate.ordinaryAttacks) {
      requireMob(source.actions.includes(attack.action), 'ordinary body action missing');
      actions[attack.action] = ordinaryBodyAppearance(attack.body);
      for (const clip of Object.values(attack.clips)) for (const frame of clip.frames) {
        auxiliary.set(frame.resource.key, { ...frame.resource, width: frame.width, height: frame.height });
      }
    }
    ordinaryFields.auxiliaryResources = [...auxiliary.values()].sort((a, b) => a.key.localeCompare(b.key));
    contentStamp = projectionHash({ templateContentStamp: contentStamp, ordinarySourceStamp: ordinaryTemplate.sourceStamp,
      ordinaryAttacks: ordinaryTemplate.ordinaryAttacks });
  }
  const speed = kind === "stationary" ? 0 : source.info?.[kind === "free" ? "flySpeed" : "speed"];
  number(speed, -1_000_000, 1_000_000, true);
  if (source.info.noFlip !== undefined) oneOf(source.info.noFlip, [0, 1]);
  return { templateId: source.mobId, contentStamp, motionKind: kind,
    ...ordinaryFields, speedPercent: kind === "stationary" ? 0 : Math.max(0, 100 + speed),
    mirroring: source.info.noFlip === 1 ? "fixed" : "directional", actions, contact: deriveMobContact(source, frames, actions),
    attack: deriveMobAttack(source, frames, actions),
    diagnostics: [...(source.info.boss ? ["boss-behavior-disabled"] : []),
      ...(source.info.removeAfter ? ["remove-after-disabled"] : [])] };
}

function depthAnchor(p, segments, explicit) {
  if (p.fh !== undefined && p.fh !== null && p.fh !== 0) {
    const s = segments.get(p.fh);
    requireMob(s && s.x1 !== s.x2, "invalid authored depth foothold");
    return { source: "authored", layer: s.layer, platform: s.platform, footholdId: s.id };
  }
  const candidates = [...segments.values()].filter((s) => s.x1 !== s.x2).map((s) => {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    const t = Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / (dx * dx + dy * dy)));
    return { s, distance: (p.x - s.x1 - dx * t) ** 2 + (p.y - s.y1 - dy * t) ** 2 };
  }).sort((a, b) => a.distance - b.distance || a.s.layer - b.s.layer || a.s.platform - b.s.platform || a.s.id - b.s.id);
  if (candidates.length) {
    const { s } = candidates[0];
    return { source: "derived-nearest", layer: s.layer, platform: s.platform, footholdId: s.id };
  }
  requireMob(explicit, "map requires an explicit Mob depth anchor");
  return { source: "explicit-map-policy", layer: explicit.layer, platform: explicit.platform };
}

function buildRoute(p, segments, routeId) {
  const support = segments.get(p.fh);
  requireMob(support && footholdYAtX(support, p.x) !== null, "ground spawn requires authored support");
  const visited = new Set(), pending = [support];
  while (pending.length) {
    const s = pending.pop();
    if (visited.has(s.id)) continue;
    visited.add(s.id);
    for (const link of [s.prev, s.next]) {
      const t = segments.get(link);
      if (!t || t.x1 === t.x2 || t.layer !== s.layer || t.platform !== s.platform
        || ![t.prev, t.next].includes(s.id)) continue;
      // Physical adjacency is independent of authored endpoint direction.
      const left = Math.max(Math.min(s.x1, s.x2), Math.min(t.x1, t.x2));
      const right = Math.min(Math.max(s.x1, s.x2), Math.max(t.x1, t.x2));
      if (left !== right || footholdYAtX(s, left) !== footholdYAtX(t, left)) continue;
      pending.push(t);
    }
  }
  const chain = [...visited].map((key) => segments.get(key)).sort((a, b) => Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2) || a.id - b.id);
  for (let i = 1; i < chain.length; i++) {
    requireMob(Math.max(chain[i - 1].x1, chain[i - 1].x2) === Math.min(chain[i].x1, chain[i].x2), "branched or overlapping ground chain");
  }
  let left = Math.min(chain[0].x1, chain[0].x2), right = Math.max(chain.at(-1).x1, chain.at(-1).x2);
  if (p.rx0 !== undefined || p.rx1 !== undefined) {
    number(p.rx0, -1_000_000, 1_000_000); number(p.rx1, p.rx0, 1_000_000);
    left = Math.max(left, p.rx0); right = Math.min(right, p.rx1);
  }
  requireMob(left <= right && p.x >= left && p.x <= right, "spawn outside patrol interval");
  if (left === right) return null;
  let lengthPx = 0; const parts = [];
  for (const s of chain) {
    const lo = Math.max(left, Math.min(s.x1, s.x2)), hi = Math.min(right, Math.max(s.x1, s.x2));
    if (hi <= lo) continue;
    parts.push({ supportId: s.id, left: lo, right: hi, startDistancePx: lengthPx }); lengthPx += hi - lo;
  }
  return { routeId, lengthPx, segments: parts };
}

/** Inputs are one map's resolved source facts; no global template cache. */
export function buildMapSimulationPlan({ mapId, worldBounds, boundsSource, mapEnvironment, footholdCollisionPlan,
  motionConfig, placements, templateSources, placementSourceVersion, explicitDepthAnchor, formatVersion = 3, ordinaryPlan }) {
  oneOf(formatVersion, [3, 4]);
  let ordinaryTemplates;
  if (formatVersion === 4) {
    ordinaryPlan = validateMobOrdinaryAttackPlan(ordinaryPlan); assertMobOrdinaryAttackPlanHash(ordinaryPlan);
    ordinaryTemplates = new Map(ordinaryPlan.templates.map(t => [t.templateId, t]));
  } else requireMob(ordinaryPlan === undefined, 'ordinary content requires map plan v4');
  rect(worldBounds);
  requireMob(Array.isArray(placements), "placements must explicitly be present (possibly empty)");
  uniqueBy(placements, "sourceIndex");
  const sources = uniqueBy(templateSources.map((s) => ({ ...s, templateId: s.record.mobId })), "templateId");
  const templates = new Map(), routes = [], admitted = [], excludedPlacements = [];
  const segments = uniqueBy(footholdCollisionPlan.segments, "id");
  for (const p of [...placements].sort((a, b) => a.sourceIndex - b.sourceIndex)) {
    number(p.sourceIndex, 0, 1_000_000, true); oneOf(p.type, ["m"]); oneOf(p.f, [0, 1]);
    number(p.x, -1_000_000, 1_000_000); number(p.y, -1_000_000, 1_000_000);
    if (p.hide !== undefined) oneOf(p.hide, [0, 1]);
    const placementId = `${mapId}:${p.sourceIndex}`;
    if (p.hide === 1) { excludedPlacements.push({ placementId, sourceOrder: p.sourceIndex, reason: "hidden" }); continue; }
    requireMob(sources.has(p.id), "missing placement template");
    if (!templates.has(p.id)) {
      if (ordinaryTemplates) requireMob(ordinaryTemplates.has(p.id), 'template absent from ordinary content closure');
      templates.set(p.id, deriveTemplate(sources.get(p.id), ordinaryTemplates?.get(p.id)));
    }
    const template = templates.get(p.id);
    requireMob(template.motionKind === "stationary" || contains(worldBounds, p.x, p.y), "spawn outside world bounds");
    const placed = { placementId, templateId: p.id, sourceOrder: p.sourceIndex, kind: template.motionKind,
      worldX: p.x, worldY: p.y, facing: p.f === 1 ? "left" : "right", depthAnchor: depthAnchor(p, segments, explicitDepthAnchor) };
    if (placed.kind === "ground") {
      const route = buildRoute(p, segments, `route:${placementId}`);
      // Ground's derived starting Y is the support surface, never a camera clamp.
      placed.worldY = footholdYAtX(segments.get(p.fh), p.x);
      if (route) {
        routes.push(route); placed.routeId = route.routeId;
        placed.supportId = route.segments.find((s) => p.x >= s.left && p.x <= s.right)?.supportId;
      } else placed.kind = "stationary";
    } else if (placed.kind === "stationary" && placed.depthAnchor.source === "authored") {
      // No locomotion does not mean no ground contact. Spawn y may be above
      // the floor; only authored support (not a nearest depth anchor) grounds it.
      const supportY = footholdYAtX(segments.get(p.fh), p.x);
      requireMob(supportY !== null, "stationary spawn requires authored support at x");
      placed.worldY = supportY;
    } else if (placed.kind === "free") {
      if (p.roamingBounds !== undefined) rect(p.roamingBounds);
      const local = p.roamingBounds ?? worldBounds;
      placed.roamingBounds = { left: Math.max(worldBounds.left, local.left), top: Math.max(worldBounds.top, local.top),
        right: Math.min(worldBounds.right, local.right), bottom: Math.min(worldBounds.bottom, local.bottom) };
      placed.seed32 = Number.parseInt(projectionHash({ mapId, placementId }).slice(-8), 16) || 1;
    }
    admitted.push(placed);
  }
  const payload = { formatVersion, mapId, policy: { ...(formatVersion === 4 ? M85_MOB_POLICY : MOB_POLICY) },
    attackPolicy: formatVersion === 4 ? M85_PLAYER_ATTACK_POLICY : PLAYER_ATTACK_POLICY,
    ...(formatVersion === 4 ? { ordinaryPolicy: MOB_ORDINARY_POLICY, ordinaryContentStamp: ordinaryPlan.compatibilityStamp } : {}), worldBounds, boundsSource, mapEnvironment,
    footholdCollisionPlan: { ...footholdCollisionPlan, segments: [...footholdCollisionPlan.segments].sort((a, b) => a.id - b.id) },
    motionConfig, placements: admitted, templates: [...templates.values()].sort((a, b) => a.templateId < b.templateId ? -1 : 1),
    routes, excludedPlacements, placementSourceVersion };
  // Validate before hashing so invalid numbers/unknown fields cannot vanish in JSON.
  const checked = validateMapSimulationPlan({ ...payload, compatibilityStamp: `sha256:${"0".repeat(64)}` });
  const { compatibilityStamp: ignored, ...canonical } = checked;
  return validateMapSimulationPlan({ ...canonical, compatibilityStamp: projectionHash(canonical) });
}

export function assertMapSimulationPlanHash(value) {
  const { compatibilityStamp, ...payload } = validateMapSimulationPlan(value);
  requireMob(projectionHash(payload) === compatibilityStamp, "MapSimulationPlan compatibilityStamp mismatch");
}
