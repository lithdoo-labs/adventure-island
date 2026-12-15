/** Pure DR-02 compiler for the 14 adopted levels. Every data input comes from the archive. */
import { summonTemplates } from '../../systems/adventure-map/combat/mob/summon-templates.mjs';
import { canonicalJson, projectionHash, sha256Hex } from '../../../../src/content/identity/hash.mjs';
import { deriveContactFrame, validateMobContact } from '../../systems/adventure-map/combat/contact/contact-plan.mjs';
import { validateMobAttack } from '../../systems/adventure-map/combat/mob/mob-attack-plan.mjs';
import { compileReferencePolicy, policy } from './reference-policy.mjs';
import { deriveM86Content, entryIndex, identity, image, inventoryStamp, NAMES, need, recordEntry,
  resourceEntry, sorted, stamped } from './derive-isolated-content.mjs';

export const REPAIR_SHA = '2b1e9eaff4101aa6825b9e0470dbef648081bb2cd4fe55b62c7417c4f3a47287';
const KIND = 'M86-DR02-COMPLETE-ISOLATED-CONTENT';
const skillKey = 'm86.mob-skill.v2';
const resourceId = r => r.namespace + '/' + r.key;
const ref = ({ namespace, key, contentVersion }) => ({ namespace, key, contentVersion });
const same = (a, b, why) => need(canonicalJson(a) === canonicalJson(b), why);
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function readRepair(body) {
  const bytes = Buffer.from(body, 'base64');
  need(bytes.toString('base64') === body && sha256Hex(bytes) === REPAIR_SHA, 'unreviewed source repairs');
  return JSON.parse(bytes);
}

export function neededBodies(facts, base) {
  const present = new Set(base.bodySourceFiles.map(f => f.path));
  const paths = new Set(facts.levels.flatMap(s => s.activeReferences.flatMap(b =>
    b.bodyFrames.map(f => '[resource]Mob/' + f.resource + '.png'))));
  return [...paths].filter(p => !present.has(p)).sort();
}

function extraBinding(spec, binding, describe) {
  const clips = {};
  const body = binding.bodyFrames.map(f => {
    const p = f.properties;
    return { sourceFrame: f.frame, source: f.sourcePath, resolvedSource: f.resolvedSource,
      width: f.width, height: f.height, origin: p.origin, sourceDelay: p.delay, durationMs: p.delay,
      alpha: p.a0 == null && p.a1 == null ? null : { a0: p.a0, a1: p.a1 },
      contactFrame: deriveContactFrame(f), resource: describe('resource.Mob', f.resource, f.width, f.height) };
  });
  clips.body = { sourceFacing: 'left', playback: { mode: 'once' }, durationMs: binding.bodyDurationMs, frames: body };
  for (const f of spec.visuals) {
    const cut = f.path.lastIndexOf('/'), branch = f.path.slice(0, cut);
    const mode = branch === 'mob' ? 'static' : branch.startsWith('tile/') ? 'loop' : 'once';
    const clip = clips[branch] ??= { playback: { mode }, frames: [] };
    clip.frames.push({ sourceFrame: f.path.slice(cut + 1), source: spec.source + '/' + f.path,
      resolvedSource: f.resolvedSource, sourceDelay: f.sourceDelay, durationMs: f.sourceDelay,
      width: f.width, height: f.height, origin: f.properties.origin, properties: f.properties,
      resource: describe('resource.MobSkill', f.resource, f.width, f.height) });
  }
  if (spec.externalCandidate) {
    clips.externalSummon = { playback: { mode: 'once' }, frames: spec.externalCandidate.frames.map(f => ({
      sourceFrame: String(f.index), source: spec.externalCandidate.path + '/' + f.index,
      width: f.size[0], height: f.size[1], origin: f.origin, sourceDelay: f.sourceDelay, durationMs: policy.summon.frameMs,
      resource: describe('resource.MobSkill', 'reference/Summon/1/' + f.index, ...f.size) })) };
  }
  return { skillId: spec.skillId, level: spec.level, family: spec.family, sourceIndex: Number(binding.sourceIndex),
    action: binding.action, releaseAgeMs: binding.releaseMs, bodyExitAgeMs: binding.bodyExitAgeMs,
    bodyDurationMs: binding.bodyDurationMs, cooldownMs: spec.cooldownMs, sourceFields: spec.sourceFields,
    probabilityPercent: spec.sourceFields.prop ?? 100, clips,
    ...(spec.sourceRepair ? { destination: spec.sourceRepair.patch[1].value.banMap['0'],
      matchingPortals: spec.sourceRepair.matchingPortals } : {}) };
}

