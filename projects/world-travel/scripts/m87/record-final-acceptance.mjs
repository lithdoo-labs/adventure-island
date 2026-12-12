/** Final local acceptance from the unchanged DR07 package and bounded DR08 observations. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex'),json=async p=>JSON.parse(await readFile(p,'utf8'));
const paths=['DR01-SOURCE-IMPORT','DR02-ISOLATED-CONTENT','DR03-DISPLAY-STATE','DR04-NPC-RENDER','DR05-NPC-PREPARATION','DR06-FORMAL-INTEGRATION','DR07-PUBLICATION-COSTS'];
const prior={};for(const name of paths){const path='design/references/M8.7-'+name+'-VERIFICATION.json',bytes=await readFile(path),p=JSON.parse(bytes);
 assert.equal(p.status,'CLOSED',path);prior[path]=sha(bytes);}
const dr07=await json('design/references/M8.7-DR07-PUBLICATION-COSTS-VERIFICATION.json');
for(const [path,hash] of Object.entries(dr07.sourceHashes))assert.equal(sha(await readFile(path)),hash,path);
const bundlePath='.work/m87-dr07/final-v2/staging/installation-bundle.json';assert.equal(sha(await readFile(bundlePath)),dr07.installation.sha256);
const full=await json('.work/m87-dr08/full-run.json'),ring=await json('.work/m87-dr08/run.json'),banish=await json('.work/m87-dr07/final-v2/pwa/banish.json');
for(const r of [full,ring]){assert.equal(r.status,'CLOSED');assert.deepEqual(r.errors,[]);assert.ok(r.steps.every(s=>s.status==='passed'));assert.equal(r.sha256,dr07.installation.sha256);}
assert.equal(full.steps.length,6);assert.equal(ring.steps.length,1);assert.equal(banish.sha256,dr07.installation.sha256);assert.equal(banish.evidence.map,'211000000');assert.equal(banish.evidence.hit,true);
const maps=ring.steps[0].evidence.maps,actors=maps.flatMap(m=>m.npc);assert.equal(maps.length,6);
assert.deepEqual([...new Set(actors.map(n=>n.flip))].sort(),[false,true]);
const tvs=[...new Set(actors.filter(n=>n.screen).map(n=>n.id))].sort();assert.deepEqual(tvs,['9250023','9250024','9250046','9270004']);
assert.ok(actors.filter(n=>n.name.hideName).every(n=>n.painted.name.hidden));assert.ok(actors.some(n=>n.name.hideName));
assert.ok(actors.some(n=>n.name.sourceName?.length===13&&!n.painted.name.hidden));assert.ok(actors.some(n=>n.name.sourceFunc?.length===11&&n.painted.name.h>17));
const multipleMaps=new Map();for(const m of maps)for(const n of m.npc){const a=multipleMaps.get(n.id)??[];a.push({map:m.map,key:n.key});multipleMaps.set(n.id,a);}
const repeated=[...multipleMaps].filter(([,a])=>a.length>1).map(([templateId,a])=>{assert.equal(new Set(a.map(n=>n.key)).size,a.length);return {templateId,placements:a};});assert.ok(repeated.length);
const artifactPaths=['.work/m87-dr08/full-run.json','.work/m87-dr08/run.json','.work/m87-dr08/first-fixture-error.json',
 ...['demo-0','demo-1','demo-2','demo-3',...maps.map(m=>m.map)].map(n=>'.work/m87-dr08/'+n+'.png'),
 '.work/m87-dr07/final-v2/pwa/banish.json','.work/m87-dr07/final-v2/pwa/banish.png'];
const artifacts={};for(const path of artifactPaths){const b=await readFile(path);artifacts[path]={bytes:b.length,sha256:sha(b)};}
const proof={schemaVersion:1,date:'2026-12-11',status:'CLOSED',milestone:'M87-DR-08',localOnly:true,deployed:false,promotionPerformed:false,npcInteraction:false,
 head:dr07.head,submoduleHead:dr07.submoduleHead,branch:dr07.branch,installation:dr07.installation,priorEvidence:prior,artifacts,
 sourceChecks:{dr07SourceHashesUnchanged:Object.keys(dr07.sourceHashes).length,installationUnchanged:true,formalContent:dr07.formalContentUnchanged},
 budget:{startedAt:'2026-12-11T01:15:29Z',deadline:'2026-12-11T01:25:29Z',recordedAt:new Date().toISOString(),scope:'preparation, fixture correction, installation, execution, diagnosis, screenshot review, cleanup and documentation'},
 coverage:{fullRun:full.steps.map(s=>s.name),supplement:ring.steps.map(s=>s.name),maps:maps.map(m=>({map:m.map,npcCount:m.npc.length})),
  tvs,longNameCodePoints:13,longTitleCodePoints:11,hideNameVerified:true,bothSourceFlips:true,crossMapTemplateReuse:repeated,
  sameMapDuplicateTemplates:'No same-map duplicate visible template in any of the 122 reviewed plans; no invented NPC placement was added for acceptance.',
  banishment:{scenario:banish.scenario,...banish.evidence},foreground:'Reuse final DR04/05 real-browser composited foreground pixel checks from the 33 final regressions and exact DR07 classic-byte equality; DR08 adds formal scene screenshots, not a new synthetic foreground.',
  controls:'Real page keyboard and mouse. ArrowUp operates the existing world Portal; click/C/X/V never mutate NPC display revision or open a dialog.',
  cache:'A-B-A pauses/restores body/marker phase with fresh visuals; six-map ring evicts initial map from 3-entry shared cache and returns NPC demo phase 0.',
  tvTiming:'Supplement advances 2000 accepted ms per map; all installed TV media indices change while media/banner canvases remain prepared.'},
 fixture:{scope:full.fixture,workerAdapterSha256:sha(await readFile('scripts/m87/validate-final-pwa.mjs')),
  skillAdapter:'Existing scripts/m86/validate-final-pwa.mjs + pwa-fixture-worker.mjs, banish scenario only; same final-v2 installation.',
  firstAttempt:'Retained first-fixture-error.json: initial fixture incorrectly requested absent map222000000 instead of bootstrap; fixed outside installed bytes. No production repair or package rebuild.'},
 inheritedValidation:{broad:dr07.separatelyExecutedRegressions,targeted:dr07.tests.map(t=>({path:t.path,passed:t.passed,note:t.note})),maps:122,pairs:7503},
 boundaries:['No NPC interaction, quest logic or original-CMS behavior claim','System local fonts required; only this Windows Chromium environment accepted',
 'Existing high-DPR Canvas refusals retained','Controlled clock/entry/Portal/owner-input fixtures are not unmodified world travel or live quest conditions',
 'No runtime code, official FSDB, LoomRealm or final package changed during DR08','No commit, push or deployment'],remainingDrs:[]};
assert.ok(Date.now()<Date.parse(proof.budget.deadline),'DR08 budget exhausted');
await writeFile('design/references/M8.7-DR08-FINAL-ACCEPTANCE.json',JSON.stringify(proof,null,2)+'\n');
await writeFile('design/references/M8.7-FINAL-ACCEPTANCE.json',JSON.stringify({...proof,milestone:'M8.7',drs:Object.fromEntries(Array.from({length:8},(_,i)=>['M87-DR-0'+(i+1),'CLOSED']))},null,2)+'\n');
console.log(JSON.stringify({status:proof.status,tvs,actors:actors.length,maps:maps.length,sha256:dr07.installation.sha256}));
