import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { contentVersionOf, sha256Hex } from '../../../msc/components/ms-map-adapter/src/hash.mjs';
import { assertM86IsolatedContent, classifyM86Snapshot, inventoryStamp, inspectInputs,
  NAMES, ORDINARY_MAP_METADATA, assertStamp, stamped, mapResourceQualification } from '../scripts/m86/derive-isolated-content.mjs';
import { MOB_ORDINARY_POLICY } from '../systems/adventure-map/combat/mob/mob-ordinary-attack-policy.mjs';
import { validateMapSimulationPlan } from '../systems/adventure-map/map/map-simulation-plan.mjs';
import { createMapRuntime } from '../systems/adventure-map/map/map-runtime-state.mjs';
import { validatePlayerAttackContentPlan, loadPlayerAttackContentPlan } from '../systems/adventure-map/combat/player/player-attack-content-plan.mjs';
import { validateMobContact } from '../systems/adventure-map/combat/contact/contact-plan.mjs';
import { validateMobAttack } from '../systems/adventure-map/combat/mob/mob-attack-plan.mjs';

const run = promisify(execFile), path = process.env.M86_DR02_CANDIDATE;
const real = { skip: !path && 'set M86_DR02_CANDIDATE to a verified isolated candidate' };
const candidateBytes = path ? await readFile(resolve(path)) : null;
const candidate = candidateBytes ? JSON.parse(candidateBytes) : null;
const checked = candidate ? await assertM86IsolatedContent(candidate) : null;
const decode = entry => JSON.parse(Buffer.from(entry.body, 'base64'));
const entriesWith = change => ({ ...candidate, entries: change([...candidate.entries]) });
function replacePlan(namespace, key, change) {
  const entries = candidate.entries.map(e => {
    if (e.namespace !== namespace || e.key !== key) return e;
    const changed = change(decode(e)), bytes = Buffer.from(JSON.stringify(changed));
    return { ...e, body: bytes.toString('base64'), contentVersion: contentVersionOf(bytes) };
  });
  return { ...candidate, entries, contentStamp: inventoryStamp(entries) };
}

test('122 real v5 maps, 68 templates and complete 22/24 decisions are retained', real, () => {
  assert.equal(checked.maps.length, 122);
  assert.equal(new Set(checked.maps.flatMap(m => m.templates.map(t => t.templateId))).size, 68);
  assert.equal(checked.skillPlan.definitions.length, 22);
  assert.equal(checked.skillPlan.activeReferences.length, 24);
  assert.deepEqual(['ADOPT', 'DISABLE', 'BLOCK'].map(s => checked.skillPlan.definitions.filter(d => d.status === s).length), [5, 8, 9]);
  assert.deepEqual(['ADOPT', 'DISABLE', 'BLOCK'].map(s => checked.skillPlan.activeReferences.filter(d => d.status === s).length), [5, 9, 10]);
  assert.equal(checked.skillPlan.templates.filter(t => t.bindings.length === 0).length, 63);
  assert.equal(checked.skillPlan.ordinarySideEffects[0].status, 'DISABLE');
});

test('five source bindings use exact control times, probabilities, cooldowns and body actions', real, () => {
  const bindings = checked.skillPlan.templates.flatMap(t => t.bindings.map(b => ({ template: t.templateId, ...b })));
  assert.deepEqual(bindings.map(b => [b.template, b.skillId, b.level, b.action, b.durationMs, b.probabilityPercent, b.cooldownMs, b.bodyDurationMs]), [
    ['3000001', 123, 1, 'skill1', 5000, 50, 10000, 900],
    ['3000002', 120, 1, 'skill1', 30000, 50, 10000, 900],
    ['5100005', 126, 1, 'skill1', 10000, 100, 5000, 900],
    ['8150101', 126, 2, 'skill1', 15000, 100, 20000, 900],
    ['8220001', 123, 8, 'skill2', 2000, 60, 15000, 720],
  ]);
  assert.ok(bindings.every(b => b.releaseAgeMs === 20 && b.bodyExitAgeMs === b.bodyDurationMs));
  assert.equal(bindings.reduce((n, b) => n + b.clips.body.frames.length, 0), 46);
  assert.equal(checked.skillPlan.policy.directDamageEnabled, false);
  assert.equal(checked.skillPlan.policy.summonsEnabled, false);
  assert.equal(checked.skillPlan.policy.mpPolicy, 'explicit-no-mp-ledger-no-cost-for-five-controls-only');
});

