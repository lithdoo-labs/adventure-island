/** Collect executed DR-09 checks and accounting; no builds, tests or source imports. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const json=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const bundle=await json('dist/staging/adventure-island/installation-bundle.json');
const audit=await json('dist/m83-evidence/scene-resource-audit.json');
const reassembly=await json('dist/m83-evidence/budget-reassembly.json');
const pwa=await json('dist/m83-evidence/budget-pwa.json');
const scenarios=await Promise.all([1,2,4].map(r=>json(`dist/m83-evidence/canvas-${r}.json`)));
for(const evidence of [audit,reassembly,pwa])assert.equal(evidence.bundleId,bundle.bundleId);
assert.equal(reassembly.identicalPayload,true);assert.deepEqual(pwa.pageErrors,[]);
assert.deepEqual(pwa.first.activeIdentities,pwa.returned.activeIdentities);
assert.match(pwa.failed.preparation.error,/RESOURCE_LIMIT/);
assert.equal(audit.maps.length,122);assert.equal(audit.pairCount,7503);assert.deepEqual(scenarios[0].rejectedMaps,[]);
const log=await readFile(new URL('dist/m83-evidence/dr09-directed-tests.log',root),'utf8');
const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(name=>[name,Number(log.match(new RegExp(`(?:ℹ|#) ${name} (\\d+)`))?.[1])]));
assert.equal(counts.tests,50);assert.equal(counts.pass,50);assert.equal(counts.fail,0);assert.equal(counts.skipped,0);
const tests=['test/m83-resource-budget.test.mjs','test/m83-published-content.e2e.test.mjs',
  '../../src/presentation/components/ms-field/test/render-resource-service.test.mjs','../../src/presentation/components/ms-field/test/resource-read-pool.test.mjs',
  '../../src/presentation/components/ms-field/test/render-preparation.test.mjs','../../src/presentation/components/ms-field/test/batch-canvas-tiles.test.mjs',
  '../../src/presentation/components/ms-field/test/validate.test.mjs','../../src/presentation/components/ms-skill-visual/test/skill-resource-cache.test.mjs',
  '../../src/presentation/components/ms-skill-visual/test/validate.test.mjs','../../src/presentation/components/ms-mob/test/validate.test.mjs'];
const classic=['ms-avatar','ms-field','ms-mob','ms-skill-visual','ms-viewport'];
const files=['scripts/pwa/scene-resource-budget.mjs','scripts/pwa/scene-canvas-accounting.mjs',
  'scripts/pwa/build-installation-bundle.mjs','scripts/research/record_m83_resource_budget.mjs',
  'test/m83-budget-pwa.e2e.test.mjs',...tests,...classic.map(n=>`components/${n}/browser/${n}.browser.js`)];
const report={schema:'m83-dr09-validation-v1',clientDate:'2026-12-04',generatedAt:new Date().toISOString(),
  scope:'Final-byte full scene image unions, active/idle lease limits, separate Canvas accounting, publication and actual PWA failure/retry',
  environment:{node:process.version,platform:process.platform,browser:pwa.browser,viewport:{width:1280,height:720},devicePixelRatio:1},
  uniqueTests:counts.pass+1,checks:[{command:`node --test --test-concurrency=1 ${tests.join(' ')}`,...counts},
    {command:'node --test test/m83-budget-pwa.e2e.test.mjs',tests:1,pass:1,fail:0,skipped:0}],
  publication:{...reassembly,generation:await json('dist/staging/adventure-island/generation.json'),mapCount:122,
    validationCommands:['node scripts/pwa/verify-staging.mjs',...classic.map(n=>`node components/${n}/scripts/build.mjs --check`)],
    note:'Reassembled from existing canonical Content and current executables/classic sources; deep equality with DR-08 payload. Reused identical staging, freshly installed in PWA test; no redundant all-map source build.'},
  resources:{limits:audit.limits,preload:audit.preload,maximumMap:audit.maximumMap,maximumPair:audit.maximumPair,
    maximumRawPair:audit.maximumRawPair,publishedImageUnion:audit.publishedImageUnion,pairCount:audit.pairCount},
  canvas:scenarios.map(({maps,...summary})=>summary),pwa,
  fingerprints:await Promise.all(files.map(async path=>({path,sha256:createHash('sha256').update(await readFile(new URL(path,root))).digest('hex')}))),
  limitations:['Canvas RGBA estimates and live retained surface inventory are separate from decoded images and raw-cache retention; not GPU/JS heap measurements or aggregate memory guarantees.',
    'Only paint ratio 1 at the maximum logical viewport passes all 122 static Canvas inventories. Existing per-surface limits reject 112 maps at ratio 2 and 113 at ratio 4; no high-DPR all-map claim.',
    'Browser exercises three canonical maps with fixture entry/Portal placement and a test-only local budget injection. Full joint contact acceptance remains DR-10.',
    'No long soak, heap or performance trace; M82-PERF-01/02 and CMS079 G47 remain unchanged.'],
  collectionNote:'Directed counts parsed from successful log; PWA assertions/evidence checked here. Staging and classic check commands executed separately.'};
await writeFile(new URL('design/references/M8.3-SCENE-RESOURCE-BUDGET.json',root),JSON.stringify(audit,null,2)+'\n');
await writeFile(new URL('design/references/M8.3-CANVAS-ACCOUNTING.json',root),JSON.stringify({bundleId:bundle.bundleId,scenarios},null,2)+'\n');
await writeFile(new URL('design/references/M8.3-DR09-VALIDATION.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({tests:report.uniqueTests,maps:audit.maps.length,pairs:audit.pairCount,fingerprints:report.fingerprints.length}));
