/** Offline M86-DR-02 compiler. No filesystem, runtime loader, state machine or publication entry. */
import { contentVersionOf, projectionHash, canonicalJson, sha256Hex } from '../../../../src/content/identity/hash.mjs';
import { assertPublishedM85PreparedContent } from '../pwa/build-m85-prepared-content.mjs';
import { M85_PLAYER_ATTACK_POLICY } from '../../systems/adventure-map/combat/player/player-attack-policy.mjs';
import { MOB_ORDINARY_POLICY } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-policy.mjs';
import { deriveContactFrame, validateMobContact } from '../../systems/adventure-map/combat/contact/contact-plan.mjs';
import { validateMobAttack } from '../../systems/adventure-map/combat/mob/mob-attack-plan.mjs';
import { freezeDeep } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';

export const PINS = Object.freeze({
  audit: 'ddf99d00a5f859c4b4d6e922f9d0cafcf33ad5f0281d44e30cbfb2e751c2556a',
  adoption: '6607dcc74bd502e865c085f42e64a63205f54b1fcd52275ab8ca99087f4f259a',
  dr01: 'a7e8efae78056f7c8d6fc3afb590364a94fa452ef61527bda74d13aa452de150',
  baselineInventory: 'sha256:7ad3349ace559da7df1a5dab844a6c0936fa1c6d1c76d9f885c4ea67ab74210a',
});
export const NAMES = Object.freeze({ map: 'struct.AdventureMapSimulationPlan', skill: 'struct.AdventureMobSkillPlan',
  player: 'struct.AdventurePlayerAttackPlan', ordinary: 'struct.AdventureMobOrdinaryAttackPlan',
  skillKey: 'm86.mob-skill', playerKey: 'm86.player-attack', ordinaryKey: 'm85.mob-ordinary-attack' });
export const VERSIONS = Object.freeze({ map: 5, snapshot: 5, skill: 1, player: 3, ordinary: 1, playerControlSession: 1 });
export const PLAYER_POLICY = freezeDeep({ ...structuredClone(M85_PLAYER_ATTACK_POLICY), id: 'm86-player-attack-v4',
  outcome: { ...M85_PLAYER_ATTACK_POLICY.outcome, snapshotVersion: 5 },
  tickOrder: 'player-attack-before-control-before-ordinary-before-contact-v1' });
// Only map compatibility metadata changes. The ordinary v1 record remains byte-identical.
export const ORDINARY_MAP_METADATA = Object.freeze({ ...MOB_ORDINARY_POLICY, snapshotFormat: 5, mapSimulationPlanFormat: 5,
  playerAttackPolicyId: PLAYER_POLICY.id, playerAttackContentFormat: 3 });
const JSON_MIME = 'application/json; charset=utf-8';
export const identity = e => `${e.kind}\0${e.namespace}\0${e.key}`;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const sorted = values => [...values].sort((a, b) => compare(identity(a), identity(b)));
export function need(condition, message) { if (!condition) throw new TypeError(message); }
const equal = (a, b, message) => need(canonicalJson(a) === canonicalJson(b), message);
const shape = (value, keys, label) => {
  need(value && typeof value === 'object' && !Array.isArray(value), `invalid ${label}`);
  equal(Object.keys(value).sort(), [...keys].sort(), `unknown/missing ${label} field`);
};
const rows = bytes => bytes.toString('utf8').trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
export const stamped = payload => ({ ...payload, compatibilityStamp: projectionHash(payload) });
export function assertStamp(value) {
  const { compatibilityStamp, ...payload } = value;
  need(compatibilityStamp === projectionHash(payload), 'derived compatibility stamp mismatch');
}
function decodeBody(body) {
  need(typeof body === 'string', 'serialized body required');
  const bytes = Buffer.from(body, 'base64');
  need(bytes.toString('base64') === body, 'noncanonical base64');
  return bytes;
}
export function entryIndex(entries) {
  need(Array.isArray(entries), 'Content entries must be an array');
  const index = new Map();
  for (const e of entries) {
    shape(e, ['kind', 'namespace', 'key', 'mime', 'contentVersion', 'body'], 'Content entry');
    need(['record', 'group', 'resource'].includes(e.kind) && typeof e.key === 'string'
      && typeof e.namespace === 'string' && e.namespace.startsWith(`${e.kind === 'record' ? 'struct' : e.kind}.`), 'Content identity mismatch');
    const id = identity(e); need(!index.has(id), 'duplicate Content identity');
    const bytes = decodeBody(e.body); need(e.contentVersion === contentVersionOf(bytes), 'Content version/bytes mismatch');
    index.set(id, { ...e, bytes });
  }
  return index;
}
export const inventoryStamp = entries => projectionHash(entries.map(e => ({ identity: identity(e), contentVersion: e.contentVersion }))
  .sort((a, b) => compare(a.identity, b.identity)));