test('skill bodies have matching once frames, source main rectangles and alpha in every map', real, () => {
  for (const map of checked.maps) {
    assert.equal(map.formatVersion, 5); assert.equal(map.policy.snapshotFormat, 5);
    assert.equal(map.attackPolicy.outcome.snapshotVersion, 5); assertStamp(map);
    for (const template of map.templates) {
      validateMobContact(template.contact, template.actions); validateMobAttack(template.attack, template);
      assert.deepEqual(Object.keys(template.actions).filter(a => /^skill/u.test(a)).sort(), [...new Set(template.skillBindings.map(b => b.action))].sort());
      for (const binding of template.skillBindings) {
        assert.equal(template.actions[binding.action].playback.mode, 'once');
        assert.deepEqual(template.contact.actions[binding.action], binding.clips.body.frames.map(f => f.contactFrame));
        assert.deepEqual(template.attack.alpha[binding.action], binding.clips.body.frames.map(f => f.alpha));
        assert.ok(template.contact.actions[binding.action].every(f => f.mainRect !== null));
      }
    }
  }
});

test('player v3 changes compatibility metadata only; ordinary v1 bytes and gameplay stay intact', real, () => {
  const previous = decode(candidate.inputs.baseline.entries.find(e => e.namespace === NAMES.player && e.key === 'm85.player-attack'));
  assert.equal(checked.playerPlan.formatVersion, 3);
  for (const key of ['skills', 'glyphs', 'glyphSourceVersion']) assert.deepEqual(checked.playerPlan[key], previous[key]);
  const { id, tickOrder, outcome, ...policy } = checked.playerPlan.policy;
  const { id: oldId, tickOrder: oldOrder, outcome: oldOutcome, ...oldPolicy } = previous.policy;
  assert.deepEqual(policy, oldPolicy); assert.deepEqual({ ...outcome, snapshotVersion: 4 }, oldOutcome);
  assert.equal(id, 'm86-player-attack-v4'); assert.equal(outcome.snapshotVersion, 5);
  const finalOrdinary = candidate.entries.find(e => e.namespace === NAMES.ordinary);
  assert.deepEqual(finalOrdinary, candidate.inputs.baseline.entries.find(e => e.namespace === NAMES.ordinary));
  assert.equal(checked.ordinaryPlan.formatVersion, 1);
  assert.equal(checked.ordinaryPlan.compatibilityStamp, 'sha256:8a6aebfdee400a45a06495723bd17e58b1bf52acfed4142c9dba81d74ff2b056');
  for (const map of checked.maps) assert.deepEqual(map.ordinaryPolicy, ORDINARY_MAP_METADATA);
  assert.deepEqual({ ...ORDINARY_MAP_METADATA, snapshotFormat: 4, mapSimulationPlanFormat: 4,
    playerAttackPolicyId: 'm85-player-attack-v3', playerAttackContentFormat: 2 }, MOB_ORDINARY_POLICY);
});

