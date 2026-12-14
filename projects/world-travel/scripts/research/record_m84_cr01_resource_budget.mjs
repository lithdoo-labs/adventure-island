/** Collect executed CR-01 DR-06 final-byte tests and static accounting; never launches a PWA. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url),read=p=>readFile(new URL(p,root));
const json=async p=>JSON.parse(await read(p)),sha=b=>createHash('sha256').update(b).digest('hex');
const resource=await json('dist/m84-cr01-dr06/scene-resource-audit.json');
const canvas=await json('dist/m84-cr01-dr06/canvas-accounting.json');
const publication=await json('dist/m84-cr01-dr06/final-byte-validation.json');
const feedbackSlots=await json('dist/m84-cr01-dr06/feedback-slots.json');
const artifactBytes=await read(publication.artifact.path);
assert.equal(sha(artifactBytes),publication.artifact.sha256);
assert.deepEqual(resource.artifact,publication.artifact);assert.deepEqual(canvas.artifact,publication.artifact);
assert.equal(publication.currentSourceReassemblyIdentical,true);
assert.equal(resource.maps.length,122);assert.equal(resource.pairCount,7503);
assert.deepEqual(canvas.scenarios[0].rejectedMaps,[]);
const log=await read('.work/m84-cr01-dr06-tests.log');
const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(k=>[k,Number(log.toString('utf8').match(new RegExp(`ℹ ${k} (\\d+)`))?.[1])]));
assert.equal(counts.tests,48);assert.equal(counts.pass,48);assert.equal(counts.fail,0);assert.equal(counts.skipped,0);
const tests=['test/m84-resource-budget.test.mjs','../../src/presentation/components/ms-field/test/render-resource-service.test.mjs',
  '../../src/presentation/components/ms-field/test/resource-read-pool.test.mjs','../../src/presentation/components/ms-field/test/render-preparation.test.mjs',
  '../../src/presentation/components/ms-field/test/batch-canvas-tiles.test.mjs','../../src/presentation/components/ms-field/test/validate.test.mjs',
  '../../src/presentation/components/ms-skill-visual/test/skill-resource-cache.test.mjs','../../src/presentation/components/ms-skill-visual/test/validate.test.mjs',
  '../../src/presentation/components/ms-mob/test/validate.test.mjs'];
const classic=['ms-avatar','ms-field','ms-mob','ms-skill-visual','ms-viewport'];
const priorImplementation=await json('design/references/M8.4-CR01-VALIDATION.json');
const files=['scripts/pwa/scene-resource-budget.mjs','scripts/pwa/scene-canvas-accounting.mjs','scripts/pwa/attack-feedback-budget.mjs',
  'scripts/pwa/build-installation-bundle.mjs','scripts/pwa/validate-player-attack-content.mjs',
  'scripts/research/record_m84_cr01_resource_budget.mjs','systems/adventure-map/subsystem.mjs','systems/adventure-map/combat/player/attack-feedback.mjs',
  ...priorImplementation.changedCodeAndTests.map(f=>f.path),...tests,...classic.map(n=>`components/${n}/browser/${n}.browser.js`)];
const compatibility=await json('dist/m84-cr01-dr06/cr01-compatibility.json');
const classicChecks=await json('.work/m84-cr01-dr06-classic-checks.json');
assert.equal(classicChecks.length,5);assert.ok(classicChecks.every(c=>c.exitCode===0));
const preservation=await json('.work/m84-cr01-dr06-preservation.json');
assert.equal(preservation.changedFiles.length,0);assert.equal(preservation.changedHistoricalReports.length,0);
for(const file of priorImplementation.changedCodeAndTests) assert.equal(sha(await read(file.path)),file.sha256);
const maxBy=(rows,field)=>rows.reduce((a,b)=>a[field]>b[field]?a:b);
const mobMaps=resource.maps.map(m=>({mapId:m.mapId,...(m.byNamespace['resource.Mob']??{images:0,decodedBytes:0,rawBytes:0})}));
const report={schema:'m84-cr01-dr06-validation-v1',date:'2026-12-06',timezone:'Asia/Hong_Kong',status:'M84-DR-06 CLOSED-CR01; DR-01..06 affected slices CLOSED-CR01; DR-07 OPEN',
  branch:'codex/m8.4-design-implementation',baselineHead:'1a2e119969e337e76f9df4c40e9438c7f3332c66',loomRealmHead:'ab47fcb0b6b5ac9e20bf455a7efb55e201f7263e',
  scope:'Final installation payload bytes, all-scene and any-two-scene image closures, separate retained/preparation/scratch Canvas accounting',
  environment:{node:process.version,platform:process.platform,viewport:{width:1280,height:720},paintRatios:[1,2,4]},
  verification:{command:`node --test --test-concurrency=1 ${tests.join(' ')}`,...counts,resourceTests:10,cr01NewTests:1,logSha256:sha(log)},
  publication:{...publication,buildCommand:'node scripts/pwa/build-installation-bundle.mjs --output dist/m84-cr01-dr06/installation-bundle.json',
    buildLogSha256:sha(await read('.work/m84-cr01-dr06-build.log')),classicChecks,
    note:'Payload SHA identifies the written installation artifact. No staging generation, PWA bundleId, browser installation or DR-07 acceptance was produced.'},
  compatibility,preservation,
  resources:{limits:resource.limits,preload:resource.preload,maximumMap:resource.maximumMap,maximumPair:resource.maximumPair,
    maximumRawPair:resource.maximumRawPair,publishedImageUnion:resource.publishedImageUnion,pairCount:resource.pairCount,
    maximumMobMap:maxBy(mobMaps,'decodedBytes'),maximumMobImageMap:maxBy(mobMaps,'images'),
    maximumMobTemplateData:maxBy(resource.mobTemplates,'dataBytes'),maximumMobTemplateDecoded:maxBy(resource.mobTemplates,'decodedBytes')},
  feedbackSlots,canvas:canvas.scenarios.map(({maps,...summary})=>summary),
  sourceSha256:Object.fromEntries(await Promise.all(files.map(async p=>[p,sha(await read(p))]))),
  limitations:['No raised image, data or individual Canvas ceilings; no invented aggregate memory guarantee.',
    'RGBA accounting is a static envelope, not measured GPU/JS/heap memory. Constructor surfaces may allocate lazily in the browser.',
    'Preparation is an alternative max(default 300x150, drawn) envelope, not extra bytes to add to retained totals; Skill stages are already retained.',
    'Scratch counts one batch/object redraw. Browser copies, GC overlap and in-flight byte transport are not bounded here.',
    'At 1280x720 paint ratio 1 all 122 scenes fit individual Canvas limits; ratios 2/4 still reject 112/113 maps. Rejected totals are partial.',
    'Raw cache 64MiB is retention only; inactive business snapshots own no image leases; whole library is not resident at once.',
    'DR-07 formal PWA acceptance remains OPEN. No deployment, release acceptance, framework update, commit or push.'],
  note:'CR-01 uses separate artifacts and evidence paths. Prior DR-06/07 evidence remains unchanged. Tests ran against the newly written payload.'};
await writeFile(new URL('design/references/M8.4-CR01-SCENE-RESOURCE-BUDGET.json',root),JSON.stringify(resource,null,2)+'\n');
await writeFile(new URL('design/references/M8.4-CR01-CANVAS-ACCOUNTING.json',root),JSON.stringify(canvas,null,2)+'\n');
await writeFile(new URL('design/references/M8.4-CR01-DR06-VALIDATION.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({tests:counts.pass,maps:resource.maps.length,pairs:resource.pairCount,artifact:publication.artifact,
  maximumPair:resource.maximumPair,canvasRejected:canvas.scenarios.map(s=>({ratio:s.paintRatio,maps:s.rejectedMaps.length}))}));
