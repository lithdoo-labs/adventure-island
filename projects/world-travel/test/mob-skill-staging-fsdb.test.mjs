import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import test from 'node:test';
import { openFsdb, listFsdbEntries, openFsdbObject } from '../../../frameworks/loom-realm/packages/fsdb/dist/index.js';
import { sourceGameRoot } from '../scripts/source-build/test-support.mjs';

const stage = process.env.M86_SKILL_STAGE;
test('M86 isolated source overlay and unchanged body dependencies round-trip through real FSDB',
  { skip: !stage && 'set M86_SKILL_STAGE to an exported [FSDB]adventure directory' }, async () => {
  const directory = resolve(stage);
  const sourceRoot = sourceGameRoot().gameRoot ?? process.cwd();
  const workRelative = relative(resolve('.work'), directory);
  assert.ok(workRelative && !workRelative.startsWith('..') && !isAbsolute(workRelative));
  const manifest = JSON.parse(await readFile(join(directory, 'mob-skill-import-manifest.json'), 'utf8'));
  const audit = JSON.parse(await readFile(resolve(sourceRoot, 'design/references/M8.6-CONTENT-AUDIT.json'), 'utf8'));
  const db = await openFsdb({ root: dirname(directory), path: 'adventure' });
  const base = await openFsdb({ root: resolve(sourceRoot, 'content'), path: 'adventure' });
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const read = async (database, identity) => {
    const object = await openFsdbObject(database, identity, new AbortController().signal);
    assert.ok(object, JSON.stringify(identity));
    try {
      const chunks = [];
      for await (const chunk of object.stream) chunks.push(Buffer.from(chunk));
      return Buffer.concat(chunks);
    } finally { await object.close(); }
  };
  try {
    assert.equal(manifest.publishable, false);
    assert.equal(manifest.promotionPerformed, false);
    assert.equal(manifest.runtimeIntegrated, false);
    assert.equal(manifest.blockedDefinitions.length, 9);
    const entries = listFsdbEntries(db);
    const groups = entries.filter(e => e.identity.kind === 'group' && e.identity.table === 'mob.SkillLevel');
    const resources = entries.filter(e => e.identity.kind === 'resource' && e.identity.table === 'MobSkill');
    const repairs = entries.filter(e => e.identity.kind === 'struct' && e.identity.table === 'mob.Mob');
    assert.deepEqual([groups.length, resources.length, repairs.length], [17, 202, 16]);
    for (const metadata of ['$info', '$desc']) {
      const identity = { type: 'metadata', kind: 'struct', table: 'mob.Mob', metadata };
      assert.deepEqual(await read(db, identity), await read(base, identity));
    }
    const schema = JSON.parse(await read(db, { type: 'metadata', kind: 'group', table: 'mob.SkillLevel', metadata: '$info' }));
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(await read(db, { type: 'metadata', kind: 'group', table: 'mob.SkillLevel', metadata: '$desc' }),
      await readFile(join(directory, '[group]mob.SkillLevel/.desc.meta')));
    assert.deepEqual(await read(db, { type: 'metadata', kind: 'resource', table: 'MobSkill', metadata: '$desc' }),
      await readFile(join(directory, '[resource]MobSkill/.desc.meta')));
    const observed = new Set(), referenced = new Set();
    let missingDelay = 0, canvasCount = 0;
    for (const { identity } of groups) {
      const bytes = await read(db, identity);
      assert.deepEqual(bytes, await readFile(join(directory, '[group]mob.SkillLevel', `${identity.key}.jsonl`)));
      const rows = bytes.toString('utf8').trim().split('\n').map(JSON.parse);
      assert.deepEqual(rows.map(r => r.level), [...rows.map(r => r.level)].sort((a, b) => a - b));
      for (const row of rows) {
        assert.deepEqual(Object.keys(row).sort(), [...schema.required].sort());
        assert.equal(identity.key, `skill.${row.skillId}`);
        const key = `${row.skillId}/${row.level}`;
        assert.equal(observed.has(key), false); observed.add(key);
        const definition = audit.definitions.find(d => d.skillId === row.skillId && d.level === row.level);
        assert.ok(definition); assert.deepEqual(row.properties, definition.raw);
        assert.equal(row.source, definition.sourcePath);
        for (const frame of row.canvases) {
          assert.deepEqual(Object.keys(frame).sort(), [...schema.properties.canvases.items.required].sort());
          assert.equal(frame.sourceDelay, frame.properties.delay ?? null);
          if (frame.sourceDelay === null) { missingDelay++; assert.equal(Object.hasOwn(frame.properties, 'delay'), false); }
          const png = await read(db, { type: 'entry', kind: 'resource', table: 'MobSkill', key: frame.resource });
          assert.deepEqual(png, await readFile(join(directory, '[resource]MobSkill', `${frame.resource}.png`)));
          assert.equal(hash(png), manifest.resourcesSha256[frame.resource]);
          assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
          assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [frame.width, frame.height]);
          if (row.skillId === 127) {
            assert.equal(frame.resource, 'mobSkill/127/1/affected/0');
            assert.equal(frame.uol, '../../1/affected/0');
          }
          canvasCount++; referenced.add(frame.resource);
        }
      }
    }
    assert.deepEqual([observed.size, canvasCount, referenced.size, missingDelay], [22, 202, 202, 9]);
    assert.equal(observed.has('127/1'), false);
    assert.deepEqual([...referenced].sort(), resources.map(e => e.identity.key).sort());
    for (const { identity } of repairs) {
      const before = JSON.parse(await read(base, identity));
      const actual = JSON.parse(await read(db, identity));
      const source = audit.templates.find(t => `mob.${t.templateId}` === identity.key);
      before.info.skill = source.sourceSkillReferences;
      assert.deepEqual(actual, before);
      assert.deepEqual(await read(db, identity), await readFile(join(directory, '[struct]mob.Mob', `${identity.key}.json`)));
    }
    const bodyKeys = new Set();
    for (const fact of manifest.bodyFacts) {
      const bytes = await read(base, { type: 'entry', kind: 'resource', table: 'Mob', key: fact.resource });
      assert.deepEqual(bytes, await readFile(join(resolve('content/[FSDB]adventure/[resource]Mob'), `${fact.resource}.png`)));
      bodyKeys.add(fact.resource);
    }
    assert.deepEqual([manifest.bodyFacts.length, bodyKeys.size], [172, 163]);
    assert.equal(entries.some(e => e.identity.kind === 'resource' && e.identity.table === 'Mob'), false);
  } finally { await db.close(); await base.close(); }
});