test('only 34 adopted MobSkill PNGs prepare; all maps carry the 26 status resources', real, () => {
  const images = candidate.entries.filter(e => e.namespace === 'resource.MobSkill');
  assert.equal(images.length, 34); assert.equal(checked.skillPlan.playerStatusResources.length, 26);
  assert.equal(checked.resourceClosure.length, 2025);
  assert.ok(images.every(e => /^mobSkill\/(120\/1|123\/(1|8)|126\/(1|2))\/(affected|effect)\/[0-9]+$/u.test(e.key)));
  assert.equal(images.filter(e => /\/effect\//u.test(e.key)).length, 8);
  for (const map of checked.maps) {
    assert.deepEqual(map.playerStatusResources, checked.skillPlan.playerStatusResources);
    assert.equal(map.skillPreparationResources.length, map.templates.some(t => t.templateId === '3000002') ? 34 : 26);
  }
  assert.ok(checked.maps.some(m => m.templates.every(t => t.skillBindings.length === 0)));
  assert.ok(candidate.inputs.stageFiles.some(f => f.path === '[resource]MobSkill/mobSkill/127/1/affected/0.png'));
  assert.equal(images.some(e => e.key.includes('/127/')), false);
});

test('old snapshots discard; v5 header alone never grants restoration; old runtime rejects before generation', real, async () => {
  const map = checked.maps.find(m => m.templates.some(t => t.skillBindings.length));
  for (const version of [1, 2, 3, 4, 6]) assert.equal(classifyM86Snapshot(map, {
    formatVersion: version, mapId: map.mapId, compatibilityStamp: map.compatibilityStamp }).action, 'discard-create-new-generation');
  const header = { formatVersion: 5, mapId: map.mapId, compatibilityStamp: map.compatibilityStamp };
  assert.deepEqual(classifyM86Snapshot(map, header), { action: 'header-compatible-state-validation-required', stateRestorationAllowed: false, generationAllocated: false });
  assert.equal(classifyM86Snapshot(map, { ...header, mapId: '000000000' }).action, 'discard-create-new-generation');
  assert.equal(classifyM86Snapshot(map, { ...header, compatibilityStamp: `sha256:${'0'.repeat(64)}` }).action, 'discard-create-new-generation');
  let allocations = 0, loads = 0;
  assert.throws(() => validateMapSimulationPlan(map));
  assert.throws(() => createMapRuntime(map, { allocate() { allocations++; return 1; } }));
  assert.throws(() => validatePlayerAttackContentPlan(checked.playerPlan));
  await assert.rejects(loadPlayerAttackContentPlan({ record() { loads++; } }, undefined, 3));
  assert.equal(allocations, 0); assert.equal(loads, 0);
});

test('all maps retain source-image limits and reject excess image count or decoded bytes', real, () => {
  const qualification = checked.maps.map(mapResourceQualification);
  const maximum = qualification.toSorted((a, b) => b.rgbaBytes - a.rgbaBytes)[0];
  assert.deepEqual(maximum, { mapId: '211040101', images: 172, rgbaBytes: 13850340 });
  const empty = checked.maps.find(m => m.templates.length === 0);
  const extra = Array.from({ length: 257 }, (_, i) => ({ namespace: 'resource.MobSkill', key: `excess/${i}`,
    contentVersion: `sha256:${'0'.repeat(64)}`, width: 1, height: 1 }));
  assert.throws(() => mapResourceQualification({ ...empty, skillPreparationResources: extra }), /map image\/decoded-source limit/u);
  assert.throws(() => mapResourceQualification({ ...empty, skillPreparationResources: [{ ...extra[0], width: 4096, height: 4096 }] }), /map image\/decoded-source limit/u);
});

test('source archive rejects missing/changed levels, raw body images and unreviewed facts', real, () => {
  for (const name of ['stageFiles', 'bodySourceFiles']) {
    assert.throws(() => inspectInputs({ ...candidate.inputs, [name]: candidate.inputs[name].slice(1) }), /incomplete/u);
    const changed = [...candidate.inputs[name]]; changed[0] = { ...changed[0], body: Buffer.from('tampered').toString('base64') };
    assert.throws(() => inspectInputs({ ...candidate.inputs, [name]: changed }), /source bytes changed/u);
  }
  assert.throws(() => inspectInputs({ ...candidate.inputs, facts: { ...candidate.inputs.facts, adoption: Buffer.from('{}').toString('base64') } }), /unreviewed adoption/u);
});

test('omitting nine blockers or the DR01 dependency cannot make a partial candidate publishable', real, async () => {
  await assert.rejects(assertM86IsolatedContent({ ...candidate, publicationBlockers: [] }), /blockers omitted/u);
  await assert.rejects(assertM86IsolatedContent({ ...candidate, upstreamOpenItems: [] }), /DR01 open dependency/u);
  await assert.rejects(assertM86IsolatedContent({ ...candidate, publishable: true }), /boundary/u);
});

test('duplicate identities, stale PNG versions and old map versions are rejected', real, async () => {
  await assert.rejects(assertM86IsolatedContent(entriesWith(entries => [...entries, entries[0]])), /duplicate Content/u);
  const images = candidate.entries.find(e => e.namespace === 'resource.MobSkill');
  const stale = entriesWith(entries => entries.map(e => e === images ? { ...e, body: Buffer.from('wrong PNG').toString('base64') } : e));
  await assert.rejects(assertM86IsolatedContent(stale), /version\/bytes/u);
  const map = checked.maps[0];
  const old = replacePlan(NAMES.map, `map.${map.mapId}`, value => ({ ...value, formatVersion: 4 }));
  await assert.rejects(assertM86IsolatedContent(old), /wrong map version/u);
});

test('a forged time with recomputed plan hash, Content version and inventory still fails re-derivation', real, async () => {
  const forged = replacePlan(NAMES.skill, NAMES.skillKey, value => {
    const { compatibilityStamp, ...payload } = value;
    payload.templates.find(t => t.bindings.length).bindings[0].durationMs += 20;
    return stamped(payload);
  });
  await assert.rejects(assertM86IsolatedContent(forged), /derived Content inventory/u);
});

test('a missing adopted PNG with recomputed inventory fails exact closure', real, async () => {
  const entries = candidate.entries.filter(e => !(e.namespace === 'resource.MobSkill' && e.key === 'mobSkill/120/1/effect/0'));
  await assert.rejects(assertM86IsolatedContent({ ...candidate, entries, contentStamp: inventoryStamp(entries) }), /derived Content inventory/u);
});

test('source and Content entry order do not change the derived bytes', real, async () => {
  const reordered = { ...candidate, entries: [...candidate.entries].reverse(), inputs: { ...candidate.inputs,
    baseline: { ...candidate.inputs.baseline, entries: [...candidate.inputs.baseline.entries].reverse() },
    stageFiles: [...candidate.inputs.stageFiles].reverse(), bodySourceFiles: [...candidate.inputs.bodySourceFiles].reverse() } };
  const actual = await assertM86IsolatedContent(reordered);
  assert.deepEqual(actual.entries, checked.entries); assert.equal(actual.contentStamp, checked.contentStamp);
});

test('serialized candidate rebuilds when Node forbids reads of FSDB, WZ and design reports', real, async () => {
  const module = pathToFileURL(resolve('scripts/m86/derive-isolated-content.mjs')).href;
  const script = `import {readFile} from 'node:fs/promises';import {assertM86IsolatedContent} from ${JSON.stringify(module)};const c=JSON.parse(await readFile(${JSON.stringify(resolve(path))},'utf8'));const r=await assertM86IsolatedContent(c);console.log(JSON.stringify({maps:r.maps.length,stamp:r.contentStamp}));`;
  const permissions = ['scripts', 'systems', '../../msc', '../../lrss', '../../src/simulation', '../../src/content', '../../src/presentation', '../../node_modules', 'node_modules'].flatMap(p => [`--allow-fs-read=${resolve(p)}`]);
  const result = await run(process.execPath, ['--permission', ...permissions, `--allow-fs-read=${resolve(path)}`, '--input-type=module', '-e', script],
    { cwd: resolve('.'), timeout: 60000, maxBuffer: 1024 * 1024 });
  assert.deepEqual(JSON.parse(result.stdout), { maps: 122, stamp: checked.contentStamp });
});

test('CLI publication check fails with all nine blockers and writes no candidate bytes', real, async () => {
  const before = await stat(resolve(path));
  await assert.rejects(run(process.execPath, ['scripts/m86/build-isolated-content.mjs', '--check-publication', resolve(path)],
    { cwd: resolve('.'), timeout: 60000, maxBuffer: 2 * 1024 * 1024 }), error => {
    assert.notEqual(error.code, 0); assert.match(error.stderr, /M86_SKILL_SCOPE_BLOCKED/u);
    for (const key of ['127/3', '129/4', '129/9', '131/3', '131/7', '140/3', '140/4', '141/3', '200/77']) assert.ok(error.stderr.includes(key));
    return true;
  });
  assert.equal((await stat(resolve(path))).mtimeMs, before.mtimeMs);
  assert.equal(sha256Hex(await readFile(resolve(path))), sha256Hex(candidateBytes));
});

test('CLI refuses existing output, formal output and unknown force flags before construction', async () => {
  for (const args of [['--out', 'content/forbidden-m86.json'], ['--out', '.work/x.json', '--force']]) {
    await assert.rejects(run(process.execPath, ['scripts/m86/build-isolated-content.mjs', ...args], { timeout: 10000 }), error => {
      assert.match(error.stderr, /output must|usage:/u); return true;
    });
  }
  if (path) await assert.rejects(run(process.execPath, ['scripts/m86/build-isolated-content.mjs', '--out', resolve(path)], { timeout: 10000 }), /output already exists/u);
});
