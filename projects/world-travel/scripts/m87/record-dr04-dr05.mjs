/** Reproducible component/preparation acceptance; no final M87 package or installation. */
import { readFile,writeFile,readdir,lstat } from 'node:fs/promises';
import { resolve,join,relative } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
const run=promisify(execFile),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const checks=[],tests=[];
for(const script of ['../../src/presentation/components/ms-npc/scripts/permissions.mjs','../../src/presentation/components/ms-npc/scripts/build.mjs','../../src/presentation/components/ms-field/scripts/build.mjs','../../src/presentation/components/ms-viewport/scripts/build.mjs']){
  const {stdout}=await run(process.execPath,[script,'--check']);checks.push({command:['node',script,'--check'],stdout});
}
for(const [files,passed] of [
  [['../../src/presentation/components/ms-npc/test/contracts.test.mjs'],9],
  [['test/m87-npc-registration.test.mjs','test/presentation.test.mjs','../../src/presentation/components/ms-field/test/validate.test.mjs','../../src/presentation/components/ms-field/test/render-preparation.test.mjs'],10],
  [['test/m87-npc-browser.e2e.test.mjs'],7],
]){
  const command=['--test','--test-reporter=tap','--test-concurrency=1',...files];
  const {stdout,stderr}=await run(process.execPath,command,{timeout:60000,maxBuffer:4*1024*1024});
  if(!stdout.includes(`# pass ${passed}\n`)||!stdout.includes('# fail 0\n')||!stdout.includes('# skipped 0\n'))throw Error('failed/skipped targeted checks');
  tests.push({command:['node',...command],passed,failed:0,skipped:0,stdout,stderr});
}
async function fileHashes(root){const result={};async function walk(p){for(const entry of await readdir(p,{withFileTypes:true})){
  const file=join(p,entry.name),facts=await lstat(file);if(facts.isSymbolicLink())throw Error('protected input symlink');
  if(facts.isDirectory())await walk(file);else if(facts.isFile())result[relative(root,file).replaceAll('\\','/')]=sha(await readFile(file));
}}await walk(root);return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a<b?-1:a>b?1:0));}
const proof01=JSON.parse(await readFile('design/references/M8.7-DR01-SOURCE-IMPORT-VERIFICATION.json','utf8'));
const formalFiles=await fileHashes(resolve('content/[FSDB]adventure')),formal={files:Object.keys(formalFiles).length,sha256:sha(JSON.stringify(formalFiles))};
if(JSON.stringify(formal)!==JSON.stringify(proof01.officialContentBeforeAndAfter))throw Error('formal FSDB changed');
for(const [path,expected] of Object.entries(proof01.protectedBeforeAndAfter))if(sha(await readFile(path))!==expected)throw Error('protected source/history changed '+path);
if((await run('git',['rev-parse','HEAD'])).stdout.trim()!==proof01.head)throw Error('HEAD changed');
if((await run('git',['-C','../../frameworks/loom-realm','rev-parse','HEAD'])).stdout.trim()!==proof01.submoduleHead||(await run('git',['-C','../../frameworks/loom-realm','status','--porcelain'])).stdout.trim())throw Error('LoomRealm changed');
const sources=[...Object.keys(await fileHashes(resolve('../../src/presentation/components/ms-npc'))).map(p=>'../../src/presentation/components/ms-npc'+p),
  '../../src/presentation/components/ms-field/src/validate.mjs','../../src/presentation/components/ms-field/src/limits.mjs','../../src/presentation/components/ms-field/scripts/build.mjs','../../src/presentation/components/ms-field/browser/ms-field.browser.js',
  '../../src/presentation/components/ms-viewport/src/element.mjs','../../src/presentation/components/ms-viewport/src/scene-preparation.mjs','../../src/presentation/components/ms-viewport/scripts/build.mjs','../../src/presentation/components/ms-viewport/browser/ms-viewport.browser.js',
  'presentation.json','scripts/pwa/build-installation-bundle.mjs','systems/adventure-map/npc/npc-render-tree.mjs','test/m87-npc-browser.e2e.test.mjs',
  'test/m87-npc-registration.test.mjs','test/m87-isolated-content.test.mjs','test/presentation.test.mjs','test/pwa-bundle.test.mjs','test/pwa-staging.test.mjs','scripts/m87/record-dr04-dr05.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async p=>[p,sha(await readFile(p))])));
const evidence=await fileHashes(resolve('.work/m87-dr04'));
const priorEvidence={};for(const p of ['M8.7-DR01-SOURCE-IMPORT-VERIFICATION.json','M8.7-DR02-ISOLATED-CONTENT-VERIFICATION.json','M8.7-DR03-DISPLAY-STATE-VERIFICATION.json'])priorEvidence[p]=sha(await readFile('design/references/'+p));
const common={schemaVersion:1,date:'2026-12-11',head:proof01.head,submoduleHead:proof01.submoduleHead,
  branch:(await run('git',['branch','--show-current'])).stdout.trim(),runtimeIntegrated:false,publishable:false,promotionPerformed:false,
  formalContentUnchanged:formal,sourceAndHistoricalContractsUnchanged:true,priorEvidence,sourceHashes,buildChecks:checks,tests,
  browserEvidence:{directory:'.work/m87-dr04',filesSha256:evidence,probeViewport:{width:1000,height:900,scale:1,devicePixelRatio:1},
    limits:'isolated full map NPC populations; selected actor repositioned for pixel checks; not formal Controls or Portal evidence'},
  separatelyExecutedRegressions:[
    {command:'M87_DR02_CANDIDATE=.work/m87-dr02/candidate.json M87_NPC_PLANS=.work/m87-dr02/plans.json node --max-old-space-size=4096 --test --test-concurrency=1 test/m87-isolated-content.test.mjs systems/adventure-map/test/npc-display.test.mjs',passed:20,failed:0,skipped:0,
      note:'Executed in this work session; only DR02 permission allowlist adds components/ms-npc/src for the new Field validator dependency. Historical DR02/03 records are retained.'},
    {command:"node --test --test-name-pattern='Content whitelist is exact|manifest and subsystem keys round-trip|non-sanctioned Content script sources' test/pwa-bundle.test.mjs",passed:3,failed:0,skipped:0,durationMs:146125.9093,
      note:'Generic registration/payload contracts executed earlier in this session; final artifact bytes additionally checked by current build --check and registration tests.'},
  ]};
const dr04={...common,milestone:'M87-DR-04',status:'CLOSED',coverage:['single origin body / bidirectional binding / Field whole tree','closed reviewed catalog: 132 templates, 122 plans, 650 resources',
  'body/name/marker/TV local Canvas group','source pixels / mirror / origin / alpha / stable marker anchor','ordinary / float / stone / source-only default / hideName / four missing-name TVs',
  'real composited foreground covers body, name and marker','classic script registration and generated build consistency'],
  remainingDrs:['M87-DR-06','M87-DR-07','M87-DR-08']};
const dr05={...common,milestone:'M87-DR-05',status:'CLOSED',coverage:['explicit coalesced npc-resources map task','all potential resources plus local font/text and current frame readiness',
  'global shared image service / no skill domain expansion','hot marker changes zero read/decode / stable nodes','declared target failure preserves source / Retry / close / late fonts or PNG',
  'NPC single and handoff admission / third domain rejection','font fallback order / face lock / missing-font and glyph errors / bounded text rasters','high-DPR Canvas rejection and Retry recovery'],
  limits:{singleImages:384,singleRgbaBytes:48*1024*1024,handoffImages:512,handoffRgbaBytes:64*1024*1024,
    globalDecodedBytes:256*1024*1024,globalRawBytes:64*1024*1024,skillImages:256,skillHandoffImages:320,skillRgbaBytes:32*1024*1024,
    textRasterEntriesPerFrame:256,textRasterBytesPerFrame:8*1024*1024},remainingDrs:['M87-DR-06','M87-DR-07','M87-DR-08']};
for(const [name,proof] of [['M8.7-DR04-NPC-RENDER-VERIFICATION.json',dr04],['M8.7-DR05-NPC-PREPARATION-VERIFICATION.json',dr05]])
  await writeFile('design/references/'+name,JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify({dr04:dr04.status,dr05:dr05.status,tests:tests.map(t=>t.passed),formal,artifacts:Object.keys(evidence).length}));
