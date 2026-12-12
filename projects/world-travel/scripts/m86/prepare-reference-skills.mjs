/** Read-only preparation for the reference encounter. All reads finish before the first tick. */
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { assertM86IsolatedContent, need } from './derive-isolated-content.mjs';
import { REFERENCE_STAMP, referenceLevels, createReferenceEncounter, createSkillSessionOwner, stepReferenceEncounter } from './reference-skills.mjs';
import { sha256Hex } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';
import { verifyCompleteSkills, prepareCompleteMapImages } from './derive-complete-skills.mjs';
import { createSkillRenderProjection } from './skill-render.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sourceReport = 'design/references/M8.6-BLOCKED-SOURCE-REPAIRS.json';
const sourcePin = '2b1e9eaff4101aa6825b9e0470dbef648081bb2cd4fe55b62c7417c4f3a47287';
const defaultCandidate = resolve(root, '.work/m8.6-dr02/candidate.json');

export async function prepareReferenceSkills(path = defaultCandidate) {
  const candidate = JSON.parse(await readFile(path, 'utf8'));
  if (candidate.formatVersion === 2) {
    const d = await verifyCompleteSkills(candidate);
    const maps = new Map(d.maps.map(m => [m.mapId, m]));
    return { maps, skillPlan: d.skill, qualifications: d.qualifications,
      projectRender: createSkillRenderProjection(maps,d.skill),
      prepareMapImages: mapId => prepareCompleteMapImages(maps.get(mapId), d.entries),
      summary: { policyStamp: d.skill.policyStamp, contentStamp: d.contentStamp, preparedMaps: maps.size,
        definitions: d.skill.definitions.length, bindings: d.skill.templates.flatMap(t => t.bindings).length,
        overBudget: [], publishable: false } };
  }
  const sourceBytes = await readFile(resolve(root, sourceReport));
  need(sha256Hex(sourceBytes) === sourcePin, 'reference source report differs from reviewed bytes');
  const base = await assertM86IsolatedContent(candidate);
  const audit = JSON.parse(Buffer.from(candidate.inputs.facts.audit, 'base64'));
  const stage = new Map(candidate.inputs.stageFiles.map(f => [f.path, f.body]));
  const maps = new Map(base.maps.map(p => [p.mapId, p]));
  const resources = new Map(), byTemplate = new Map(), arrivals = new Map(), repairedTemplates = new Map();
  const add = (key, bytes, width, height) => {
    need(bytes?.length > 24 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      && bytes.readUInt32BE(16) === width && bytes.readUInt32BE(20) === height, 'missing or wrong image: ' + key);
    resources.set(key, { width, height, bytes });
  };
  for (const [key, spec] of Object.entries(referenceLevels)) {
    const skillImages = [];
    for (const f of spec.visuals) {
      if (!resources.has(f.resource)) add(f.resource, Buffer.from(stage.get('[resource]MobSkill/' + f.resource + '.png'), 'base64'), f.width, f.height);
      skillImages.push(f.resource);
    }
    for (const f of spec.externalCandidate?.frames ?? []) {
      const name = 'reference/Summon/1/' + f.index;
      add(name, Buffer.from(f.png, 'base64'), ...f.size);
      skillImages.push(name);
    }
    if (spec.sourceRepair) {
      const { baseStageFile, baseSha256, patch, matchingPortals } = spec.sourceRepair;
      const original = Buffer.from(stage.get(baseStageFile), 'base64');
      need(sha256Hex(original) === baseSha256, 'wrong stage base for ban repair');
      const template = JSON.parse(original);
      need(template.info.ban === null && patch[0].op === 'test' && patch[1].op === 'replace'
        && patch.every(op => op.path === '/info/ban'), 'unexpected ban patch');
      template.info.ban = structuredClone(patch[1].value);
      repairedTemplates.set(template.mobId, template);
      const target = String(template.info.ban.banMap['0'].field);
      need(maps.has(target) && matchingPortals.length > 0, 'missing prepared banishment map');
      arrivals.set(target, [...(arrivals.get(target) ?? []), ...skillImages]);
    }
    for (const binding of spec.bindings) {
      const body = [];
      for (const frame of binding.bodyFrames) {
        const name = frame.resource;
        if (!resources.has(name)) {
          const relative = 'content/[FSDB]adventure/[resource]Mob/' + name + '.png';
          const bytes = await readFile(resolve(root, relative));
          need(sha256Hex(bytes) === audit.inputFiles[relative], 'body source hash mismatch: ' + name);
          add(name, bytes, frame.width, frame.height);
        }
        body.push(name);
      }
      if (!byTemplate.has(binding.templateId)) byTemplate.set(binding.templateId, []);
      byTemplate.get(binding.templateId).push({ key, resources: [...body, ...skillImages] });
    }
  }
  const qualifications = [];
  for (const map of base.maps) {
    const images = new Map(map.skillPreparationResources.map(r => [r.key, r]));
    for (const key of arrivals.get(map.mapId) ?? []) images.set(key, resources.get(key));
    for (const t of map.templates) {
      for (const r of [...t.auxiliaryResources, ...t.skillResources]) images.set(r.key, r);
      for (const clip of Object.values(t.actions)) for (const f of clip.frames) images.set(f.resource.key, f);
      for (const binding of byTemplate.get(t.templateId) ?? []) {
        for (const id of binding.resources) images.set(id, resources.get(id));
        if (binding.key === '200/77') need(map.templates.some(m => m.templateId === '5100000'), 'missing summon template');
      }
    }
    let bytes = 0;
    for (const r of images.values()) bytes += r.width * r.height * 4;
    qualifications.push({ mapId: map.mapId, images: images.size, rgbaBytes: bytes,
      withinSourceBudget: images.size <= 256 && bytes <= 16 * 1024 * 1024 });
  }
  return { maps, resources, repairedTemplates, qualifications, summary: { policyStamp: REFERENCE_STAMP, preparedMaps: maps.size,
    definitions: Object.keys(referenceLevels).length, bindings: [...byTemplate.values()].flat().length,
    resourceKeys: resources.size, overBudget: qualifications.filter(q => !q.withinSourceBudget),
    publishable: false } };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2), exercise = args[0] === '--skill', auto = args[0] === '--auto';
  need(auto ? args.length === 3 && /^\d{7}$/.test(args[1])
    : exercise ? [2, 3].includes(args.length) && Object.hasOwn(referenceLevels, args[1]) : args.length <= 1,
    'usage: [candidate.json | --skill ID/LEVEL [candidate.json] | --auto TEMPLATE complete-candidate.json]');
  const prepared = await prepareReferenceSkills(exercise || auto ? args[2] : args[0]);
  let result = prepared.summary;
  if (auto) {
    const map = [...prepared.maps.values()].find(m => m.placements.some(p => p.templateId === args[1]));
    need(map && prepared.skillPlan, 'complete candidate and placed template required');
    const p = map.placements.find(p => p.templateId === args[1]), x = p.worldX, y = p.worldY;
    const owner = createSkillSessionOwner(prepared.maps, map, { seed: 1, rect: { left: x-1, right: x+1, top: y-6, bottom: y } });
    const events = [];
    for (let i = 0; i < 60; i++) {
      const t = owner.prepare([i ? {} : { positiveHit: p.placementId }]);
      owner.commit(t); events.push(...t.ticks[0].events);
    }
    result = { sourceMap: map.mapId, placement: p.placementId, elapsedMs: owner.state.time, events,
      slots: owner.state.session.slots, activeMap: owner.state.mapId, publishable: false };
  }
  if (exercise) {
    const key = args[1], binding = referenceLevels[key].bindings[0];
    const plan = [...prepared.maps.values()].find(m => m.placements.some(p => p.templateId === binding.templateId));
    const actor = plan.placements.find(p => p.templateId === binding.templateId), { worldX: x, worldY: y } = actor;
    let state = createReferenceEncounter(plan, { seed: 1, morph: true, rect: { left: x - 1, right: x + 1, top: y - 5, bottom: y } });
    state = stepReferenceEncounter(prepared.maps, state, { positiveHit: actor.placementId,
      cast: { owner: actor.placementId, key } }).state;
    let events;
    for (let age = 0; age < binding.releaseMs; age += 20) {
      ({ state, events } = stepReferenceEncounter(prepared.maps, state));
    }
    result = { policyStamp: REFERENCE_STAMP, key, sourceMap: plan.mapId, placementId: actor.placementId,
      releaseMs: binding.releaseMs, releaseEvents: events, mapAfterRelease: state.mapId, arrival: state.arrival,
      transformedAfterRelease: state.morph, publishable: false };
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
