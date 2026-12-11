/** Record final source, package, regression and actual keyboard evidence for the hub. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const sha=b=>createHash('sha256').update(b).digest('hex'),json=async p=>JSON.parse(await readFile(p,'utf8'));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024}).trim();
const installation=await json('.work/test-hub/installation.json'),cost=await json('.work/test-hub/costs.json'),pwa=await json('.work/test-hub/pwa/run.json');
assert.equal(sha(await readFile('dist/staging/adventure-island/installation-bundle.json')),installation.sha256);
for(const p of [cost,pwa]){assert.equal(p.sha256,installation.sha256);assert.equal(p.bundleId,installation.bundleId);}
assert.equal(cost.maps.length,123);assert.equal(cost.pairs.length,7626);assert.deepEqual(cost.issues,[]);
assert.equal(pwa.status,'passed');assert.equal(pwa.steps.length,6);assert.ok(pwa.steps.every(s=>s.status==='passed'));assert.deepEqual(pwa.errors,[]);
const tests=[];for(const [path,passed,skipped,note] of [
 ['.work/test-hub/regressions.tap',47,0,'NPC contracts/registration and legacy Portal regression'],
 ['.work/test-hub/final-tests.tap',27,0,'8 new content/lookup/pixel checks plus contracts/registration and 8 actual-browser cases'],
 ['.work/test-hub/runtime-tests-final.tap',88,1,'Formal main loop, M86 skills, M87 NPC; one pre-existing isolated handoff fixture absent'],
]){
 const bytes=await readFile(path),text=bytes.toString();assert.match(text,new RegExp('# pass '+passed+'\r?\n'));assert.match(text,/# fail 0\r?\n/);
 assert.match(text,new RegExp('# skipped '+skipped+'\r?\n'));tests.push({path,sha256:sha(bytes),passed,failed:0,skipped,note});
}
assert.equal(git('-C','loom-realm','rev-parse','HEAD'),'2967d43476e98286efcf17498e721f12c1f4cdb1');assert.equal(git('-C','loom-realm','status','--porcelain'),'');
assert.equal(git('diff','--name-only','--','design/references/M8.7*'),'','historical M87 records changed');
const prior={};for(const name of ['M8.7-FINAL-ACCEPTANCE.json','M8.7-DR07-PUBLICATION-COSTS-VERIFICATION.json']){
 const path='design/references/'+name;prior[path]=sha(await readFile(path));}
for(const path of git('diff','--name-only','--','content').split('\n').filter(Boolean)){
 assert.ok(path.startsWith('content/[FSDB]adventure/[group]map.ObjFrame/'),'unexpected rewrite of existing source '+path);
 const old=git('show','HEAD:'+path).split('\n').filter(Boolean).map(JSON.parse),current=(await readFile(path,'utf8')).split('\n').filter(Boolean).map(JSON.parse);
 assert.deepEqual(current.slice(0,old.length),old,'existing rows changed '+path);
}
const admission=await json('content/test-hub/admission.json');
for(const [file,key] of [['free-market-source.json','sourceSha256'],['free-market-plan.json','npcPlanSha256'],['free-market-mob-plan.json','mobPlanSha256'],
 ['free-market-field.json','fieldSha256'],['back-layout.json','backLayoutSha256'],['routes.json','routesSha256']])assert.equal(sha(await readFile('content/test-hub/'+file)),admission[key]);
const output='design/references/FREE-MARKET-TEST-HUB-VERIFICATION.json';
const changed=new Set([...git('ls-files','--modified','-z').split('\0'),...git('ls-files','--others','--exclude-standard','-z').split('\0')].filter(p=>p&&p!==output));
const sourceHashes={};for(const path of [...changed].sort())sourceHashes[path]=sha(await readFile(path));
const artifacts={};for(const path of ['.work/test-hub/installation.json','.work/test-hub/costs.json','.work/test-hub/pwa/run.json',
 ...['startup','200000000','211000100','230000000','return-in01','return-in02','return-in03','removed-exit'].map(n=>'.work/test-hub/pwa/'+n+'.png')]){
 const b=await readFile(path);artifacts[path]={bytes:b.length,sha256:sha(b)};}
const report={schemaVersion:1,date:'2026-12-11',status:'COMPLETE',branch:git('branch','--show-current'),implementationBase:git('rev-parse','HEAD'),
 submoduleHead:'2967d43476e98286efcf17498e721f12c1f4cdb1',deployed:false,npcInteraction:false,installation,
 source:admission,routes:await json('content/test-hub/routes.json'),priorEvidence:prior,sourceHashes,artifacts,tests,
 budget:{maps:123,pairs:7626,issues:[],peakScene:cost.peakScene,peakNpc:cost.peakNpc,skillAccounting:cost.skillAccounting,canvas:cost.canvas},
 pwa:{fixture:pwa.fixture,browser:pwa.browser,steps:pwa.steps.map(s=>({name:s.name,status:s.status})),errors:[]},
 coverage:['Actual initial hub and canonical non-initial village lookup','Three exact bidirectional links; Aquarium market00 preserved',
 'Old exit logical/pv/three associated decoration objects removed; real Up stays on hub','11 source NPCs, 10 new templates, fifth TV; no empty name strip',
 'All new stand PNG bytes/dimensions/RGBA verified; original oversized Back reconstructed without loss',
 'Original map source and global Canvas/resource limits retained; only three existing Obj frame groups extended',
 'Current production worker, all eight classic artifacts, actual installer and Service Worker verified','Real keyboard round trips and actual Retry, no altered browser data/worker/clock'],
 boundaries:['Requires the pinned ignored M87 final-v2 installation as build input; no fallback to legacy v4',
 'Old high-DPR refusals and local-font device conditions retained','No NPC interaction or market-room maps',
 'No commit/push/deployment performed by this implementation task']};
await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,files:changed.size,maps:123,pairs:7626,sha256:installation.sha256}));
