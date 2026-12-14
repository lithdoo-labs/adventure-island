import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import test from 'node:test';
import { openFsdb, listFsdbEntries, openFsdbObject } from '../../../frameworks/loom-realm/packages/fsdb/dist/index.js';

test('ordinary source groups, metadata and all canonical PNGs round-trip through FSDB', async () => {
  const root = resolve('content');
  const directory = join(root, '[FSDB]adventure');
  const manifest = JSON.parse(await readFile(resolve('research/result/m8/mob-ordinary-import-manifest.json'), 'utf8'));
  const db = await openFsdb({ root, path: 'adventure' });
  try {
    const entries = listFsdbEntries(db);
    const read = async identity => {
      const object = await openFsdbObject(db, identity, new AbortController().signal);
      assert.ok(object, `missing FSDB object ${JSON.stringify(identity)}`);
      try {
        const chunks = [];
        for await (const chunk of object.stream) chunks.push(Buffer.from(chunk));
        return Buffer.concat(chunks);
      } finally { await object.close(); }
    };
    const definitions = [], visuals = [];
    for (const [table, rows] of [['mob.Attack', definitions], ['mob.AttackVisualFrame', visuals]]) {
      const schemaBytes = await read({ type: 'metadata', kind: 'group', table, metadata: '$info' });
      assert.deepEqual(schemaBytes, await readFile(join(directory, `[group]${table}`, '.info.meta')));
      const schema = JSON.parse(schemaBytes);
      assert.equal(schema.additionalProperties, false);
      const description = await read({ type: 'metadata', kind: 'group', table, metadata: '$desc' });
      assert.deepEqual(description, await readFile(join(directory, `[group]${table}`, '.desc.meta')));
      const groups = entries.filter(e => e.identity.kind === 'group' && e.identity.table === table);
      assert.equal(groups.length, 34);
      for (const entry of groups) {
        const bytes = await read(entry.identity);
        assert.deepEqual(bytes, await readFile(join(directory, `[group]${table}`, `${entry.identity.key}.jsonl`)));
        assert.equal(bytes.at(-1), 10);
        for (const row of bytes.toString('utf8').trim().split('\n').map(JSON.parse)) {
          assert.deepEqual(Object.keys(row).sort(), [...schema.required].sort());
          assert.match(row.templateId, /^[0-9]{7}$/);
          assert.equal(entry.identity.key, `mob.${row.templateId}`);
          assert.equal(row.sourceSha256, manifest.mobSha256);
          assert.match(row.action, /^attack[1-9][0-9]*$/);
          rows.push(row);
        }
      }
    }
    assert.equal(definitions.length, 35);
    assert.equal(visuals.length, 160);
    assert.deepEqual([0, 1, 2].map(type => definitions.filter(row => row.properties.type === type).length), [12, 17, 6]);
    assert.equal(visuals.filter(row => row.sourceDelay === null).length, 32);
    const resources = new Set();
    for (const row of visuals) {
      assert.match(row.resource, /^mob\/[0-9]{7}\/attack[1-9][0-9]*\/(hit|effect|ball)\/(0|[1-9][0-9]*)$/);
      assert.equal(row.sourceDelay, row.properties.delay ?? null);
      assert.equal(row.delayStatus, row.sourceDelay === null ? 'source-absent' : 'source');
      if (row.sourceDelay === null) assert.equal(Object.hasOwn(row.properties, 'delay'), false);
      const definition = definitions.find(d => d.templateId === row.templateId && d.action === row.action);
      assert.ok(definition?.clips[row.clip].frames.some(f => f.frame === row.frame && f.resource === row.resource));
      const png = await read({ type: 'entry', kind: 'resource', table: 'Mob', key: row.resource });
      assert.deepEqual(png, await readFile(join(directory, '[resource]Mob', `${row.resource}.png`)));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16), row.width);
      assert.equal(png.readUInt32BE(20), row.height);
      resources.add(row.resource);
    }
    const definitionRefs = definitions.flatMap(d => Object.entries(d.clips).flatMap(([clip, value]) =>
      value.frames.map(f => `${d.templateId}/${d.action}/${clip}/${f.frame}/${f.resource}`))).sort();
    assert.deepEqual(definitionRefs, visuals.map(r => `${r.templateId}/${r.action}/${r.clip}/${r.frame}/${r.resource}`).sort());
    assert.equal(resources.size, 144);
    assert.deepEqual([...resources].sort(), Object.keys(manifest.resourceFacts).sort());
    // Every original input remains byte-identical; source data is not rewritten by publishing.
    for (const [path, hash] of Object.entries(manifest.inputFilesSha256)) {
      assert.equal(createHash('sha256').update(await readFile(join(directory, path))).digest('hex'), hash, path);
    }
  } finally { await db.close(); }
});
