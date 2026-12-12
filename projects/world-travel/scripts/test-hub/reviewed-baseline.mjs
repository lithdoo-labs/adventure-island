import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
export const BASELINE_SHA='0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3';
const gameRoot=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
/** Lossless Content snapshot from the accepted package; all file bytes verified. */
export async function readReviewedBaseline(root=gameRoot){
  root=resolve(root);
  const dir=resolve(root,'content/test-hub/baseline');
  const manifest=JSON.parse(await readFile(resolve(dir,'manifest.json'),'utf8'));
  assert.equal(manifest.version,1);assert.equal(manifest.sourceArchiveSha256,BASELINE_SHA);
  const bytes=await readFile(resolve(dir,'accepted-m87.json.gz'));
  assert.equal(sha(bytes),manifest.snapshotSha256,'reviewed baseline snapshot changed');
  const result=JSON.parse(gunzipSync(bytes));let external=0;
  for(const entry of result.content){
    if(!entry.sourceFile)continue;
    const path=resolve(root,entry.sourceFile),inside=relative(root,path);
    assert.ok(inside&&!inside.startsWith('..')&&!isAbsolute(inside),'unsafe snapshot path');
    const body=await readFile(path);assert.equal(sha(body),entry.sha256,entry.sourceFile);
    delete entry.sourceFile;delete entry.sha256;entry.body=body.toString('base64');external++;
  }
  assert.equal(result.content.length,manifest.entries);assert.equal(external,manifest.externalPngs);
  return result;
}
