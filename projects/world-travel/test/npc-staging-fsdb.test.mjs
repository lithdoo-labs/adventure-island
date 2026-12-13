import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { openFsdb, listFsdbEntries, openFsdbObject } from '../../../frameworks/loom-realm/packages/fsdb/dist/index.js';

const stage = process.env.M87_NPC_STAGE;
test('M87 raw NPC staging round-trips every record/resource through real FSDB without adoption defaults',
  { skip: !stage && 'set M87_NPC_STAGE to the isolated [FSDB]adventure directory' }, async () => {
  const directory = resolve(stage), workRelative = relative(resolve('.work'), directory);
  assert.ok(workRelative && !workRelative.startsWith('..') && !isAbsolute(workRelative));
  const manifest = JSON.parse(await readFile(join(directory, 'npc-import-manifest.json'), 'utf8'));
  const audit = JSON.parse(await readFile('design/references/M8.7-NPC-CONTENT-AUDIT.json', 'utf8'));
  const db = await openFsdb({ root: dirname(directory), path: 'adventure' });
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const read = async identity => {
    const object = await openFsdbObject(db, identity, new AbortController().signal);
    assert.ok(object, JSON.stringify(identity));
    try {
      const chunks = [];
      for await (const chunk of object.stream) chunks.push(Buffer.from(chunk));
      return Buffer.concat(chunks);
    } finally { await object.close(); }
  };
  const entry = (kind, table, key) => ({ type: 'entry', kind, table, key });
  const schemas = new Map(), templates = new Map();
  const checkKeys = (row, schema) => {
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(Object.keys(row).sort(), [...schema.required].sort());
    for (const [key, value] of Object.entries(row)) {
      const spec = schema.properties[key];
      if (spec.enum) assert.ok(spec.enum.includes(value));
      if (spec.type) {
        const actual = value === null ? 'null' : Array.isArray(value) ? 'array'
          : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
        assert.ok([].concat(spec.type).includes(actual), `${key}: ${actual}`);
      }
      if (spec.minimum !== undefined) assert.ok(value >= spec.minimum);
      if (spec.properties) checkKeys(value, spec);
    }
  };
  const jsonEntry = async (kind, table, key) => {
    const bytes = await read(entry(kind, table, key));
    assert.deepEqual(bytes, await readFile(join(directory, `[${kind}]${table}`, `${key}.${kind === 'group' ? 'jsonl' : 'json'}`)));
    const rows = kind === 'group' ? bytes.toString('utf8').split('\n').filter(Boolean).map(JSON.parse)
      : [JSON.parse(bytes)];
    for (const row of rows) checkKeys(row, schemas.get(table));
    return kind === 'group' ? rows : rows[0];
  };
  try {
    assert.equal(manifest.publishable, false);
    assert.equal(manifest.promotionPerformed, false);
    assert.equal(manifest.runtimeIntegrated, false);
    const expectedTables = new Map([
      ['npc.Npc', ['struct', 133]], ['npc.Name', ['struct', 133]],
      ['npc.Placement', ['group', 122]], ['npc.VisualFrame', ['group', 133]],
      ['npc.UiFrame', ['group', 17]], ['Npc', ['resource', null]], ['NpcUi', ['resource', null]],
    ]);
    const entries = listFsdbEntries(db);
    assert.equal(entries.length, 2125);
    assert.deepEqual([...new Set(entries.map(e => e.identity.table))].sort(), [...expectedTables.keys()].sort());
    for (const [table, [kind, count]] of expectedTables) {
      if (count !== null) assert.equal(entries.filter(e => e.identity.table === table).length, count);
      for (const metadata of kind === 'resource' ? ['$desc'] : ['$desc', '$info']) {
        const bytes = await read({ type: 'metadata', kind, table, metadata });
        assert.deepEqual(bytes, await readFile(join(directory, `[${kind}]${table}`, metadata === '$desc' ? '.desc.meta' : '.info.meta')));
        if (metadata === '$info') schemas.set(table, JSON.parse(bytes));
      }
    }
    for (const [path, expected] of Object.entries(manifest.filesSha256)) {
      assert.equal(hash(await readFile(join(directory, path))), expected, path);
    }
    let placements = 0, emptyMaps = 0, missingNames = 0;
    for (const map of audit.maps) {
      const rows = await jsonEntry('group', 'npc.Placement', `map.${map.mapId}`);
      const expected = audit.placements.filter(p => p.mapId === map.mapId).map(p =>
        Object.fromEntries(['mapId', 'sourceIndex', 'sourceOrder', 'sourcePath', 'fields'].map(k => [k, p[k]])));
      assert.deepEqual(rows, expected); placements += rows.length; emptyMaps += rows.length === 0;
    }
    for (const [nid, source] of Object.entries(audit.templates)) {
      const template = await jsonEntry('struct', 'npc.Npc', `npc.${nid}`);
      assert.equal(template.npcId, nid);
      assert.equal(template.sourcePath, `Npc.wz:${nid}.img`);
      assert.deepEqual(template.properties.info ?? {}, source.info);
      assert.deepEqual(template.linkChain, source.linkChain);
      templates.set(nid, template.properties);
      const name = await jsonEntry('struct', 'npc.Name', `npc.${nid}`);
      assert.equal(name.npcId, nid); assert.equal(name.sourcePath, source.stringSource);
      assert.deepEqual(name.fields, source.strings);
      assert.equal(name.sourceStatus, source.strings === null ? 'source-absent' : 'present');
      missingNames += !source.strings?.name;
    }
    const resources = new Set(), seen = new Set();
    const counters = { frames: 0, missingDelay: 0, stringDelay: 0, uol: 0 };
    const frames = async (table, key, expected) => {
      const rows = await jsonEntry('group', table, key);
      assert.equal(rows.length, expected.length);
      for (let index = 0; index < rows.length; index++) {
        const { resource, ...raw } = rows[index];
        assert.deepEqual(raw, expected[index]);
        assert.ok(!seen.has(raw.sourcePath)); seen.add(raw.sourcePath);
        const archive = raw.sourcePath.split('.wz:')[0];
        const resourceTable = archive === 'Npc' ? 'Npc' : 'NpcUi';
        const expectedKey = (archive === 'Npc' ? 'npc/' : 'npcUi/') + raw.resolvedPath.replace('.img/', '/');
        assert.equal(resource.namespace, `resource.${resourceTable}`);
        assert.equal(resource.key, expectedKey);
        if (archive === 'Npc') {
          const [image, ...parts] = raw.sourcePath.split('.wz:')[1].split('/');
          const original = parts.reduce((node, part) => node[part], templates.get(image.slice(0, -4)));
          assert.deepEqual(original, raw.sourceType === 'WzUolProperty' ? { uol: raw.uolChain[0].value } : raw.fields);
        }
        const id = `${resource.namespace}:${resource.key}`;
        const metadata = manifest.resources[id]; assert.ok(metadata, id);
        assert.equal(resource.contentVersion, metadata.contentVersion);
        assert.equal(metadata.rgbaSha256, raw.pixels.rgbaSha256);
        if (!resources.has(id)) {
          const bytes = await read(entry('resource', resourceTable, resource.key));
          assert.deepEqual(bytes, await readFile(join(directory, `[resource]${resourceTable}`, `${resource.key}.png`)));
          assert.equal(hash(bytes), resource.contentVersion);
          assert.equal(bytes.length, metadata.bytes);
          assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
          assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [raw.width, raw.height]);
          resources.add(id);
        }
        counters.frames++; counters.missingDelay += !Object.hasOwn(raw.fields, 'delay');
        counters.stringDelay += typeof raw.fields.delay === 'string'; counters.uol += raw.uolChain.length > 0;
      }
    };
    for (const [nid, source] of Object.entries(audit.templates)) {
      await frames('npc.VisualFrame', `npc.${nid}`, [
        ...Object.values(source.actions).flatMap(a => a.frameReferences), ...source.auxiliaryFrameReferences,
      ]);
    }
    for (const [state, source] of Object.entries(audit.markers)) {
      await frames('npc.UiFrame', `quest-icon.${state}`, source.frames);
    }
    for (const [branch, source] of Object.entries(audit.mapleTV.branches)) {
      await frames('npc.UiFrame', `maple-tv.${branch}`, source);
    }
    assert.deepEqual([placements, emptyMaps, missingNames], [176, 76, 4]);
    assert.deepEqual(counters, { frames: 3071, missingDelay: 192, stringDelay: 96, uol: 1484 });
    assert.equal(resources.size, 1587);
    assert.deepEqual([...resources].sort(), Object.keys(manifest.resources).sort());
    assert.deepEqual(entries.filter(e => e.identity.kind === 'resource').map(e =>
      `resource.${e.identity.table}:${e.identity.key}`).sort(), [...resources].sort());
    assert.ok(resources.has('resource.Npc:npc/2060000/brows/０'));
    assert.ok(!resources.has('resource.Npc:npc/2060000/brows/0'));
  } finally { await db.close(); }
});
