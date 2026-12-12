/** Run original regression assertions using the original reviewed record fixtures. */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),game=resolve(root,'projects/world-travel');
const out=resolve(root,'.work/original-runtime');await mkdir(out,{recursive:true});
const bytes=await readFile(resolve(root,'tests/fixtures/original-runtime-records.json.gz'));
const manifest=JSON.parse(await readFile(resolve(root,'tests/fixtures/original-runtime-records.manifest.json')));
assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.snapshotSha256);
const fixtures=JSON.parse(gunzipSync(bytes));
const env={...process.env},exports=[];
for(const [name,key] of [['m86','M86_COMPLETE_CANDIDATE'],['m87','M87_DR02_CANDIDATE'],['npc','M87_NPC_PLANS']]){
  env[key]=resolve(out,name+'.json');await writeFile(env[key],JSON.stringify(fixtures[name]));
  exports.push([key,env[key]]);
}
if(process.argv.includes('--prepare-only')){
  const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
  await writeFile(resolve(out,'fixture-env.sh'),exports.map(([k,v])=>`export ${k}=${quote(v)}`).join('\n')+'\n');
  if(process.argv.includes('--github-env')&&process.env.GITHUB_ENV){
    const {appendFile}=await import('node:fs/promises');await appendFile(process.env.GITHUB_ENV,exports.map(([k,v])=>`${k}=${v}`).join('\n')+'\n');
  }
  console.log('Prepared hash-verified original regression fixtures');process.exit(0);
}
const requested=process.argv.slice(2);
if(requested.includes('--game-suite')){
  const pkg=JSON.parse(await readFile(resolve(game,'package.json')));
  assert.ok(pkg.scripts.test.startsWith('node --test '));
  requested.splice(0,requested.length,...pkg.scripts.test.slice('node --test '.length).split(/\s+/));
}
const args=['--test','--test-reporter=tap',...requested];
if(args.length===2)args.push('test/adventure-runtime.test.mjs','systems/adventure-map/test/*.test.mjs');
const log=createWriteStream(resolve(out,'tests.tap'));
const run=spawn(process.execPath,args,{cwd:game,env,stdio:['ignore','pipe','pipe']});
run.stdout.on('data',chunk=>{log.write(chunk);process.stdout.write(chunk);});
run.stderr.on('data',chunk=>{log.write(chunk);process.stderr.write(chunk);});
const code=await new Promise((resolve,reject)=>{run.once('error',reject);run.once('close',resolve);});
await new Promise((resolve,reject)=>{log.once('error',reject);log.end(resolve);});
process.exitCode=code??1;
