import assert from 'node:assert/strict';
import {readdir, readFile, stat} from 'node:fs/promises';
import {dirname, posix, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {gameTests, milestoneTests} from '../../projects/world-travel/scripts/test-suites.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const game = resolve(root, 'projects/world-travel');
const json = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));

test('both product dependencies resolve to the shared, locked LoomRealm checkout', async () => {
  const [{packages}, {workspaces}, modules] = await Promise.all([
    json('package-lock.json'), json('package.json'), readFile(resolve(root, '.gitmodules'), 'utf8'),
  ]);
  assert.deepEqual(packages[''].workspaces, workspaces);
  const framework = 'frameworks/loom-realm';
  assert.match(modules, /^\s*path\s*=\s*frameworks\/loom-realm\s*$/m);
  for (const scope of ['packages', 'game-libs']) assert.ok(workspaces.includes(framework + '/' + scope + '/*'));
  for (const product of ['projects/world-travel', 'projects/boss-battle']) {
    const {dependencies} = await json(product + '/package.json');
    assert.deepEqual(dependencies, packages[product].dependencies);
    const target = dependencies['@loomrealm/subsystem'];
    assert.ok(target.startsWith('file:'));
    assert.equal(posix.join(product, target.slice(5)), framework + '/packages/subsystem');
    for (const name of ['@loomrealm/subsystem', '@loomrealm-game/common-controls']) {
      const link = packages['node_modules/' + name];
      assert.equal(link.link, true);
      assert.ok(link.resolved.startsWith(framework + '/'));
      assert.ok(packages[link.resolved]);
    }
  }
});

test('game and historical suite entries each select real, non-duplicated test files', async () => {
  for (const suite of [gameTests, milestoneTests]) {
    const selected = new Set();
    for (const pattern of suite) {
      const path = resolve(game, pattern);
      // These lists use explicit filenames and a single supported wildcard.
      const matches = pattern.endsWith('/*.test.mjs')
        ? (await readdir(dirname(path))).filter(name => name.endsWith('.test.mjs')).map(name => resolve(dirname(path), name))
        : [path];
      assert.ok(matches.length, pattern);
      for (const file of matches) {
        assert.ok((await stat(file)).isFile(), file);
        assert.equal(selected.has(file), false, 'duplicate suite entry: ' + file);
        selected.add(file);
      }
    }
    assert.ok(selected.size > 0);
  }
});

test('root and product commands no longer dispatch to retired aliases', async () => {
  const retired = /^(?:(?:build|check|test):msc|test:lrss(?::.*)?|lrss:(?:host|client)(?::.*)?)$/;
  for (const pkg of ['package.json', 'projects/world-travel/package.json', 'projects/boss-battle/package.json']) {
    const {scripts} = await json(pkg);
    for (const [name, command] of Object.entries(scripts ?? {})) {
      assert.doesNotMatch(name, retired, pkg);
      for (const [, script] of command.matchAll(/\bnpm(?:\.cmd)? run ([\w:-]+)/g)) {
        assert.doesNotMatch(script, retired, pkg + ' ' + name);
      }
    }
  }
});
