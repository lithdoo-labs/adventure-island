import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {sha} from './cost-candidate.mjs';

const dir=process.argv[2];
const read=name=>readFile(join(dir,name));
const json=async name=>JSON.parse(await read(name));
const costs=await json('M8.6-DR07-FINAL.json');
const {installation}=costs;
const {sha256}=installation;
assert.equal(sha(await read('staging/installation-bundle.json')),sha256);
const maps=await json('final-maps.json');
assert.equal(maps.sha256,sha256);
for(const key of ['entered','ticked','restored','tamperedRejected'])assert.equal(maps[key],122);
assert.deepEqual([...maps.maps].sort(),costs.maps.map(row=>row.mapId).sort());
assert.ok(costs.maps.every(row=>row.admitted));
assert.equal(costs.pairs.length,7503);
assert.deepEqual(costs.issues,[]);

const paths=['startup','retry','portals','seal','stun','slow','physical','magic','dispel','banish','tile','summon'];
const browser=[];
for(const name of paths){
  const receipt=await json('pwa/'+name+'.json');
  assert.equal(receipt.sha256,sha256);
  assert.equal(receipt.scenario,name);
  const row={...receipt.evidence,scenario:name,browser:receipt.browser};
  if(!['startup','retry','portals'].includes(name)){
    assert.ok(row.hit && row.paint?.paintedPixels>0 && row.paint.inViewport);
    row.screenshot='pwa/'+name+'.png';
    row.screenshotSha256=sha(await read(row.screenshot));
  }
  browser.push(row);
}

async function counts(file){
  const raw=await read(file),s=raw.toString();
  const result={file,sha256:sha(raw)};
  for(const name of ['tests','pass','fail','cancelled','skipped','todo']){
    const m=s.match(new RegExp('^[#ℹ] '+name+' (\\d+)','m'));
    assert.ok(m,'incomplete '+file+': '+name);
    result[name]=Number(m[1]);
  }
  assert.equal(result.fail+result.cancelled+result.todo,0,file);
  assert.equal(result.tests,result.pass+result.skipped,file);
  result.skippedCases=s.split(/\r?\n/).filter(line=>/^ok \d+ .*# SKIP/.test(line)||/^﹣/.test(line));
  assert.equal(result.skippedCases.length,result.skipped,file);
  assert.ok(result.skippedCases.every(line=>/symlink.*EPERM/i.test(line)));
  return result;
}
const suites=await Promise.all(['core.tap','bundle-final.tap','staging.tap'].map(counts));
const worker=await counts('packaged.tap');
assert.equal(worker.pass,36);
const python=(await read('python.log')).toString();
assert.match(python,/Ran 7 tests/);
assert.match(python,/^OK\s*$/m);
const result={installation,formalMaps:maps,costReport:'M8.6-DR07-FINAL.json',
  costReportSha256:sha(await read('M8.6-DR07-FINAL.json')),pairCount:costs.pairs.length,
  budgetViolations:costs.issues.length,browser,packagedWorker:worker,regression:suites,sourceImportTests:7,
  sourceEvidence:{summon:'Effect.wz/Summon.img/1',projectFrameDurationsMs:[100,100,100,100],
    nativeSkillToClipMapping:'unverified',nativeFrameTiming:'unverified'}};
await writeFile(join(dir,'M8.6-FINAL-ACCEPTANCE.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({sha256,scenarios:browser.length,suites:suites.map(({file,pass,skipped})=>({file,pass,skipped}))}));
