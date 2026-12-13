import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { inventoryStamp, classifyM86Snapshot, NAMES, recordEntry } from '../scripts/m86/derive-isolated-content.mjs';
import { verifyCompleteSkills, prepareCompleteMapImages } from '../scripts/m86/derive-complete-skills.mjs';
import { createReferenceEncounter, stepReferenceEncounter, referenceScene } from '../scripts/m86/reference-skills.mjs';
import { M85_PLAYER_ATTACK_POLICY } from '../systems/adventure-map/combat/player/player-attack-policy.mjs';

const path = process.env.M86_COMPLETE_CANDIDATE;
const real = { skip: !path && 'set M86_COMPLETE_CANDIDATE to a serialized full candidate' };
const candidate = path ? JSON.parse(await readFile(path, 'utf8')) : null;
const checked = candidate && await verifyCompleteSkills(candidate);
const decode = e => JSON.parse(Buffer.from(e.body, 'base64'));

test('full candidate classifies every level, binds both sources of dispel, rejects disabled references and preserves CR-01', real, () => {
  const { skill, maps, entries } = checked;
  const adopted = skill.activeReferences.filter(r => r.status === 'ADOPT');
  const actual = skill.templates.flatMap(t => t.bindings.map(b => [t.templateId, b.sourceIndex, b.skillId, b.level]));
  assert.deepEqual(actual.sort(), adopted.map(r => [r.templateId, Number(r.sourceIndex), r.skillId, r.level]).sort());
  assert.deepEqual([skill.definitions.length, skill.definitions.filter(d => d.status === 'DISABLE').length,
    skill.activeReferences.length, actual.length], [22, 8, 24, 15]);
  assert.equal(skill.policy.playerAttackOutcome.lethalSkillHitCount, 3);
  assert.deepEqual(skill.policy.playerAttackOutcome, M85_PLAYER_ATTACK_POLICY.outcome);
  assert.equal(skill.upstreamOpenItems[0].sourcePath, 'Skill.wz/MobSkill.img/200/level/77/summonEffect');
  assert.equal(skill.repairedBan['6090001'].banMap['0'].field, 211000000);
  assert.equal(skill.repairedBan['6090003'].banMap['0'].field, 222000000);
  assert.equal(entries.filter(e => e.namespace === NAMES.skill).length, 1);
  assert.equal(maps.length, 122);
  assert.ok(maps.every(m => m.skillContentStamp === skill.compatibilityStamp));
  const old = candidate.inputs.base.baseline.entries.find(e => e.namespace === NAMES.ordinary);
  assert.deepEqual(entries.find(e => e.namespace === NAMES.ordinary), old);
  assert.deepEqual(decode(entries.find(e => e.namespace === NAMES.player)).policy.outcome, { ...M85_PLAYER_ATTACK_POLICY.outcome, snapshotVersion: 5 });
});

test('every real map stays under both limits; all seven aliased skill frames on the tightest map retain their own timing and source geometry', real, () => {
  const q = checked.qualifications.find(q => q.mapId === '211040101');
  assert.deepEqual(q, { mapId: '211040101', images: 211, rgbaBytes: 16355560, authoredImages: 218, authoredRgbaBytes: 17336188 });
  assert.ok(checked.qualifications.every(q => q.images <= 256 && q.rgbaBytes <= 16 * 1024 * 1024));
  const map = checked.maps.find(m => m.mapId === q.mapId);
  const t = map.templates.find(t => t.templateId === '8220001');
  const pool = prepareCompleteMapImages(map, checked.entries);
  const facts = JSON.parse(Buffer.from(candidate.inputs.repairs, 'base64')).levels;
  assert.equal(pool.count, 211);
  assert.throws(() => prepareCompleteMapImages({ ...map, preparedImages: Array(257).fill(map.preparedImages[0]) }, []), /budget exceeded/);
  assert.throws(() => prepareCompleteMapImages({ ...map, preparedImages: [{ width: 2048, height: 2049 }] }, []), /budget exceeded/);
  assert.throws(() => prepareCompleteMapImages(map, []), /missing or repeated/);
  for (const s of facts.filter(s => s.activeReferences.some(b => b.templateId === t.templateId))) {
    const source = s.activeReferences.find(b => b.templateId === t.templateId);
    const clip = t.skillBindings.find(b => b.skillId === s.skillId && b.level === s.level).clips.body;
    for (const [i, f] of clip.frames.entries()) {
      const original = source.bodyFrames[i];
      assert.deepEqual([f.origin, f.durationMs, f.resolvedSource], [original.properties.origin, original.properties.delay, original.resolvedSource]);
      assert.equal((f.sourceResource ?? f.resource).key, original.resource);
      if (!f.sourceResource) continue;
      const normal = Object.entries(t.actions).filter(([a]) => !a.startsWith('skill'))
        .flatMap(([, a]) => a.frames).find(n => n.resource.key === f.resource.key);
      assert.ok(normal);
      assert.strictEqual(pool.resolve(f.resource), pool.resolve(normal.resource));
      assert.equal(f.sourceResource.contentVersion, f.resource.contentVersion);
      assert.throws(() => pool.resolve(f.sourceResource), /outside prepared/);
    }
  }
  const baselineMap = decode(candidate.inputs.base.baseline.entries.find(e => e.namespace === NAMES.map && e.key === 'map.' + map.mapId));
  assert.equal(classifyM86Snapshot(map, baselineMap).action, 'discard-create-new-generation');
  const oldV5 = { formatVersion: 5, mapId: map.mapId,
    compatibilityStamp: 'sha256:7c66bb046f58b7add8bd44df83a5ed49c821822b8b86394cef8d8720adf2a12b' };
  assert.equal(classifyM86Snapshot(map, oldV5).action, 'discard-create-new-generation');
});

