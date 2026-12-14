/** Same accepted Content, frozen original code versus current LRSS/MSC code. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeInstallShell} from '../../projects/world-travel/scripts/pwa/install-shell.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),game=resolve(root,'projects/world-travel');
const out=resolve(root,'.work/original-new-comparison');await mkdir(out,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=await readFile(resolve(root,'tests/fixtures/original-presentation.json.gz'));
const manifest=JSON.parse(await readFile(resolve(root,'tests/fixtures/original-presentation.manifest.json')));
assert.equal(sha(raw),manifest.snapshotSha256);const original=JSON.parse(gunzipSync(raw));
const currentPath=resolve(game,'dist/staging/adventure-island/installation-bundle.json');
const current=JSON.parse(await readFile(currentPath));
const {bundleId,...reference}=structuredClone(current);reference.executables=original.executables;
const scripts=new Map(original.scripts.map(e=>[e.namespace+'/'+e.key,e]));
reference.content=reference.content.map(e=>scripts.get(e.namespace+'/'+e.key)??e);
await writeFile(resolve(out,'original-payload.json'),JSON.stringify(reference));
const staging=resolve(out,'original-staging');assert.equal(relative(out,staging),'original-staging');
for(const dir of [root,resolve(root,'.work'),out])assert.ok(!(await lstat(dir)).isSymbolicLink());
try{assert.ok(!(await lstat(staging)).isSymbolicLink());}catch(e){if(e.code!=='ENOENT')throw e;}
const build=spawnSync(process.execPath,[resolve(root,'frameworks/loom-realm/apps/pwa/scripts/build-bundle.mjs'),'--bundle',resolve(out,'original-payload.json'),'--app-id','adventure-island','--base-path','/pwa/world-travel/','--output-dir',staging],{cwd:game,encoding:'utf8',maxBuffer:4*1024*1024});
assert.equal(build.status,0,build.stderr);await writeInstallShell(staging);
const reports={};
for(const [name,dir] of [['original',staging],['current',resolve(game,'dist/staging/adventure-island')]]){
  console.log(`Checking ${name} game in Chromium`);
  const browserOut=resolve(out,name);
  const run=spawnSync(process.execPath,['scripts/test-hub/validate-pwa.mjs'],{cwd:game,env:{...process.env,GAME_STAGING_DIR:dir,GAME_BROWSER_OUTPUT:browserOut},encoding:'utf8',maxBuffer:4*1024*1024});
  await writeFile(resolve(out,name+'.log'),(run.stdout??'')+(run.stderr??''));
  process.stdout.write(run.stdout??'');assert.equal(run.status,0,run.stderr??'browser failed');
  reports[name]=JSON.parse(await readFile(resolve(browserOut,'run.json')));
}
const project=r=>r.steps.map(s=>({name:s.name,status:s.status,map:s.evidence?.map,npcs:s.evidence?.npcs?.map(n=>n.id),city:s.evidence?.city?.map,back:s.evidence?.back?.map}));
assert.deepEqual(project(reports.current),project(reports.original));
const data=reference.content.filter(e=>!scripts.has(e.namespace+'/'+e.key));
assert.deepEqual(data,current.content.filter(e=>!scripts.has(e.namespace+'/'+e.key)));
const result={status:'passed',scope:'Same accepted 123-map Content; frozen pre-extraction original worker and MSC artifacts versus current worker and MSC artifacts. Real keyboard, clocks and resources; no runtime relocation hook.',originalBundle:reports.original.bundleId,currentBundle:reports.current.bundleId,unchangedContentEntries:data.length,steps:project(reports.current),browser:reports.current.browser};
await writeFile(resolve(out,'comparison.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
