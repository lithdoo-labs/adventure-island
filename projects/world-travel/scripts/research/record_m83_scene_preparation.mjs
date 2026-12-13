/** Collect existing DR-07 artifacts; test commands run separately. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url),json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const bundle=await json('dist/staging/adventure-island/installation-bundle.json'),generation=await json('dist/staging/adventure-island/generation.json');
const browser=await json('dist/m83-evidence/scene-browser.json'),pwa=await json('dist/m83-evidence/scene-pwa.json');
assert.equal(pwa.bundleId,bundle.bundleId);assert.deepEqual(pwa.pageErrors,[]);assert.deepEqual(browser.pageErrors,[]);
assert.equal(browser.warmExtraReads,0);assert.equal(browser.warmExtraEvents,0);assert.equal(browser.permutations.length,6);
assert.equal(browser.rebuilt.connection,1);assert.ok(browser.replacement.connection>browser.same.connection);
assert.equal(pwa.returned.registry.active,1);assert.equal(pwa.returned.binding.sceneEpoch,2);
const script=bundle.content.find(e=>e.key==='ms-viewport/ms-viewport.browser.js');assert.ok(script);
assert.equal(sha(Buffer.from(script.body,'base64')),sha(await readFile(new URL('../../src/presentation/components/ms-viewport/browser/ms-viewport.browser.js',root))));
const maps=bundle.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>JSON.parse(Buffer.from(e.body,'base64')).mapId);assert.equal(maps.length,122);
const tests=['../../src/presentation/components/ms-viewport/test/scene-preparation.test.mjs','systems/adventure-map/test/scene-presentation.test.mjs',
  '../../src/presentation/components/ms-viewport/test/layout.test.mjs','systems/adventure-map/test/portal-cross-map-commit.test.mjs',
  'test/m83-scene-browser.e2e.test.mjs','test/m83-number-browser.e2e.test.mjs','test/m83-feedback-browser.e2e.test.mjs','test/render-resources-browser.e2e.test.mjs'];
const files=['../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs','../../src/presentation/components/ms-viewport/src/scene-presentation-session.mjs',
  '../../src/presentation/components/ms-viewport/src/scene-preparation.mjs','../../src/presentation/components/ms-viewport/src/element.mjs','../../src/presentation/components/ms-viewport/scripts/build.mjs',
  '../../src/presentation/components/ms-viewport/browser/ms-viewport.browser.js','systems/adventure-map/presentation/scene-presentation-gate.mjs',
  'systems/adventure-map/presentation/field/viewport-frame.mjs','systems/adventure-map/portal/host/portal-cross-map-commit.mjs','systems/adventure-map/subsystem.mjs',
  '../../src/presentation/components/ms-viewport/test/scene-preparation.test.mjs','systems/adventure-map/test/scene-presentation.test.mjs',
  'test/m83-scene-browser.e2e.test.mjs','test/m83-scene-pwa.e2e.test.mjs','scripts/research/record_m83_scene_preparation.mjs'];
const report={schema:'m83-dr07-validation-v1',clientDate:'2026-12-04',generatedAt:new Date().toISOString(),
  scope:'Trusted owner-only scene preparation, handshake and runtime binding publication; live contact still disabled',
  environment:{node:process.version,platform:process.platform},
  checks:[{command:`node --test ${tests.join(' ')}`,pass:28,fail:0,skipped:0},
    {command:'node --test test/m83-scene-pwa.e2e.test.mjs',pass:1,fail:0,skipped:0}],uniqueTests:29,
  collectionNote:'Commands executed separately. This collector verifies existing browser artifacts, published viewport bytes, map count and current fingerprints; it does not rerun tests.',
  publication:{bundleId:bundle.bundleId,generation,contentEntries:bundle.content.length,mapCount:maps.length,maps,
    buildCommands:['node components/ms-viewport/scripts/build.mjs','node components/ms-viewport/scripts/build.mjs --check','node scripts/pwa/build-staging.mjs','node scripts/pwa/verify-staging.mjs']},
  browser,pwa,
  fingerprints:await Promise.all(files.map(async path=>({path,sha256:sha(await readFile(new URL(path,root)))}))),
  limitations:['Renderer teardown revokes callback before disconnect; no promise of instantaneous gate closure before a new request is observed.',
    'Asynchronous notification cannot retract an already committed tick.','C body replacement can legitimately start a preparation attempt; warm hit/alert and number insertion do not.',
    'DR-08 contact/physics/transaction ownership, DR-09 global resource budget and DR-10 joint acceptance remain open.',
    'M82-PERF-01/02 and CMS079 G47 unchanged; no framework edits or long-running performance tests.']};
await writeFile(new URL('design/references/M8.3-DR07-VALIDATION.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({tests:report.uniqueTests,maps:maps.length,fingerprints:report.fingerprints.length,bundleId:bundle.bundleId}));
