/** Collect separately executed checks. No implicit build/test reruns. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateFieldPlan} from '../../systems/adventure-map/map/field-plan-model.mjs';
import {validateFieldTree} from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import {layoutDamageNumber} from '../../systems/adventure-map/presentation/combat/damage-number-projection.mjs';
import {glyphPlan,numberOutcome} from '../../test/m83-number-fixture.mjs';
const root=new URL('../../',import.meta.url),json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const bundle=await json('dist/staging/adventure-island/installation-bundle.json'),generation=await json('dist/staging/adventure-island/generation.json');
const browser=await json('dist/m83-evidence/number-browser.json'),pwa=await json('dist/m83-evidence/number-pwa.json');
assert.equal(pwa.bundleId,bundle.bundleId);assert.deepEqual(pwa.pageErrors,[]);assert.deepEqual(browser.pageErrors,[]);
const maps=[];
for(const entry of bundle.content.filter(e=>e.namespace==='struct.AdventureFieldPlan')) {
  const plan=JSON.parse(Buffer.from(entry.body,'base64'));validateFieldPlan(plan);assert.equal(validateFieldTree(plan.root).ok,true);maps.push(plan.mapId);
}
assert.equal(maps.length,122);
for(const g of glyphPlan) {
  const entry=bundle.content.find(e=>e.namespace===g.resource.namespace&&e.key===g.resource.key);
  assert.ok(entry);assert.equal(`sha256:${sha(Buffer.from(entry.body,'base64'))}`,g.resource.contentVersion);
}
const scripts=[['ms-field','ms-field'],['ms-avatar','ms-avatar'],['ms-skill-visual','ms-skill-visual']];
for(const [folder,name] of scripts) {
  const entry=bundle.content.find(e=>e.key===`${folder}/${name}.browser.js`);assert.ok(entry);
  assert.equal(sha(Buffer.from(entry.body,'base64')),sha(await readFile(new URL(`components/${folder}/browser/${name}.browser.js`,root))));
}
let layouts=0,maxWidth=0,maxHeight=0;
for(let amount=1;amount<=200;amount++)for(let mask=0;mask<2**String(amount).length;mask++) {
  const data=layoutDamageNumber(numberOutcome(amount,1,Array.from(String(amount),(_,i)=>(mask>>i)&1)),glyphPlan);
  layouts++;maxWidth=Math.max(maxWidth,data.bounds.width);maxHeight=Math.max(maxHeight,data.bounds.height);
}
assert.deepEqual([layouts,maxWidth,maxHeight],[1186,77,43]);
const unitFiles=['systems/adventure-map/test/damage-number.test.mjs','systems/adventure-map/test/contact-feedback-projection.test.mjs',
  'systems/adventure-map/test/contact-state.test.mjs','systems/adventure-map/test/map-session.test.mjs',
  '../../src/presentation/components/ms-skill-visual/test/skill-resource-cache.test.mjs','../../src/presentation/components/ms-skill-visual/test/validate.test.mjs',
  '../../src/presentation/components/ms-avatar/test/composition.test.mjs','../../src/presentation/components/ms-field/test/validate.test.mjs','../../src/presentation/components/ms-field/test/render-preparation.test.mjs'];
const files=['systems/adventure-map/presentation/combat/body-visual-plan.mjs','systems/adventure-map/presentation/combat/damage-number-projection.mjs',
  'systems/adventure-map/map/map-session.mjs','systems/adventure-map/presentation/field/world-depth-plan.mjs','systems/adventure-map/presentation/field/world-rank-plan.mjs','systems/adventure-map/subsystem.mjs',
  '../../src/content/map/world-order.mjs','../../src/presentation/components/ms-avatar/src/visual-geometry.mjs','../../src/presentation/components/ms-avatar/src/ms-avatar.mjs',
  '../../src/presentation/components/ms-field/src/limits.mjs','../../src/presentation/components/ms-field/src/validate.mjs',
  '../../src/presentation/components/ms-skill-visual/src/damage-number-contract.mjs','../../src/presentation/components/ms-skill-visual/src/ms-damage-number.mjs',
  '../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs','../../src/presentation/components/ms-skill-visual/src/ms-skill-resources.mjs',
  ...scripts.flatMap(([folder,name])=>[`components/${folder}/browser/${name}.browser.js`,`components/${folder}/scripts/build.mjs`]),
  'systems/adventure-map/test/damage-number.test.mjs','systems/adventure-map/test/map-session.test.mjs','systems/adventure-map/test/world-depth.test.mjs',
  'test/m83-number-fixture.mjs','test/m83-number-browser.e2e.test.mjs','test/m83-number-pwa.e2e.test.mjs','scripts/research/record_m83_damage_numbers.mjs'];
const report={schema:'m83-dr06-validation-v1',clientDate:'2026-12-04',generatedAt:new Date().toISOString(),
  scope:'Prepared body geometry, number projection/Paint Unit/ranks and published resource preload; live contact remains disabled',
  environment:{node:process.version,platform:process.platform},
  checks:[{command:`node --test ${unitFiles.join(' ')}`,pass:54,fail:0,skipped:0},
    {command:'node --test systems/adventure-map/test/world-depth.test.mjs',pass:6,fail:0,skipped:0},
    {command:'node --test components/ms-avatar/test/chromium.test.mjs test/m83-feedback-browser.e2e.test.mjs test/world-depth-browser.e2e.test.mjs',pass:6,fail:0,skipped:0},
    {command:'node --test test/m83-number-browser.e2e.test.mjs',pass:1,fail:0,skipped:0},
    {command:'node --test test/m83-number-pwa.e2e.test.mjs',pass:1,fail:0,skipped:0}],
  uniqueTests:68,
  reruns:[{command:'node --test systems/adventure-map/test/damage-number.test.mjs test/m83-number-browser.e2e.test.mjs',pass:8,
    reason:'Final strict ABI rejection of explicit null partition and boxed resource strings; same cases not counted twice'}],
  retryNote:'The first 122-map depth run hit the old 120s test timeout. Raised only its timeout to 600s; complete rerun passed in 276538ms with all maps/assertions retained.',
  collectionNote:'Commands executed separately. Collector validates existing artifacts, all published FieldPlans, script bytes, PNG versions and current fingerprints; it does not execute tests.',
  publication:{bundleId:bundle.bundleId,generation,contentEntries:bundle.content.length,mapCount:maps.length,maps,glyphCount:glyphPlan.length,
    skillManifest:{resources:133,decodedBytes:4745736},buildCommands:['node scripts/pwa/build-staging.mjs','node scripts/pwa/verify-staging.mjs'],
    rebuildNote:'Rebuilt staging after final ABI boundary tightening and reran the PWA on the final package.'},
  layouts:{count:layouts,maxWidth,maxHeight,miss:layoutDamageNumber(numberOutcome(0),glyphPlan).bounds},browser,pwa,
  fingerprints:await Promise.all(files.map(async path=>({path,sha256:sha(await readFile(new URL(path,root)))}))),
  remaining:['DR-07 trusted readiness/identity and rebinding','DR-08 live contact/atomic publication ownership','DR-09 global resource closure/budgets',
    'DR-10 joint contact acceptance','M82-PERF-01/02 and CMS079 G47 unchanged']};
await writeFile(new URL('design/references/M8.3-DR06-VALIDATION.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({tests:report.uniqueTests,maps:maps.length,layouts,fingerprints:report.fingerprints.length,bundleId:bundle.bundleId}));
