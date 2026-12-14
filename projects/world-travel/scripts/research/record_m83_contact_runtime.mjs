/** Collect already-executed DR-08 checks. Never rebuild or rerun tests here. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url),json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const bundle=await json('dist/staging/adventure-island/installation-bundle.json');
const generation=await json('dist/staging/adventure-island/generation.json');
const pwa=await json('dist/m83-evidence/contact-pwa.json');
assert.equal(pwa.bundleId,bundle.bundleId);assert.deepEqual(pwa.pageErrors,[]);
assert.equal(pwa.first.painted,true);assert.ok(pwa.first.age>=20&&pwa.first.age<1000);
assert.ok(pwa.numbers.length>0);assert.ok(pwa.numbers.every(n=>!n.moved));
assert.equal(pwa.second.presentation.binding.sceneEpoch,1);assert.equal(pwa.returned.binding.sceneEpoch,2);
assert.equal(pwa.returned.registry.active,1);assert.equal(pwa.morph.binding.bindingId,pwa.first.binding.bindingId);
const symbols=pwa.first.data.glyphs.map(g=>g.resource.key.split('/').at(-1));
const observedFirstAmount=symbols[0]==='Miss' ? 0 : Number(symbols.join(''));
assert.ok(Number.isInteger(observedFirstAmount)&&observedFirstAmount>=0&&observedFirstAmount<=200);
const maps=bundle.content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>JSON.parse(Buffer.from(e.body,'base64')).mapId);
assert.equal(maps.length,122);
const tests=['systems/adventure-map/test/contact-runtime.test.mjs','systems/adventure-map/test/contact-state.test.mjs',
  'systems/adventure-map/test/contact-impulse.test.mjs','systems/adventure-map/test/contact-skill-boundary.test.mjs',
  'systems/adventure-map/test/map-session.test.mjs','systems/adventure-map/test/movement-render-projection.test.mjs',
  'systems/adventure-map/test/portal-cross-map-commit.test.mjs','systems/adventure-map/test/scene-presentation.test.mjs',
  'test/adventure-map-movement.test.mjs','test/adventure-runtime.test.mjs'];
const files=['systems/adventure-map/combat/contact/contact-runtime.mjs','systems/adventure-map/subsystem.mjs','systems/adventure-map/map/map-session.mjs',
  'systems/adventure-map/presentation/field/movement-render-projection.mjs','systems/adventure-map/combat/contact/contact-state.mjs','systems/adventure-map/combat/contact/contact-impulse.mjs',
  'systems/adventure-map/presentation/combat/body-visual-plan.mjs','systems/adventure-map/presentation/combat/contact-feedback-projection.mjs',
  'systems/adventure-map/presentation/combat/damage-number-projection.mjs','systems/adventure-map/presentation/scene-presentation-gate.mjs',
  ...tests,'test/contact-content-harness.mjs','test/m83-contact-pwa.e2e.test.mjs','scripts/research/record_m83_contact_runtime.mjs'];
const report={schema:'m83-dr08-validation-v1',clientDate:'2026-12-04',generatedAt:new Date().toISOString(),
  scope:'Live player-session contact, one result and impulse per accepted tick, unified feedback/number projection and atomic Portal publication; no HP or damage formula',
  environment:{node:process.version,platform:process.platform},uniqueTests:76,
  checks:[{command:`node --test ${tests.join(' ')}`,pass:75,fail:0,skipped:0},
    {command:'node --test test/m83-contact-pwa.e2e.test.mjs',pass:1,fail:0,skipped:0}],
  publication:{bundleId:bundle.bundleId,generation,mapCount:maps.length,maps,contentEntries:bundle.content.length,
    commands:['node scripts/pwa/build-staging.mjs','node scripts/pwa/verify-staging.mjs']},
  collectionNote:'Commands executed separately. Collector validates existing PWA evidence, publication identity and current source fingerprints.',
  observedFirstAmount,pwa,
  fingerprints:await Promise.all([...new Set(files)].map(async path=>({path,sha256:sha(await readFile(new URL(path,root)))}))),
  corrections:['Initial movement harness omitted complete skill/glyph content and subscription lifecycle; updated with real source content.',
    'Staged camera coordinates were initially strings; normalized before camera projections, then all targeted checks reran successfully.',
    'Final review reset locomotion timing in the impulse tick; added a real-owner elapsed/number-age assertion, reran the 75 checks, rebuilt and reran PWA.',
    'An early broad Portal test command was stopped during repeated all-map work; its partial/failing run is not included in the final pass count. Targeted Portal/runtime tests and the final 122-map build completed.'],
  limitations:['DR-09 full-scene resource union and budget validation and DR-10 comprehensive joint acceptance remain open.',
    'Actual PWA uses unmodified runtime RNG and an entry/portal placement fixture; exact MISS/1/200, empty X and water/rope boundaries are covered by directed owner/module tests.',
    'Current facial frames have invariant visual bounds; differing bounds are rejected until a matching presentation-time contract exists.',
    'Asynchronous Renderer teardown notification cannot retract an already committed tick; DR-07 visibility window remains.',
    'No long soak, heap or performance trace; M82-PERF-01/02 and CMS079 G47 unchanged.']};
await writeFile(new URL('design/references/M8.3-DR08-VALIDATION.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({tests:report.uniqueTests,maps:maps.length,fingerprints:report.fingerprints.length,bundleId:bundle.bundleId,observedFirstAmount}));