export const recordEntry = (namespace, key, value) => {
  const bytes = Buffer.from(JSON.stringify(value));
  return { kind: 'record', namespace, key, mime: JSON_MIME, contentVersion: contentVersionOf(bytes), body: bytes.toString('base64') };
};
export const resourceEntry = (namespace, key, bytes) => ({ kind: 'resource', namespace, key, mime: 'image/png',
  contentVersion: contentVersionOf(bytes), body: bytes.toString('base64') });
export function image(entry) {
  const bytes = entry.bytes ?? decodeBody(entry.body);
  need(entry.mime === 'image/png' && bytes.length >= 33 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR', 'invalid PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  need(width > 0 && height > 0, 'empty PNG');
  return { namespace: entry.namespace, key: entry.key, contentVersion: contentVersionOf(bytes), width, height };
}
const ref = ({ namespace, key, contentVersion }) => ({ namespace, key, contentVersion });
const uniqueResources = resources => {
  const map = new Map();
  for (const resource of resources) {
    const id = `${resource.namespace}/${resource.key}`, prior = map.get(id);
    if (prior) equal(prior, resource, 'conflicting resource declaration'); else map.set(id, resource);
  }
  return [...map.values()].sort((a, b) => compare(`${a.namespace}/${a.key}`, `${b.namespace}/${b.key}`));
};
const clipResources = clip => clip.frames.map(f => ({ ...f.resource, width: f.width, height: f.height }));
export function mapResourceQualification(map) {
  const resources = uniqueResources(map.templates.flatMap(t => [
    ...Object.values(t.actions).flatMap(clipResources), ...t.auxiliaryResources, ...t.skillResources,
  ]).concat(map.skillPreparationResources));
  const result = { mapId: map.mapId, images: resources.length,
    rgbaBytes: resources.reduce((n, r) => n + r.width * r.height * 4, 0) };
  need(result.images <= 256 && result.rgbaBytes <= 16 * 1024 * 1024, 'map image/decoded-source limit');
  return result;
}
const blockersFrom = registry => registry.definitions.filter(d => d.status === 'BLOCK')
  .map(({ skillId, level, reason }) => ({ skillId, level, reason }));

/** Validate all source bytes before deriving anything. All provenance is inside the candidate. */
export function inspectInputs(inputs) {
  shape(inputs, ['facts', 'baseline', 'stageFiles', 'bodySourceFiles'], 'input archive');
  shape(inputs.facts, ['audit', 'adoption', 'dr01'], 'source facts');
  const facts = {};
  for (const name of ['audit', 'adoption', 'dr01']) {
    const bytes = decodeBody(inputs.facts[name]); need(sha256Hex(bytes) === PINS[name], `unreviewed ${name} facts`);
    facts[name] = JSON.parse(bytes);
  }
  const { audit, adoption: registry, dr01 } = facts;
  shape(inputs.baseline, ['formatVersion', 'entries'], 'M85 source view');
  need(inputs.baseline.formatVersion === 1, 'unsupported M85 source view');
  const baseline = entryIndex(inputs.baseline.entries);
  need(inventoryStamp(inputs.baseline.entries) === PINS.baselineInventory, 'unreviewed M85 source/plan inventory');
  const files = (actual, expected, label) => {
    need(Array.isArray(actual), `missing ${label}`); const map = new Map();
    for (const file of actual) {
      shape(file, ['path', 'body'], label); need(Object.hasOwn(expected, file.path) && !map.has(file.path), `unknown/duplicate ${label}`);
      const bytes = decodeBody(file.body); need(sha256Hex(bytes) === expected[file.path], `${label} source bytes changed`);
      map.set(file.path, bytes);
    }
    equal([...map.keys()].sort(), Object.keys(expected).sort(), `incomplete ${label}`); return map;
  };
  const stage = files(inputs.stageFiles, Object.fromEntries(Object.entries(dr01.artifactFiles).map(([k, v]) => [k, v.sha256])), 'DR01 staging');
  const adopted = registry.activeReferences.filter(r => r.status === 'ADOPT');
  const bodyPaths = new Set();
  for (const binding of adopted) {
    const template = audit.templates.find(t => t.templateId === binding.templateId);
    bodyPaths.add(`[group]mob.ActionFrame/mob.${binding.templateId}.jsonl`);
    for (const frame of template.skillActions.find(a => a.action === binding.action).frames)
      bodyPaths.add(`[resource]Mob/${frame.resource}.png`);
  }
  const expectedBodies = Object.fromEntries([...bodyPaths].map(path => {
    const hash = audit.inputFiles[`content/[FSDB]adventure/${path}`]; need(hash, 'body dependency not audited'); return [path, hash];
  }));
  const bodies = files(inputs.bodySourceFiles, expectedBodies, 'skill body');
  const definitions = [...stage].filter(([p]) => /^\[group\]mob\.SkillLevel\/skill\.[0-9]+\.jsonl$/u.test(p)).flatMap(([, bytes]) => rows(bytes));
  need(definitions.length === 22 && registry.definitions.length === 22 && registry.activeReferences.length === 24, 'incomplete skill classification');
  for (const d of definitions) {
    const original = audit.definitions.find(o => o.skillId === d.skillId && o.level === d.level);
    need(original, 'unknown skill level'); equal(d.properties, original.raw, 'source level differs from audit');
  }
  const blockers = blockersFrom(registry);
  need(blockers.length === 9 && dr01.dr01Status === 'OPEN', 'upstream blockers unexpectedly changed');
  return { audit, registry, dr01, baseline, stage, bodies, definitions, adopted, blockers,
    sourceStamp: projectionHash({ baseline: PINS.baselineInventory, stage: dr01.artifacts[0].contentIdentity,
      bodies: expectedBodies, audit: PINS.audit, adoption: PINS.adoption, dr01: PINS.dr01 }) };
}

function deriveSkillPlan(source) {
  const { registry, audit, stage, bodies, definitions } = source;
  const resources = new Map();
  const loadImage = (namespace, key) => {
    const bytes = namespace === 'resource.Mob' ? bodies.get(`[resource]Mob/${key}.png`) : stage.get(`[resource]MobSkill/${key}.png`);
    need(bytes, 'missing adopted image'); const entry = resourceEntry(namespace, key, bytes);
    resources.set(identity(entry), entry); return image(entry);
  };
  const templates = audit.templates.map(template => {
    const bindings = source.adopted.filter(b => b.templateId === template.templateId).sort((a, b) => Number(a.sourceIndex) - Number(b.sourceIndex)).map(binding => {
      const decision = registry.definitions.find(d => d.skillId === binding.skillId && d.level === binding.level), adopted = decision.adoption;
      const level = definitions.find(d => d.skillId === binding.skillId && d.level === binding.level);
      const recordBytes = stage.get(`[struct]mob.Mob/mob.${template.templateId}.json`);
      const record = JSON.parse(recordBytes), native = record.info.skill[binding.sourceIndex];
      need(native.skill === binding.skillId && native.level === binding.level && `skill${native.action}` === binding.action
        && native.effectAfter === 0, 'source binding/action/effectAfter mismatch');
      const frameBytes = bodies.get(`[group]mob.ActionFrame/mob.${template.templateId}.jsonl`);
      const sourceRows = rows(frameBytes).filter(f => f.action === binding.action).sort((a, b) => Number(a.frame) - Number(b.frame));
      const bodyFrames = sourceRows.map(row => {
        const props = row.properties, descriptor = loadImage('resource.Mob', row.resource);
        need(descriptor.width === row.width && descriptor.height === row.height && Number.isInteger(props.delay) && props.delay > 0, 'body size/delay mismatch');
        const fact = template.skillActions.find(a => a.action === binding.action).frames.find(f => f.frame === row.frame);
        equal(props, fact.properties, 'skill body properties changed');
        const alpha = props.a0 == null && props.a1 == null ? null : { a0: props.a0, a1: props.a1 };
        return { sourceFrame: row.frame, source: fact.sourcePath, resolvedSource: fact.resolvedSource,
          sourceDelay: props.delay, durationMs: props.delay, width: row.width, height: row.height,
          origin: props.origin, alpha, contactFrame: deriveContactFrame(row, { mob: true }), resource: ref(descriptor) };
      });
      const bodyDurationMs = bodyFrames.reduce((n, f) => n + f.durationMs, 0);
      need(bodyDurationMs === binding.bodyDurationMs && bodyDurationMs <= 60000, 'skill body duration mismatch');
      const clips = { body: { sourceFacing: 'left', playback: { mode: 'once' }, durationMs: bodyDurationMs, frames: bodyFrames } };
      for (const branch of adopted.visualBranches) {
        const sourceFrames = level.canvases.filter(f => f.path.startsWith(`${branch}/`)).sort((a, b) => Number(a.path.slice(branch.length + 1)) - Number(b.path.slice(branch.length + 1)));
        need(sourceFrames.length > 0 && sourceFrames.length <= 128, 'visual clip frame limit');
        const frames = sourceFrames.map(row => {
          const descriptor = loadImage('resource.MobSkill', row.resource), props = row.properties;
          need(descriptor.width === row.width && descriptor.height === row.height && row.sourceDelay > 0
            && row.sourceDelay === props.delay, 'visual size/source delay mismatch');
          return { sourceFrame: row.path.slice(branch.length + 1), source: row.source, resolvedSource: row.resolvedSource,
            sourceDelay: row.sourceDelay, durationMs: row.sourceDelay, width: row.width, height: row.height, origin: props.origin,
            alpha: props.a0 == null && props.a1 == null ? null : { a0: props.a0, a1: props.a1 }, resource: ref(descriptor) };
        });
        clips[branch] = { sourceFacing: 'left', playback: { mode: branch === 'affected' ? 'loop' : 'once' },
          sourceProperties: Object.fromEntries(Object.entries(level.properties[branch]).filter(([k]) => !/^\d+$/u.test(k))),
          durationMs: frames.reduce((n, f) => n + f.durationMs, 0), frames };
      }
      need(adopted.durationMs === level.properties.time * 1000 && adopted.probabilityPercent === level.properties.prop
        && adopted.cooldownMs === level.properties.interval * 1000 && !Object.hasOwn(level.properties, 'hp'), 'control adoption/source mismatch');
      const result = { sourceIndex: Number(binding.sourceIndex), skillId: binding.skillId, level: binding.level, family: adopted.family,
        action: binding.action, facingRule: 'capture-at-cast-start-source-left', geometry: adopted.geometry,
        probabilityPercent: adopted.probabilityPercent, durationMs: adopted.durationMs, activeMotionScale: adopted.activeMotionScale,
        releaseAgeMs: binding.adoptedReleaseAgeMs, bodyDurationMs, bodyExitAgeMs: binding.bodyExitAgeMs,
        cooldownMs: adopted.cooldownMs, clips,
        sourceStamp: projectionHash({ record: contentVersionOf(recordBytes), frames: contentVersionOf(frameBytes),
          level: contentVersionOf(stage.get(`[group]mob.SkillLevel/skill.${binding.skillId}.jsonl`)),
          resources: uniqueResources(Object.values(clips).flatMap(clipResources)), adoption: PINS.adoption }) };
      need(result.releaseAgeMs === 20 && result.bodyExitAgeMs === Math.max(Math.ceil(bodyDurationMs / 20) * 20, 40), 'release/exit mismatch');
      return result;
    });
    need(bindings.length <= 8, 'too many skill bindings'); return { templateId: template.templateId, bindings };
  });
  need(templates.flatMap(t => t.bindings).length === 5, 'adopted binding coverage changed');
  const playerStatusResources = uniqueResources(templates.flatMap(t => t.bindings.flatMap(b => clipResources(b.clips.affected))));
  const payload = { formatVersion: 1, policyId: registry.policyId, sourceStamp: source.sourceStamp,
    adoptionStamp: `sha256:${PINS.adoption}`, policy: { tickMs: 20, commonRecoveryMs: 1000,
      sameFamily: 'ignore-active-no-refresh', mpPolicy: 'explicit-no-mp-ledger-no-cost-for-five-controls-only',
      hpPolicy: 'all-four-hp-gates-blocked', randomAlgorithm: 'lcg32-mix-v1', probabilityUnit: 'integer-percent',
      geometry: 'strict-current-main-rect', directDamageEnabled: false, summonsEnabled: false,
      maxPlayerSlots: 3, playerControlSessionFormat: 1 },
    definitions: registry.definitions.map(({ skillId, level, status, reason }) => ({ skillId, level, status, reason })),
    activeReferences: registry.activeReferences.map(({ templateId, sourceIndex, skillId, level, status, action }) => ({ templateId, sourceIndex: Number(sourceIndex), skillId, level, status, action })),
    ordinarySideEffects: registry.ordinarySideEffectDecisions,
    publicationBlockers: source.blockers, upstreamOpenItems: source.dr01.unresolvedSourceDependencies,
    publishable: false, templates, playerStatusResources };
  return { plan: stamped(payload), resources: [...resources.values()] };
}

function deriveMap(base, skill) {
  const map = structuredClone(base);
  map.formatVersion = 5; map.policy = { ...map.policy, id: skill.policyId, snapshotFormat: 5 };
  map.attackPolicy = PLAYER_POLICY; map.ordinaryPolicy = ORDINARY_MAP_METADATA;
  map.skillPolicyId = skill.policyId; map.skillContentStamp = skill.compatibilityStamp; map.adoptionStamp = skill.adoptionStamp;
  map.publicationBlockers = skill.publicationBlockers; map.upstreamOpenItems = skill.upstreamOpenItems;
  map.playerStatusResources = skill.playerStatusResources;
  const byId = new Map(skill.templates.map(t => [t.templateId, t.bindings]));
  for (const t of map.templates) {
    t.skillBindings = byId.get(t.templateId); need(t.skillBindings, 'unclassified map template');
    for (const b of t.skillBindings) {
      t.actions[b.action] = { sourceFacing: 'left', playback: { mode: 'once' }, frames: b.clips.body.frames
        .map(({ durationMs, width, height, origin, resource }) => ({ durationMs, width, height, origin, resource })) };
      t.contact.actions[b.action] = b.clips.body.frames.map(f => f.contactFrame);
      t.attack.alpha[b.action] = b.clips.body.frames.map(f => f.alpha);
    }
    t.skillResources = uniqueResources(t.skillBindings.flatMap(b => Object.entries(b.clips).filter(([k]) => k !== 'body').flatMap(([, clip]) => clipResources(clip))));
    t.contentStamp = projectionHash({ baseContentStamp: t.contentStamp, bindings: t.skillBindings, skillStamp: skill.compatibilityStamp });
    validateMobContact(t.contact, t.actions); validateMobAttack(t.attack, t);
    const images = uniqueResources([...Object.values(t.actions).flatMap(clipResources), ...t.auxiliaryResources, ...t.skillResources]);
    // Skills' effects use their own effect component; retain the stricter existing Mob budget for this conservative union.
    need(images.length <= 256 && images.reduce((n, r) => n + r.width * r.height * 4, 0) <= 16 * 1024 * 1024, 'template image/decoded-source limit');
  }
  map.skillPreparationResources = uniqueResources([...skill.playerStatusResources,
    ...map.templates.flatMap(t => t.skillBindings.flatMap(b => b.clips.effect ? clipResources(b.clips.effect) : []))]);
  mapResourceQualification(map);
  delete map.compatibilityStamp; return stamped(map);
}

/** Re-derive from source views in the serialized archive; zero FSDB/WZ reads. */
export async function deriveM86Content(inputs) {
  const source = inspectInputs(inputs);
  const baseline = await assertPublishedM85PreparedContent(inputs.baseline);
  const skill = deriveSkillPlan(source), maps = baseline.maps.map(m => deriveMap(m, skill.plan)).sort((a, b) => compare(a.mapId, b.mapId));
  const { compatibilityStamp: ignored, ...oldPlayer } = structuredClone(baseline.playerAttackPlan);
  const player = stamped({ ...oldPlayer, formatVersion: 3, policy: PLAYER_POLICY });
  const resources = new Map();
  const add = entry => { const id = identity(entry), prior = resources.get(id); if (prior) equal(prior, entry, 'conflicting image bytes'); else resources.set(id, entry); };
  for (const e of inputs.baseline.entries.filter(e => e.kind === 'resource')) add(e);
  skill.resources.forEach(add);
  const ordinaryEntry = inputs.baseline.entries.find(e => e.kind === 'record' && e.namespace === NAMES.ordinary && e.key === NAMES.ordinaryKey);
  need(ordinaryEntry, 'ordinary v1 record missing');
  const entries = sorted([...resources.values(), ordinaryEntry, recordEntry(NAMES.skill, NAMES.skillKey, skill.plan),
    recordEntry(NAMES.player, NAMES.playerKey, player), ...maps.map(m => recordEntry(NAMES.map, `map.${m.mapId}`, m))]);
  const index = entryIndex(entries), allImages = [...index.values()].filter(e => e.kind === 'resource').map(image);
  const needed = uniqueResources(maps.flatMap(m => [...m.playerStatusResources, ...m.skillPreparationResources,
    ...m.templates.flatMap(t => [...Object.values(t.actions).flatMap(clipResources), ...t.auxiliaryResources, ...t.skillResources])])
    .concat([...source.baseline.values()].filter(e => e.kind === 'resource' && e.namespace !== 'resource.Mob').map(image)));
  equal(allImages.map(r => `${r.namespace}/${r.key}`).sort(), needed.map(r => `${r.namespace}/${r.key}`).sort(), 'resource closure is not exact');
  for (const descriptor of needed) equal(image(index.get(`resource\0${descriptor.namespace}\0${descriptor.key}`)), descriptor, 'resource declaration/version/size mismatch');
  return { entries, maps, skillPlan: skill.plan, playerPlan: player, ordinaryPlan: baseline.ordinaryPlan,
    resourceClosure: needed, publicationBlockers: source.blockers, upstreamOpenItems: source.dr01.unresolvedSourceDependencies,
    sourceStamp: source.sourceStamp, contentStamp: inventoryStamp(entries) };
}

export const serializeM86Content = (inputs, derived) => ({ formatVersion: 1, kind: 'M86-DR02-ISOLATED-CONTENT',
  publishable: false, runtimeIntegrated: false, sourcePromotion: false, versions: VERSIONS,
  publicationBlockers: derived.publicationBlockers, upstreamOpenItems: derived.upstreamOpenItems,
  sourceStamp: derived.sourceStamp, contentStamp: derived.contentStamp, inputs, entries: derived.entries });

export async function assertM86IsolatedContent(candidate) {
  shape(candidate, ['formatVersion', 'kind', 'publishable', 'runtimeIntegrated', 'sourcePromotion', 'versions',
    'publicationBlockers', 'upstreamOpenItems', 'sourceStamp', 'contentStamp', 'inputs', 'entries'], 'isolated candidate');
  need(candidate.formatVersion === 1 && candidate.kind === 'M86-DR02-ISOLATED-CONTENT'
    && candidate.publishable === false && candidate.runtimeIntegrated === false && candidate.sourcePromotion === false, 'isolated candidate boundary changed');
  equal(candidate.versions, VERSIONS, 'unsupported candidate versions');
  const source = inspectInputs(candidate.inputs);
  equal(candidate.publicationBlockers, source.blockers, 'publication blockers omitted/changed');
  equal(candidate.upstreamOpenItems, source.dr01.unresolvedSourceDependencies, 'DR01 open dependency omitted/changed');
  const entries = entryIndex(candidate.entries);
  need(candidate.contentStamp === inventoryStamp(candidate.entries), 'Content inventory stamp mismatch');
  const mapRecords = [...entries.values()].filter(e => e.namespace === NAMES.map);
  need(mapRecords.length === 122 && mapRecords.every(e => JSON.parse(e.bytes).formatVersion === 5), 'missing maps or wrong map version');
  const derived = await deriveM86Content(candidate.inputs);
  equal(candidate.sourceStamp, derived.sourceStamp, 'input source stamp mismatch');
  equal(candidate.contentStamp, derived.contentStamp, 'derived Content inventory mismatch');
  equal(sorted(candidate.entries), derived.entries, 'derived Content differs from final serialized source bytes');
  return derived;
}

/** Header gate only. Full v5 state validation/creation/restore belongs to DR-03. */
export function classifyM86Snapshot(plan, snapshot) {
  assertStamp(plan); need(plan.formatVersion === 5 && plan.policy.snapshotFormat === 5, 'v5 map plan required');
  const compatible = snapshot?.formatVersion === 5 && snapshot.mapId === plan.mapId && snapshot.compatibilityStamp === plan.compatibilityStamp;
  return { action: compatible ? 'header-compatible-state-validation-required' : 'discard-create-new-generation',
    stateRestorationAllowed: false, generationAllocated: false };
}
export async function assertM86PublicationAllowed(candidate) {
  const checked = await assertM86IsolatedContent(candidate);
  const error = new Error(`M86_SKILL_SCOPE_BLOCKED: ${checked.publicationBlockers.map(b => `${b.skillId}/${b.level}`).join(', ')}; M86-DR-01 remains OPEN`);
  error.code = 'M86_SKILL_SCOPE_BLOCKED'; error.blockers = checked.publicationBlockers; error.upstreamOpenItems = checked.upstreamOpenItems;
  throw error;
}
