/** Deterministic DR-01/02 verification: real published content and all map pairs. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../pwa/read-adventure-map-simulation-plan.mjs';
import { buildCanonicalAdventureFieldPlanContent, PUBLISHED_FIELD_PLAN_MAP_IDS } from '../pwa/read-adventure-field-plan.mjs';
import { validateFieldPlan } from '../../systems/adventure-map/map/field-plan-model.mjs';
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot } from '../../systems/adventure-map/map/map-runtime-state.mjs';
import { selectMobContactFrame } from '../../systems/adventure-map/combat/contact/contact-frame-selection.mjs';
import { buildCanonicalAdventureAvatarContent } from '../pwa/read-adventure-fsdb.mjs';

const root = new URL('../../', import.meta.url), fsdb = new URL('content/[FSDB]adventure/', root);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function files(directory) {
  const result = [];
  for (const entry of await readdir(new URL(directory + '/', fsdb), { withFileTypes: true })) {
    assert.equal(entry.isSymbolicLink(), false);
    const key = directory + '/' + entry.name;
    if (entry.isDirectory()) result.push(...await files(key)); else result.push(key);
  }
  return result;
}
async function digest(tables) {
  const hash = createHash('sha256');
  const paths = (await Promise.all(tables.map(files))).flat().sort();
  for (const path of paths) hash.update(path).update(Buffer.from([0])).update(Buffer.from(sha(await readFile(new URL(path, fsdb))), 'hex'));
  return hash.digest('hex');
}
const skillTables = ['[struct]skill.Skill','[group]skill.Level','[group]skill.VisualNode','[group]skill.VisualFrame',
  '[struct]skill.Morph','[group]skill.MorphFrame','[resource]Skill','[group]effect.Frame','[resource]Effect'];
const imported = JSON.parse(await readFile(new URL('design/references/M8.3-CONTENT-IMPORT-RESULT.json', root)));
for (const change of imported.changes) assert.equal(sha(await readFile(new URL(change.path, fsdb))), change.afterSha256);
const morph = await readFile(new URL('[group]skill.MorphFrame/morph.1001.jsonl', fsdb));
assert.equal(sha(morph), imported.morph1001Sha256);
assert.equal(morph.toString().trim().split('\n').length, 239);
const summary = { maps: 0, emptyMaps: 0, instances: 0, ground: 0, stationary: 0, freeAir: 0, freeWater: 0,
  eligibleInstances: 0, templates: 0, patrolFrames: 0, extraRectFrames: 0, maxExtraRects: 0 };
const mapResults = [], templates = new Map(), allocate = createMapInstanceAllocator();
for (const mapId of PUBLISHED_FIELD_PLAN_MAP_IDS) {
  const { plan } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId });
  assert.equal(plan.formatVersion, 2);
  const field = (await buildCanonicalAdventureFieldPlanContent({ mapId, mobPlan: plan })).plan;
  validateFieldPlan(field);
  const runtime = createMapRuntime(plan, allocate), snapshot = captureSnapshot(runtime);
  assert.deepEqual(captureSnapshot(restoreSnapshot(plan, snapshot).runtime), snapshot);
  for (const mob of runtime.mobs) {
    const selected = selectMobContactFrame(plan, mob);
    if (selected.eligible) summary.eligibleInstances++;
  }
  for (const p of plan.placements) summary[p.kind === 'free' ? (plan.mapEnvironment.swim ? 'freeWater' : 'freeAir') : p.kind]++;
  for (const t of plan.templates) templates.set(t.templateId, t);
  summary.maps++; summary.instances += plan.placements.length; if (!plan.placements.length) summary.emptyMaps++;
  mapResults.push({ mapId, instances: plan.placements.length, compatibilityStamp: plan.compatibilityStamp, fieldHash: field.hash });
}
summary.templates = templates.size;
for (const t of templates.values()) for (const frames of Object.values(t.contact.actions)) for (const f of frames) {
  summary.patrolFrames++; if (f.contactRects.length) summary.extraRectFrames++;
  summary.maxExtraRects = Math.max(summary.maxExtraRects, f.contactRects.length);
}
assert.equal(summary.maps, 122); assert.equal(summary.instances, 2133); assert.equal(summary.emptyMaps, 35);
assert.equal(summary.templates, 68); assert.equal(summary.patrolFrames, 759); assert.equal(summary.extraRectFrames, 56);
const sparse = templates.get('8141300').contact.actions.stand.map(f => f.sourceFrame);
assert.ok(!sparse.includes('8') && !sparse.includes('9') && sparse.includes('10'));
assert.equal(templates.get('2130100').actions.stand.playback.mode, 'freeze-first');
assert.equal(templates.get('8140555').mirroring, 'fixed');
const avatar = await buildCanonicalAdventureAvatarContent();
const oldMob = JSON.parse(await readFile(new URL('research/result/m8/mob-import-manifest.json', root)));
const oldSkill = JSON.parse(await readFile(new URL('research/result/m8/skill-import-manifest-snatch.json', root)));
const report = { scope: 'DR-01/02 source closure and pure plan verification; no hit runtime', summary,
  mobContentSha256: await digest(['[struct]mob.Mob','[group]mob.Placement','[group]mob.ActionFrame','[resource]Mob']),
  skillLegacyTablesSha256: await digest(skillTables), damageGlyphTableSha256: await digest(['[group]effect.DamageGlyph']),
  priorMobContentSha256: oldMob.contentSha256, priorSkillContentSha256: oldSkill.contentSha256,
  avatar: { actions: Object.keys(avatar.plan.actions), hitFrames: avatar.feedbackPlans.hit.expression.frames.length,
    contentEntries: avatar.entries.length, resources: avatar.entries.filter(e => e.kind === 'resource').length,
    defaultPlanBytes: Buffer.byteLength(JSON.stringify(avatar.plan)), hitPlanBytes: Buffer.byteLength(JSON.stringify(avatar.feedbackPlans.hit)) },
  sparseStandSourceFrames: sparse, maps: mapResults };
await writeFile(new URL('design/references/M8.3-CONTENT-PLAN-VALIDATION.json', root), JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ summary, avatar: report.avatar }, null, 2));
