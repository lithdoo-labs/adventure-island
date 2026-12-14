import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {adoptContent, adoptField, projectRoot, sourceRoot, sha256} from './content.mjs';
import {loadReviewedPins} from '../../world-travel/scripts/source-build/source-view.mjs';
import {readProductInput} from './product-input.mjs';
import {pathToFileURL} from 'node:url';
import {buildMaps} from './maps.mjs';
import {buildCanonicalAdventureAvatarContent} from '../../world-travel/scripts/pwa/read-adventure-fsdb.mjs';
import {buildPlayerAvatarSubtree} from '../../../src/presentation/components/ms-field/src/avatar-field-projection.mjs';

// Reuse the parser view created by the complete source build. Only load pinned files.
export async function buildMapContent(hub, original, payload, writeCatalog = false) {
  const {parser} = await loadReviewedPins(sourceRoot);
  const view = resolve(sourceRoot, '.work/source-build/parser');
  const work = resolve(projectRoot, '.work');
  await mkdir(work, {recursive: true});
  const gameRoot = await mkdtemp(resolve(work, 'maps-'));
  try {
    const parserRoot = resolve(gameRoot, 'parser');
    for (const [name, digest] of Object.entries(parser.files)) {
      const bytes = await readFile(resolve(view, name));
      assert.equal(sha256(bytes), digest, 'parser drift ' + name);
      const dest = resolve(parserRoot, name);
      await mkdir(dirname(dest), {recursive: true});
      await writeFile(dest, bytes);
    }
    execFileSync(process.env.PYTHON ?? 'python', ['-B', '-X', 'utf8', resolve(projectRoot, 'scripts/extract-maps.py'),
      '--parser-root', parserRoot, '--out', gameRoot], {stdio: 'inherit'});
    const {keys, parts, hashes} = JSON.parse(await readFile(resolve(gameRoot, 'avatar.json'), 'utf8'));
    const {plan, entries} = await buildCanonicalAdventureAvatarContent({gameRoot, parts: keys, includeContactFeedback: false});
    const avatar = buildPlayerAvatarSubtree(hub.player, plan);
    const actions = avatar.children.map(node => node.attrs.name);
    const locomotionActions = {...plan.locomotionActions, sit: 'sit'};
    for (const name of [...Object.values(locomotionActions), 'ladder']) assert.ok(actions.includes(name), name);
    const children = hub.root.children.map(n => n.key === hub.player.nodeKey ? {...n, children: [avatar]} : n);
    const initialField = {...hub, root: {...hub.root, children}, locomotionActions};
    const {fields, source} = await buildMaps(gameRoot, initialField, original, writeCatalog);
    if (writeCatalog) return;
    const content = await adoptContent(fields, {payload, gameRoot, avatarEntries: entries});
    const maps = fields.map(f => ({mapId: f.mapId, portals: f.portals, sourceSha256: f.sourceSha256,
      npcs: f.npcOrderKeys.length, footholds: f.footholdCollisionPlan.segments.length,
      rawExit: source.maps[f.mapId]?.exit, reactor: source.maps[f.mapId]?.reactor?.templateId}));
    return {content, mapIds: fields.map(f => f.mapId), maps, initialAvatar: {parts, actions}, archives: {...source.hashes, ...hashes}};
  } finally {
    await rm(gameRoot, {recursive: true, force: true, maxRetries: 4});
  }
}

// Explicit maintenance command. Normal builds only compare against the checked-in catalog.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.deepEqual(process.argv.slice(2), ['--write-catalog']);
  const sourceReport = resolve(sourceRoot, '.work/source-build/out/source-build.json');
  const {fieldInput, payload} = await readProductInput({sourceRoot, sourceReport});
  await buildMapContent(await adoptField(fieldInput), fieldInput.original, payload, true);
}