// Choose only an existing normal body of this very template. Keep the skill's frame metadata.
function shareBodyBitmaps(template, bindings, resources) {
  const byVersion = new Map();
  for (const name of Object.keys(template.actions).filter(a => !a.startsWith('skill')).sort()) {
    for (const f of template.actions[name].frames) {
      if (!byVersion.has(f.resource.contentVersion)) byVersion.set(f.resource.contentVersion, f);
    }
  }
  for (const b of bindings) for (const f of b.clips.body.frames) {
    const target = byVersion.get(f.resource.contentVersion);
    if (!target || target.resource.key === f.resource.key) continue;
    const from = resources.get(resourceId(f.resource)), to = resources.get(resourceId(target.resource));
    need(from.body === to.body && from.namespace === to.namespace
      && f.width === target.width && f.height === target.height, 'bitmap alias bytes or dimensions differ');
    f.sourceResource = f.resource;
    f.resource = target.resource;
  }
}

function installBindings(t, bindings) {
  t.skillBindings = bindings;
  const effects = new Map();
  for (const b of bindings) {
    const frames = b.clips.body.frames;
    t.actions[b.action] = { sourceFacing: 'left', playback: { mode: 'once' },
      frames: frames.map(({ width, height, origin, durationMs, resource, sourceResource }) =>
        ({ width, height, origin, durationMs, resource, ...(sourceResource ? { sourceResource } : {}) })) };
    t.contact.actions[b.action] = frames.map(f => f.contactFrame);
    t.attack.alpha[b.action] = frames.map(f => f.alpha);
    for (const [name, clip] of Object.entries(b.clips)) {
      if (name === 'body') continue;
      for (const f of clip.frames) effects.set(resourceId(f.resource), { ...f.resource, width: f.width, height: f.height });
    }
  }
  t.skillResources = [...effects.values()];
  // Contact validates the authored action/frame path. Drawing uses the separately verified resource.
  const authored = Object.fromEntries(Object.entries(t.actions).map(([name, a]) => [name,
    { frames: a.frames.map(f => ({ resource: f.sourceResource ?? f.resource })) }]));
  validateMobContact(t.contact, authored);
  validateMobAttack(t.attack, t);
  t.contentStamp = projectionHash({ base: t.contentStamp, bindings });
}

function imageUnion(descriptors) {
  const unique = new Map();
  for (const d of descriptors) {
    const id = resourceId(d), prior = unique.get(id);
    if (prior) need(prior.contentVersion === d.contentVersion && prior.width === d.width && prior.height === d.height, 'conflicting prepared image');
    else unique.set(id, d);
  }
  return [...unique.values()].sort((a, b) => order(resourceId(a), resourceId(b)));
}
function sourceImages(t, authored = false) {
  return [...t.auxiliaryResources, ...t.skillResources, ...Object.values(t.actions).flatMap(a =>
    a.frames.map(f => ({ ...(authored ? f.sourceResource ?? f.resource : f.resource), width: f.width, height: f.height })))];
}
const rgba = ds => ds.reduce((n, d) => n + 4 * d.width * d.height, 0);
function checkBudget(ds, id) {
  need(ds.length <= 256 && rgba(ds) <= 16 * 1024 * 1024, 'prepared image budget exceeded: ' + id);
}

