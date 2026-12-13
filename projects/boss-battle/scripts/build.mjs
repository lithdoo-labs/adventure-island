import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve, relative, isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {projectRoot, sourceRoot, adoptField, adoptContent, sha256} from './content.mjs';
import {buildPwaBundle} from '../../world-travel/loom-realm/apps/pwa/scripts/build-bundle.mjs';
import {assertInstallationBudget} from '../../world-travel/scripts/pwa/assert-installation-budget.mjs';
import {writeShell} from './shell.mjs';

export async function buildProject({sourceReport = resolve(sourceRoot, ".work/source-build/out/source-build.json")} = {}) {
  const root = resolve(projectRoot, '../..'), framework = resolve(sourceRoot, 'loom-realm');
  const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8'}).trim();
  assert.equal(git(framework, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'HEAD:projects/world-travel/loom-realm'), 'framework must retain its reviewed pin');
  execFileSync(process.execPath, [resolve(root, 'scripts/build-msc.mjs')], {cwd: root, stdio: 'inherit'});
  const source = JSON.parse(await readFile(sourceReport, 'utf8'));
  assert.equal(source.route, 'wz-source');
  assert.equal(source.steps['source-view-from-wz']?.identical, true);
  assert.equal(source.steps.product?.deterministic, true);
  assert.deepEqual(source.admission.differences, []);
  assert.deepEqual(source.admission.outsideScope, []);
  const payloadBytes = await readFile(resolve(source.steps.product.stagingDir, '../../adventure-island-installation-bundle.json'));
  assert.equal(sha256(payloadBytes), source.steps.product.payloadSha256, 'source payload changed after admission');
  const sourcePayload = JSON.parse(payloadBytes);
  const field = await adoptField({gameRoot: source.fixtures.SOURCE_VIEW_ROOT});
  const content = await adoptContent(field, {payload: sourcePayload});
  const presentation = JSON.parse(await readFile(resolve(projectRoot, 'presentation.json')));
  for (const ref of presentation.scripts) {
    const path = ref.key.startsWith('controls/')
      ? resolve(framework, 'game-libs/game-common-controls/dist/browser/device-input.browser.js')
      : resolve(root, 'src/presentation/components', ref.key.split('/')[0], 'browser', ref.key.split('/')[1]);
    content.push({databasePath: ref.databasePath, kind: 'resource', namespace: 'resource.Presentation', key: ref.key,
      mime: 'text/javascript; charset=utf-8', encoding: 'base64', body: (await readFile(path)).toString('base64')});
  }
  const executables = [], inputs = new Set();
  for (const key of ['base', 'boss-map']) {
    const result = await build({absWorkingDir: projectRoot, entryPoints: [`systems/${key}/subsystem.mjs`], bundle: true,
      format: 'esm', platform: 'browser', target: 'chrome140', write: false, metafile: true});
    for (const file of Object.keys(result.metafile.inputs)) {
      const path = resolve(projectRoot, file), name = relative(root, path).replaceAll('\\', '/');
      assert.ok(!name.startsWith('projects/world-travel/') || name.startsWith('projects/world-travel/loom-realm/'), 'runtime must not import World Travel product code: ' + name);
      inputs.add(name);
    }
    assert.ok(Object.values(result.metafile.outputs).every(output => output.imports.length === 0));
    const source = result.outputFiles[0].text;
    executables.push({logicalModule: `subsystems/${key}.mjs`, mime: 'text/javascript', source, contentVersion: 'sha256:' + sha256(source)});
  }
  const payload = {formatVersion: 1, gameEntryText: await readFile(resolve(projectRoot, 'game.json'), 'utf8'),
    launchManifestText: await readFile(resolve(projectRoot, 'launch.pwa.json'), 'utf8'), presentation, executables,
    content: content.sort((a, b) => (a.namespace + '/' + a.key).localeCompare(b.namespace + '/' + b.key, 'en'))};
  const budget = assertInstallationBudget(payload);
  const dist = resolve(projectRoot, 'dist'), outputDir = resolve(dist, 'staging/boss-battle');
  const inside = relative(dist, outputDir);
  assert.ok(inside && !inside.startsWith('..') && !isAbsolute(inside), 'builder cleanup must stay inside boss-battle/dist');
  await mkdir(dist, {recursive: true});
  const bundlePath = resolve(dist, 'installation-bundle.json');
  await writeFile(bundlePath, JSON.stringify(payload));
  const product = await buildPwaBundle({bundlePath, outputDir, appId: 'boss-battle', basePath: '/pwa/boss-battle/'});
  await writeShell(outputDir);
  const report = {mapIds: [field.mapId], playerSkills: 0, mapMonsters: 0, npcCount: field.npcOrderKeys.length,
    sourceSha256: field.sourceSha256, source: {route: source.route, payloadSha256: source.steps.product.payloadSha256, viewStamp: source.steps['source-view'].stamp}, runtimeInputs: [...inputs].sort(), ...budget, product};
  await writeFile(resolve(dist, 'build-report.json'), JSON.stringify(report, null, 2));
  return {mapIds: report.mapIds, npcCount: report.npcCount, ...budget, outputDir};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(await buildProject()));
