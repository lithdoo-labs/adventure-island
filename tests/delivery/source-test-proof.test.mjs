import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertReusableSourceProof,fixtureDigest} from '../../tools/testing/source-test-proof.mjs';
const tap='# tests 680\n# pass 680\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n';
const proof={execution:'executed',sourceSha:'a'.repeat(40),treeSha:'b'.repeat(40),fixtureSha256:'c'.repeat(64),node:'v24.22.3',platform:'linux',arch:'x64',imageOS:'ubuntu24',imageVersion:'20261210.1',runId:'42',tapSha256:createHash('sha256').update(tap).digest('hex')};
const run={event:'push',head_branch:'codex/wz-pages-delivery',status:'completed',conclusion:'success',head_sha:proof.sourceSha,id:42};
test('only the executed, successful trusted candidate with identical runtime, Git tree and every fixture qualifies',()=>{
  assertReusableSourceProof(proof,proof,run,tap);
  for(const key of ['treeSha','fixtureSha256','node','platform','arch','imageOS','imageVersion'])assert.throws(()=>assertReusableSourceProof(proof,{...proof,[key]:'changed'},run,tap));
  assert.throws(()=>assertReusableSourceProof({...proof,imageVersion:''},{...proof,imageVersion:''},run,tap));
  for(const [key,value] of Object.entries({event:'pull_request',head_branch:'main',status:'in_progress',conclusion:'failure',path:'.github/workflows/other.yml',head_sha:'d'.repeat(40),id:41}))assert.throws(()=>assertReusableSourceProof(proof,proof,{...run,[key]:value},tap));
  assert.throws(()=>assertReusableSourceProof({...proof,execution:'verified-existing-result'},proof,run,tap));
  assert.throws(()=>assertReusableSourceProof(proof,proof,run,tap+'changed'));
  const duplicated=tap+tap;
  assert.throws(()=>assertReusableSourceProof({...proof,tapSha256:createHash('sha256').update(duplicated).digest('hex')},proof,run,duplicated));
  for(const name of ['fail','cancelled','skipped','todo']){
    const changed=tap.replace('# '+name+' 0','# '+name+' 1');
    assert.throws(()=>assertReusableSourceProof({...proof,tapSha256:createHash('sha256').update(changed).digest('hex')},proof,run,changed));
  }
});
test('fixture digest covers exact bytes, directory member names and the declared fixture set',async t=>{
  await assert.rejects(()=>fixtureDigest({}));
  const root=await mkdtemp(join(tmpdir(),'source-proof-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'view'));await writeFile(join(root,'view','metadata'),'same\n');await writeFile(join(root,'candidate'),'candidate');
  const inputs={SOURCE_VIEW_ROOT:join(root,'view'),CANDIDATE:join(root,'candidate')},baseline=await fixtureDigest(inputs);
  assert.equal(await fixtureDigest({...inputs}),baseline);
  await writeFile(join(root,'view','metadata'),'same\r\n');assert.notEqual(await fixtureDigest(inputs),baseline);
  await writeFile(join(root,'view','metadata'),'same\n');await writeFile(join(root,'view','extra'),'');assert.notEqual(await fixtureDigest(inputs),baseline);
  assert.notEqual(await fixtureDigest({CANDIDATE:inputs.CANDIDATE}),baseline);
});
