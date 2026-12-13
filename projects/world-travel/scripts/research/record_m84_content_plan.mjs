/** Read-only DR-01 admission inventory. JSON to stdout; no PWA build/scene execution. */
import { buildCanonicalAdventureMapSimulationPlanContent } from "../pwa/read-adventure-map-simulation-plan.mjs";
import { PUBLISHED_FIELD_PLAN_MAP_IDS } from "../pwa/read-adventure-field-plan.mjs";
import { buildCanonicalAdventureSkillContent } from "../pwa/read-adventure-skill-content.mjs";
import { assertPublishedPlayerAttackContent } from "../pwa/validate-player-attack-content.mjs";
import { assertMapSimulationPlanHash } from "../../systems/adventure-map/content-build/map-simulation-plan-build.mjs";
import { validateMobData } from "../../../../msc/components/ms-mob/src/validate.mjs";
import { contentVersionOf } from "../../../../msc/components/ms-map-adapter/src/hash.mjs";

const maps = [], templates = new Map();
for (const mapId of PUBLISHED_FIELD_PLAN_MAP_IDS) {
  const { plan, resources } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId, includeResources: true });
  assertMapSimulationPlanHash(plan);
  const images = new Map(resources.map(r => [r.key, r]));
  let maxRenderDataBytes = 0;
  for (const template of plan.templates) {
    const data = { presentation: { sceneEpoch: Number.MAX_SAFE_INTEGER, bodyKey: "m".repeat(256) },
      mirroring: template.mirroring, actions: template.actions };
    validateMobData(data);
    maxRenderDataBytes = Math.max(maxRenderDataBytes, Buffer.byteLength(JSON.stringify(data)));
    for (const action of Object.values(template.actions)) for (const frame of action.frames) {
      const image = images.get(frame.resource.key);
      if (!image || contentVersionOf(image.bytes) !== frame.resource.contentVersion
        || image.bytes.readUInt32BE(16) !== frame.width || image.bytes.readUInt32BE(20) !== frame.height) throw new Error("Mob closure mismatch");
    }
    templates.set(template.templateId, template);
  }
  maps.push({ mapId, compatibilityStamp: plan.compatibilityStamp, placements: plan.placements.length,
    templates: plan.templates.length, images: images.size,
    decodedBytes: [...images.values()].reduce((n, r) => n + r.bytes.readUInt32BE(16) * r.bytes.readUInt32BE(20) * 4, 0), maxRenderDataBytes });
}
const skill = await buildCanonicalAdventureSkillContent(), attack = assertPublishedPlayerAttackContent(skill.entries);
const targetFrames = Object.values(attack.skills).flatMap(s => Object.values(s.effects).flatMap(e => e.clip.frames));
const actions = {};
for (const template of templates.values()) for (const [name, action] of Object.entries(template.actions)) {
  const count = actions[name] ??= { templates: 0, frames: 0, alphaFrames: 0 };
  count.templates++; count.frames += action.frames.length;
  count.alphaFrames += template.attack.alpha[name].filter(a => a !== null).length;
}
const report = { status: "DR-01 content admission; not attack runtime or release validation", mapPlanFormatVersion: 3,
  attackPlanFormatVersion: attack.formatVersion, attackCompatibilityStamp: attack.compatibilityStamp,
  mapCount: maps.length, placementCount: maps.reduce((n, m) => n + m.placements, 0), templateCount: templates.size, actions,
  ineligibleTemplates: [...templates.values()].filter(t => !t.attack.eligible).map(t => t.templateId).sort(),
  overrides: [...templates.values()].filter(t => t.attack.delayOverrides.length).map(t => ({ templateId: t.templateId, overrides: t.attack.delayOverrides })),
  targetEffects: { images: targetFrames.length, decodedBytes: targetFrames.reduce((n, f) => n + f.width * f.height * 4, 0) },
  outgoingGlyphs: { images: attack.glyphs.length, decodedBytes: attack.glyphs.reduce((n, g) => n + g.width * g.height * 4, 0) },
  maxMapImages: Math.max(...maps.map(m => m.images)), maxMapDecodedBytes: Math.max(...maps.map(m => m.decodedBytes)),
  maxRenderDataBytes: Math.max(...maps.map(m => m.maxRenderDataBytes)), maps };
console.log(JSON.stringify(report, null, 2));