export async function deriveCompleteSkills(inputs) {
  same(Object.keys(inputs).sort(), ['base', 'extraBodies', 'repairs'], 'unknown full candidate inputs');
  const facts = readRepair(inputs.repairs);
  same(Object.keys(inputs.extraBodies).sort(), neededBodies(facts, inputs.base), 'extra body archive differs');
  const base = await deriveM86Content(inputs.base);
  const decode = b => JSON.parse(Buffer.from(b, 'base64'));
  const registry = decode(inputs.base.facts.adoption), audit = decode(inputs.base.facts.audit);
  const { referenceAdoption, referenceLevels, REFERENCE_STAMP } = compileReferencePolicy(facts, registry);
  const stage = new Map(inputs.base.stageFiles.map(f => [f.path, f.body]));
  const bodies = new Map(inputs.base.bodySourceFiles.map(f => [f.path, f.body]));
  const resources = new Map(base.entries.filter(e => e.kind === 'resource').map(e => [resourceId(e), e]));
  const descriptors = new Map();
  const put = (ns, key, bytes) => {
    const e = resourceEntry(ns, key, bytes), id = resourceId(e), prior = resources.get(id);
    need(!prior || prior.body === e.body, 'source images conflict: ' + key);
    resources.set(id, e);
  };
  for (const s of Object.values(referenceLevels)) {
    for (const b of s.bindings) for (const f of b.bodyFrames) {
      const path = '[resource]Mob/' + f.resource + '.png';
      const source = inputs.extraBodies[path] ?? bodies.get(path);
      const bytes = Buffer.from(source, 'base64');
      need(bytes.toString('base64') === source && sha256Hex(bytes) === audit.inputFiles['content/[FSDB]adventure/' + path], 'body source hash mismatch');
      put('resource.Mob', f.resource, bytes);
    }
    for (const f of s.visuals) put('resource.MobSkill', f.resource, Buffer.from(stage.get('[resource]MobSkill/' + f.resource + '.png'), 'base64'));
    for (const f of s.externalCandidate?.frames ?? []) put('resource.MobSkill', 'reference/Summon/1/' + f.index, Buffer.from(f.png, 'base64'));
  }
  for (const [id, e] of resources) descriptors.set(id, image(e));
  const describe = (ns, key, w, h) => {
    const d = descriptors.get(ns + '/' + key);
    need(d && d.width === w && d.height === h, 'wrong dimensions: ' + key);
    return ref(d);
  };

  const templates = new Map(base.maps.flatMap(m => m.templates.map(t => [t.templateId, t])));
  const arrivals = new Map(), repairs = {}, adopted = [];
  for (const old of base.skillPlan.templates) {
    const bindings = structuredClone(old.bindings);
    for (const s of Object.values(referenceLevels)) for (const b of s.bindings.filter(b => b.templateId === old.templateId)) {
      const binding = extraBinding(s, b, describe);
      bindings.push(binding);
      if (s.sourceRepair) {
        const repair = s.sourceRepair, bytes = Buffer.from(stage.get(repair.baseStageFile), 'base64');
        const t = JSON.parse(bytes);
        need(sha256Hex(bytes) === repair.baseSha256 && t.info.ban === null && t.mobId === b.templateId, 'wrong ban repair base');
        repairs[b.templateId] = repair.patch[1].value;
        const mapId = String(binding.destination.field);
        arrivals.set(mapId, binding.clips.affected.frames.map(f => descriptors.get(resourceId(f.resource))));
      }
    }
    bindings.sort((a, b) => a.sourceIndex - b.sourceIndex);
    need(new Set(bindings.map(b => b.sourceIndex)).size === bindings.length, 'duplicate template source index');
    shareBodyBitmaps(templates.get(old.templateId), bindings, resources);
    adopted.push({ templateId: old.templateId, bindings });
  }
  const sourceStamp = projectionHash({ legacySource: base.sourceStamp, sourceRepairs: REPAIR_SHA });
  const upstreamOpenItems = base.upstreamOpenItems;
  const skill = stamped({ ...referenceAdoption, formatVersion: 2, sourceStamp,
    controlPolicy: { tickMs: base.skillPlan.policy.tickMs, commonRecoveryMs: base.skillPlan.policy.commonRecoveryMs,
      sameFamily: base.skillPlan.policy.sameFamily, maxPlayerSlots: base.skillPlan.policy.maxPlayerSlots,
      playerControlSessionFormat: base.skillPlan.policy.playerControlSessionFormat,
      probabilityUnit: base.skillPlan.policy.probabilityUnit, randomAlgorithm: base.skillPlan.policy.randomAlgorithm },
    upstreamOpenItems, templates: adopted, repairedBan: repairs, playerStatusResources: base.skillPlan.playerStatusResources });
  const byId = new Map(adopted.map(t => [t.templateId, t.bindings]));
  const qualifications = [], used = new Set();
  const maps = base.maps.map(old => {
    const m = structuredClone(old);
    delete m.compatibilityStamp;
    m.skillPolicyId = skill.policyId; m.skillContentStamp = skill.compatibilityStamp; m.adoptionStamp = REFERENCE_STAMP;
    m.policy.id = skill.policyId; m.publicationBlockers = []; m.upstreamOpenItems = upstreamOpenItems;
    m.skillPreparationResources = imageUnion([...m.skillPreparationResources, ...(arrivals.get(m.mapId) ?? [])]);
    for (const t of m.templates) {
      installBindings(t, byId.get(t.templateId));
      checkBudget(imageUnion(sourceImages(t)), t.templateId);
      for (const binding of t.skillBindings.filter(b => b.family === 'summon')) {
        for (const id of summonTemplates(binding)) need(m.templates.some(t => t.templateId === id), 'missing summon template '+id);
      }
    }
    const prepared = imageUnion(m.skillPreparationResources.concat(m.templates.flatMap(t => sourceImages(t))));
    const authored = imageUnion(m.skillPreparationResources.concat(m.templates.flatMap(t => sourceImages(t, true))));
    for (const d of prepared) {
      same(descriptors.get(resourceId(d)), d, 'prepared image differs from content');
      used.add(resourceId(d));
    }
    checkBudget(prepared, m.mapId);
    qualifications.push({ mapId: m.mapId, images: prepared.length, rgbaBytes: rgba(prepared),
      authoredImages: authored.length, authoredRgbaBytes: rgba(authored) });
    return stamped({ ...m, preparedImages: prepared });
  });
  // Baseline player Skill/Effect assets also have consumers outside the map's mob preparation.
  for (const e of base.entries) if (e.kind === 'resource' && ['resource.Skill', 'resource.Effect'].includes(e.namespace)) used.add(resourceId(e));
  const entries = sorted([...Array.from(used, id => resources.get(id)),
    ...base.entries.filter(e => e.namespace === NAMES.ordinary || e.namespace === NAMES.player),
    recordEntry(NAMES.skill, skillKey, skill), ...maps.map(m => recordEntry(NAMES.map, 'map.' + m.mapId, m))]);
  return { sourceStamp, contentStamp: inventoryStamp(entries), entries, maps, skill, qualifications, upstreamOpenItems };
}