test('all ten reference bindings reach release on an authored map and project only prepared images', real, () => {
  const maps = new Map(checked.maps.map(m => [m.mapId, m]));
  let tested = 0;
  for (const r of checked.skill.activeReferences.filter(r => r.previousStatus === 'BLOCK')) {
    const map = checked.maps.find(m => m.placements.some(p => p.templateId === r.templateId));
    const pool = prepareCompleteMapImages(map, checked.entries);
    const actor = map.placements.find(p => p.templateId === r.templateId);
    const { worldX: x, worldY: y } = actor, key = r.skillId + '/' + r.level;
    let released = false;
    for (let seed = 1; seed <= 30 && !released; seed++) {
      let state = createReferenceEncounter(map, { seed, morph: true,
        rect: { left: x - 1, right: x + 1, top: y - 5, bottom: y } });
      state = stepReferenceEncounter(maps, state, { positiveHit: actor.placementId, cast: { owner: actor.placementId, key } }).state;
      for (let age = 0; age < r.adoptedReleaseAgeMs; age += 20) {
        const result = stepReferenceEncounter(maps, state);
        released ||= result.events.some(e => e.key === key);
        state = result.state;
      }
      const scene = referenceScene(state, maps);
      const active = state.mapId === map.mapId ? pool : prepareCompleteMapImages(maps.get(state.mapId), checked.entries);
      if (released) assert.ok(scene.length);
      for (const sprite of scene) assert.ok(active.resolve(sprite.bitmap).bytes.length);
    }
    assert.ok(released, key);
    tested++;
  }
  assert.equal(tested, 10);
});

test('real 200/77 body and both summons render from the materialized scene, including the external four frames', real, () => {
  const maps = new Map(checked.maps.map(m => [m.mapId, m])), map = maps.get('211040101');
  const a = map.placements.find(p => p.templateId === '8220001');
  const { worldX: x, worldY: y } = a;
  let state = createReferenceEncounter(map, { rect: { left: x - 1, right: x + 1, top: y - 5, bottom: y } });
  const pool = prepareCompleteMapImages(map, checked.entries);
  state = stepReferenceEncounter(maps, state, { positiveHit: a.placementId, cast: { owner: a.placementId, key: '200/77' } }).state;
  const body = referenceScene(state, maps).find(s => s.kind === 'body');
  assert.equal(body.frame.resource, 'mob/8220001/skill1/0');
  assert.equal(body.bitmap.key, 'mob/8220001/attack1/0');
  const observed = new Set();
  for (let i = 0; i < 20; i++) {
    const result = stepReferenceEncounter(maps, state); state = result.state;
    if (!i) assert.equal(result.events.find(e => e.kind === 'summoned').children.length, 2);
    const scene = referenceScene(state, maps);
    assert.equal(scene.filter(s => s.kind === 'summoned-body').length, 2);
    for (const s of scene) {
      assert.ok(pool.resolve(s.bitmap).bytes.length);
      if (s.kind === 'externalSummon') observed.add(s.bitmap.key);
    }
  }
  assert.equal(observed.size, 4);
});

test('source tampering, an old header, or a forged map even with new hashes cannot qualify', real, async () => {
  await assert.rejects(verifyCompleteSkills({ ...candidate, formatVersion: 1 }), /header/);
  await assert.rejects(verifyCompleteSkills({ ...candidate, publishable: true }), /header/);
  const badInputs = { ...candidate.inputs, repairs: Buffer.from('{}').toString('base64') };
  await assert.rejects(verifyCompleteSkills({ ...candidate, inputs: badInputs }), /unreviewed source/);
  const entries = candidate.entries.map(e => {
    if (e.key !== 'map.211040101') return e;
    const map = decode(e); map.preparedImages.pop();
    return recordEntry(e.namespace, e.key, map);
  });
  await assert.rejects(verifyCompleteSkills({ ...candidate, entries, contentStamp: inventoryStamp(entries) }), /rebuild mismatch/);
});

test('isolated verifier reads only compiler code and candidate, and publication remains denied', real, async () => {
  const cli = resolve('scripts/m86/build-complete-skills.mjs'), abs = resolve(path);
  const options = ['--permission', ...['scripts', 'systems', '../../msc', '../../lrss', '../../src/simulation', '../../src/content', '../../src/presentation', '../../node_modules', 'node_modules', abs].map(p => '--allow-fs-read=' + resolve(p)), cli];
  const run = promisify(execFile);
  const { stdout } = await run(process.execPath, [...options, '--verify', abs], { timeout: 120000 });
  assert.equal(JSON.parse(stdout).contentStamp, checked.contentStamp);
  await assert.rejects(run(process.execPath, [...options, '--check-publication', abs], { timeout: 120000 }), /M86_FULL_ISOLATED_ONLY/);
});
