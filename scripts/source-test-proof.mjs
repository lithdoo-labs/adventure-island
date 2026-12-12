/** Reuse only a successful trusted candidate's exact-input source regression. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,readdir,readFile,readlink,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

export async function fixtureDigest(fixtures) {
  const names=Object.keys(fixtures).sort();
  assert.ok(names.length>0,'at least one source fixture is required');
  const hash=createHash('sha256');
  async function visit(path,name) {
    const entry=await lstat(path);
    hash.update(JSON.stringify([name,entry.isSymbolicLink()?'link':entry.isDirectory()?'directory':'file'])+'\n');
    if(entry.isSymbolicLink())hash.update(createHash('sha256').update(await readlink(path)).digest());
    else if(entry.isDirectory())for(const child of (await readdir(path)).sort())await visit(resolve(path,child),name+'/'+child);
    else {assert.ok(entry.isFile());const file=createHash('sha256');for await(const chunk of createReadStream(path))file.update(chunk);hash.update(file.digest());}
  }
  for(const name of names)await visit(fixtures[name],name);
  return hash.digest('hex');
}
export function assertReusableSourceProof(proof,current,run,tap) {
  assert.equal(run.event,'push');assert.equal(run.head_branch,'codex/wz-pages-delivery');
  assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');
  if(run.path!==undefined)assert.equal(run.path,'.github/workflows/pwa-ci.yml');
  assert.equal(run.head_sha,proof.sourceSha);assert.equal(String(run.id),proof.runId);
  assert.equal(proof.execution,'executed');
  assert.ok(proof.imageOS&&proof.imageVersion,'runner image identity is required');
  for(const key of ['treeSha','fixtureSha256','node','platform','arch','imageOS','imageVersion'])assert.equal(proof[key],current[key],key);
  const count=name=>{const matches=[...tap.matchAll(new RegExp('^# '+name+' (\\d+)$','gm'))];assert.equal(matches.length,1,name);return Number(matches[0][1]);};
  assert.ok(count('tests')>0);assert.equal(count('pass'),count('tests'));
  for(const key of ['fail','cancelled','skipped','todo'])assert.equal(count(key),0,key);
  assert.equal(createHash('sha256').update(tap).digest('hex'),proof.tapSha256);
}
export async function sourceTestProof(root,fixtures) {
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  return {execution:'executed',sourceSha:git('rev-parse','HEAD'),treeSha:git('rev-parse','HEAD^{tree}'),
    fixtureSha256:await fixtureDigest(fixtures),node:process.version,platform:process.platform,arch:process.arch,
    imageOS:process.env.ImageOS??'',imageVersion:process.env.ImageVersion??'',runId:process.env.GITHUB_RUN_ID??'local'};
}
export async function reuseMergedSourceTests(root,current) {
  const repo='lithdoo-labs/adventure-island';
  if(process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push')return false;
  if(process.env.GITHUB_REPOSITORY&&process.env.GITHUB_REPOSITORY!==repo)return false;
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const parents=git('show','-s','--format=%P','HEAD').split(' ');
  if(parents.length!==2||git('rev-parse',parents[1]+'^{tree}')!==current.treeSha)return false;
  const gh=(...args)=>execFileSync('gh',args,{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
  let directory=null;
  try {
    const runs=JSON.parse(gh('api',`repos/${repo}/actions/workflows/pwa-ci.yml/runs?head_sha=${parents[1]}&event=push&status=success&per_page=30`)).workflow_runs;
    const run=runs.find(r=>r.head_sha===parents[1]&&r.head_branch==='codex/wz-pages-delivery'&&r.conclusion==='success');
    if(!run)return false;
    directory=await mkdtemp(join(tmpdir(),'source-proof-download-'));
    gh('run','download',String(run.id),'--repo',repo,'--name','product-evidence','--dir',directory);
    const proof=JSON.parse(await readFile(resolve(directory,'.work/pages/source-tests.proof.json'),'utf8'));
    const tap=await readFile(resolve(directory,'.work/pages/source-tests.tap'),'utf8');
    assertReusableSourceProof(proof,current,run,tap);
    await mkdir(resolve(root,'.work/pages'),{recursive:true});
    await writeFile(resolve(root,'.work/pages/source-tests.qualified.tap'),tap);
    await writeFile(resolve(root,'.work/pages/source-tests.proof.json'),JSON.stringify({...current,execution:'verified-existing-result',qualifiedRun:run.id,qualifiedSourceSha:proof.sourceSha,tapSha256:proof.tapSha256},null,2));
    console.log(`Verified existing zero-skip source regression: ${run.html_url}; identical Git tree, runtime and all fixture bytes.`);
    return true;
  } catch(error) {console.log('Existing source-test evidence unavailable or different; executing the complete suite:',error.message);return false;}
  finally {if(directory)await rm(directory,{recursive:true,force:true});}
}
export async function saveSourceProof(root,proof,tap) {
  await mkdir(resolve(root,'.work/pages'),{recursive:true});
  await writeFile(resolve(root,'.work/pages/source-tests.proof.json'),JSON.stringify({...proof,tapSha256:createHash('sha256').update(tap).digest('hex')},null,2));
}