export function serializeCompleteSkills(inputs, derived) {
  return { kind: KIND, formatVersion: 2, publishable: false, runtimeIntegrated: false, sourcePromotion: false,
    inputs, sourceStamp: derived.sourceStamp, contentStamp: derived.contentStamp, entries: derived.entries };
}

export async function verifyCompleteSkills(candidate) {
  same(Object.keys(candidate).sort(), ['contentStamp', 'entries', 'formatVersion', 'inputs', 'kind',
    'publishable', 'runtimeIntegrated', 'sourcePromotion', 'sourceStamp'], 'unknown full candidate header');
  need(candidate.kind === KIND && candidate.formatVersion === 2 && candidate.publishable === false
    && candidate.runtimeIntegrated === false && candidate.sourcePromotion === false, 'invalid isolated candidate header');
  entryIndex(candidate.entries);
  need(inventoryStamp(candidate.entries) === candidate.contentStamp, 'full candidate inventory mismatch');
  const derived = await deriveCompleteSkills(candidate.inputs);
  need(derived.sourceStamp === candidate.sourceStamp && derived.contentStamp === candidate.contentStamp, 'full candidate rebuild mismatch');
  const entries = sorted(candidate.entries);
  for (const [i, e] of derived.entries.entries()) same(entries[i], e, 'serialized entry differs: ' + identity(e));
  return derived;
}

/** Materialize each prepared physical PNG once for this scene; every frame requests its actual Content identity. */
export function prepareCompleteMapImages(map, entries) {
  const byId = new Map(entries.filter(e => e.kind === 'resource').map(e => [resourceId(e), e]));
  const images = new Map();
  checkBudget(map.preparedImages, map.mapId);
  for (const d of map.preparedImages) {
    const id = resourceId(d), entry = byId.get(id);
    need(entry && !images.has(id), 'missing or repeated prepared bitmap');
    const bytes = Buffer.from(entry.body, 'base64');
    need('sha256:' + sha256Hex(bytes) === d.contentVersion, 'prepared bitmap version mismatch');
    same(image({ ...entry, bytes }), d, 'prepared bitmap descriptor mismatch');
    images.set(id, { descriptor: d, bytes });
  }
  return { count: images.size, resolve(resource) {
    const loaded = images.get(resourceId(resource));
    need(loaded && loaded.descriptor.contentVersion === resource.contentVersion, 'frame outside prepared resources');
    return loaded;
  } };
}
