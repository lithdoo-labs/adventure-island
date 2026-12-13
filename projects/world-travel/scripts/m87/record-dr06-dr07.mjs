/** Record verified production integration and one final installation; never promote content. */
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,lstat} from 'node:fs/promises';
import {resolve,join,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {CONTENT_SCRIPT_SOURCE_BINDINGS,bundleExecutableSource} from '../pwa/build-installation-bundle.mjs';
const run=promisify(execFile),sha=b=>createHash('sha256').update(b).digest('hex');
const directory=process.argv[2]??'.work/m87-dr07/final-v2';
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const installation=await json(join(directory,'installation.json'));
const bundleBytes=await readFile(join(directory,'staging/installation-bundle.json'));
assert.equal(sha(bundleBytes),installation.sha256);
const bundle=JSON.parse(bundleBytes),maps=await json(join(directory,'maps.json')),
  costs=await json(join(directory,'costs.json')),installed=await json(join(directory,'installer.json'));
for(const p of [maps,costs,installed]){assert.equal(p.sha256,installation.sha256);assert.equal(p.bundleId,installation.bundleId);}
assert.equal(bundle.bundleId,installation.bundleId);
for(const [identity,path] of Object.entries(CONTENT_SCRIPT_SOURCE_BINDINGS)){
  const [,namespace,key]=identity.split('\0'),e=bundle.content.find(e=>e.namespace===namespace&&e.key===key);
  assert.equal(e.body,(await readFile(path)).toString('base64'),'stale final classic '+path);
}
const worker=bundle.executables.find(e=>e.logicalModule==='subsystems/adventure-map.mjs');
assert.equal(worker.source,await bundleExecutableSource(process.cwd(),'systems/adventure-map/subsystem.mjs',worker.logicalModule));
assert.equal(maps.entered,122);assert.equal(maps.ticked,122);assert.equal(maps.restored,122);
assert.equal(maps.independentNpcMissPreservesMob,true);assert.equal(maps.ttlExpired,true);
assert.equal(costs.maps.length,122);assert.equal(costs.pairs.length,7503);assert.deepEqual(costs.issues,[]);
assert.equal(installed.state,'complete');assert.equal(installed.executables,2);assert.equal(installed.contentCount,6084);
assert.equal(installed.allContentVersionsMatched,true);assert.equal(installed.npcReady,true);
assert.equal(installed.npcCount,32);assert.equal(installed.fontPreparation.maps,122);assert.deepEqual(installed.errors,[]);
const builds=[];
for(const script of ['../../src/presentation/components/ms-npc/scripts/permissions.mjs','../../src/presentation/components/ms-npc/scripts/build.mjs',
  '../../src/presentation/components/ms-field/scripts/build.mjs','../../src/presentation/components/ms-viewport/scripts/build.mjs']){
  const {stdout}=await run(process.execPath,[script,'--check']);builds.push({command:['node',script,'--check'],stdout});
}
const tests=[];
for(const [path,passed,note] of [
  ['.work/m87-dr07/final-regressions.tap',33,'NPC contracts/classic registration/8 real-browser cases/viewport layout/Field preparation'],
  ['.work/m87-dr07/final-v1/formal-npc.tap',6,'5 formal Frame cases; one empty filtered file-level subtest; not 6 NPC cases'],
  ['.work/m87-dr07/final-v1/npc-state.tap',12,'All pure NPC display checks, including 12 omitted by the broad run without M87_NPC_PLANS'],
]){
  const bytes=await readFile(path),stdout=bytes.toString();
  assert.match(stdout,new RegExp('# pass '+passed+'\r?\n'));assert.match(stdout,/# fail 0\r?\n/);assert.match(stdout,/# skipped 0\r?\n/);
  tests.push({path,sha256:sha(bytes),passed,failed:0,skipped:0,note,stdout});
}
async function tree(root){const files={};async function walk(p){for(const entry of await readdir(p,{withFileTypes:true})){
  const path=join(p,entry.name),s=await lstat(path);assert.equal(s.isSymbolicLink(),false);
  if(s.isDirectory())await walk(path);else if(s.isFile())files[relative(root,path).replaceAll('\\','/')]=sha(await readFile(path));
}}await walk(root);return Object.fromEntries(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0));}
const proof01=await json('design/references/M8.7-DR01-SOURCE-IMPORT-VERIFICATION.json');
const files=await tree(resolve('content/[FSDB]adventure')),formal={files:Object.keys(files).length,sha256:sha(JSON.stringify(files))};
assert.deepEqual(formal,proof01.officialContentBeforeAndAfter);
for(const [path,expected] of Object.entries(proof01.protectedBeforeAndAfter))assert.equal(sha(await readFile(path)),expected,path);
assert.equal((await run('git',['rev-parse','HEAD'])).stdout.trim(),proof01.head);
assert.equal((await run('git',['-C','../../frameworks/loom-realm','rev-parse','HEAD'])).stdout.trim(),proof01.submoduleHead);
assert.equal((await run('git',['-C','../../frameworks/loom-realm','status','--porcelain'])).stdout.trim(),'');
const priorEvidence={};for(const name of ['DR01-SOURCE-IMPORT','DR02-ISOLATED-CONTENT','DR03-DISPLAY-STATE','DR04-NPC-RENDER','DR05-NPC-PREPARATION']){
  const p='design/references/M8.7-'+name+'-VERIFICATION.json';priorEvidence[p]=sha(await readFile(p));
}
const hashes={};for(const root of ['systems/adventure-map','../../src/presentation/components/ms-npc','../../src/presentation/components/ms-field','../../src/presentation/components/ms-viewport','scripts/m87'])
  for(const [path,hash] of Object.entries(await tree(resolve(root))))hashes[root+'/'+path]=hash;
for(const path of ['presentation.json','scripts/pwa/build-installation-bundle.mjs','test/adventure-runtime.test.mjs','test/m87-npc-browser.e2e.test.mjs'])
  hashes[path]=sha(await readFile(path));
const artifacts={};for(const name of ['installation.json','maps.json','costs.json','installer.json','installed-startup.png']){
  const path=join(directory,name).replaceAll('\\','/'),bytes=await readFile(path);artifacts[path]={bytes:bytes.length,sha256:sha(bytes)};
}
const broad={command:"M86_COMPLETE_CANDIDATE=.work/m8.6-dr02/complete-skills-v2.json M87_DR02_CANDIDATE=.work/m87-dr02/candidate.json node --max-old-space-size=4096 --test --test-concurrency=2 test/adventure-runtime.test.mjs systems/adventure-map/test/*.test.mjs components/ms-field/test/validate.test.mjs",
  tests:531,passed:518,failed:0,skipped:13,durationMs:217957.9584,
  capture:'Executed in this work session; terminal footer collected from command session 94199, exit 0. Full raw stream was not persisted.',
  skips:'12 NPC pure checks lacked M87_NPC_PLANS and subsequently passed separately; 1 old M86 isolated handoff check lacked M86_HANDOFF_BUNDLE. No skipped check is claimed passed.',
  boundary:'Broad run precedes only the viewport resource-client cancellation fix and two additional NPC formal tests; 33 final targeted regressions cover that fix. Production worker unchanged, freshly re-bundled equality checked.'};
const common={schemaVersion:1,date:'2026-12-11',branch:(await run('git',['branch','--show-current'])).stdout.trim(),
  head:proof01.head,submoduleHead:proof01.submoduleHead,runtimeIntegrated:true,promotionPerformed:false,deployed:false,npcInteraction:false,
  formalContentUnchanged:formal,sourceAndHistoricalContractsUnchanged:true,priorEvidence,sourceHashes:hashes,buildChecks:builds,tests,
  separatelyExecutedRegressions:[broad],installation,artifacts,remainingDrs:['M87-DR-08']};
const dr06={...common,milestone:'M87-DR-06',status:'CLOSED',
  coverage:['independent NPC Content reader and depth v2 in formal owner','accepted 20 ms co-publication; rejected publication/retry preserves pending input and phases',
    'single bounded trusted-owner batch; no DOM/Controls NPC input','real Frame Portal target failure/retry/A-B-A; source keeps accepted ticks while preparing',
    'same-map Portal preserves body identities/phases/override','real 129/4 skill banishment waits for NPC readiness and captures latest source sidecar',
    'shared 3-entry Mob/NPC cache and 300000 ms TTL; independent NPC miss preserves valid Mob generation',
    'target map task uses actual Frame font/global image service and all phase samples','resource-client replacement cancels target; late PNG cannot acknowledge ready; Frame close retires owners'],
  finalMapSessions:maps,browserEvidenceBoundary:'122 final map sessions are actual MapSession/Content consumers, not 122 Controls journeys; installer font preparation is direct actual installed viewport task exercise.'};
const dr07={...common,milestone:'M87-DR-07',status:'CLOSED',
  coverage:['full admitted M86 package inherited; v5 map / skill v2 / player v3 preserved','current worker and all eight classic artifacts equal final installation',
    '122 maps / 7503 unordered including same-map combinations','NPC/global/skill image limits; raw bytes; per-instance data/rank/nodes; retained/preparation Canvas and text/cache bounds',
    'accounting service rejection preserves source, hot zero read/decode, recovery and zero references','real Chromium installer/IDB/worker startup and all Content versions match',
    'all 122 installed NPC map font/target tasks prepare successfully on Microsoft YaHei'],
  costs:{maps:122,pairs:7503,issues:[],versions:costs.versions,peakScene:costs.peakScene,
    peakNpc:costs.peakNpc,fontRasterBoundPerFrame:costs.fontRasterBoundPerFrame,npcInactiveCacheUpperBytes:costs.npcInactiveCacheUpperBytes,
    resourceProbe:costs.resourceProbe,canvasAccounting:costs.canvasAccounting,
    higherDprRefusalMapCounts:[1,2,4].map((ratio,i)=>({ratio,maps:costs.maps.filter(m=>m.canvas[i].rejections.length).length})),
    maxNpcImages:Math.max(...costs.pairs.map(p=>p.npc.images)),maxNpcBodyDataBytes:Math.max(...costs.maps.map(m=>m.maxNpcDataBytes))},
  installed:{state:installed.state,browserVersion:installed.browserVersion,contentCount:installed.contentCount,
    contentIndexEntries:installed.contentIndexEntries,allContentVersionsMatched:true,executables:2,npcCount:32,npcReady:true,
    font:installed.fontPreparation.font,fontMaps:122,resourceConfig:installed.resources.config,errors:[]},
  boundaries:['Local tested installation, not a deployment or official FSDB promotion','Physical JSON bytes differ from conservative installer accounting',
    'DPR 2/4 failures are retained; no promise every map accepts high DPR','Header-size service accounting probe is not a browser/GPU memory measurement',
    'System local-font availability remains a device condition','DR08 full Controls/visual/noninteraction acceptance remains OPEN on these exact bytes']};
for(const [path,p] of [['M8.7-DR06-FORMAL-INTEGRATION-VERIFICATION.json',dr06],['M8.7-DR07-PUBLICATION-COSTS-VERIFICATION.json',dr07]])
  await writeFile('design/references/'+path,JSON.stringify(p,null,2)+'\n');
console.log(JSON.stringify({dr06:dr06.status,dr07:dr07.status,bundleId:installation.bundleId,sha256:installation.sha256,formal,tests:tests.map(t=>t.passed)}));
