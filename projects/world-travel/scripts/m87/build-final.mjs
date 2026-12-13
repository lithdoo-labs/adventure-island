/** Compose the accepted M86 content and verified NPC delta with current production executables/classic scripts. */
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir,access } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyNpcContent,materializeNpcContent } from './derive-content.mjs';
import { CONTENT_SCRIPT_SOURCE_BINDINGS,bundleExecutableSource,assertExecutableGraph } from '../pwa/build-installation-bundle.mjs';
import { assertInstallationBudget } from '../pwa/assert-installation-budget.mjs';
import { buildPwaBundle } from '../../../../frameworks/loom-realm/apps/pwa/scripts/build-bundle.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const out=resolve(process.argv[2]??'.work/m87-dr07/final'),work=resolve('.work');assert.ok(out.startsWith(work+'\\')||out.startsWith(work+'/'));
await mkdir(out,{recursive:true});const output=join(out,'payload.json');
try{await access(output);throw Error('output already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
const candidateBytes=await readFile('.work/m87-dr02/candidate.json'),candidate=JSON.parse(candidateBytes),d=await verifyNpcContent(candidate);
const content=new Map(materializeNpcContent(candidate,d).map(e=>[e.namespace+'/'+e.key,e]));
for(const [id,path] of Object.entries(CONTENT_SCRIPT_SOURCE_BINDINGS)){
  const [kind,namespace,key]=id.split('\0'),body=(await readFile(path)).toString('base64');
  content.set(namespace+'/'+key,{databasePath:'adventure',kind,namespace,key,mime:'text/javascript; charset=utf-8',encoding:'base64',body});
}
const executables=[];
for(const e of d.baseline.executables){const source=e.logicalModule==='subsystems/adventure-map.mjs'
  ? await bundleExecutableSource(process.cwd(),'systems/adventure-map/subsystem.mjs',e.logicalModule):e.source;
  executables.push({...e,source,contentVersion:'sha256:'+sha(source)});}
assertExecutableGraph(executables);
const {bundleId,...base}=d.baseline;
const payload={...base,presentation:JSON.parse(await readFile('presentation.json','utf8')),executables,
  content:[...content.values()].sort((a,b)=>a.namespace<b.namespace?-1:a.namespace>b.namespace?1:a.key<b.key?-1:a.key>b.key?1:0)};
const budget=assertInstallationBudget(payload);await writeFile(output,JSON.stringify(payload),{flag:'wx'});
const build=await buildPwaBundle({bundlePath:output,outputDir:join(out,'staging'),appId:'adventure-island',basePath:'/pwa/adventure-island/'});
const bytes=await readFile(join(out,'staging/installation-bundle.json')),installed=JSON.parse(bytes);
assert.equal(installed.bundleId,build.bundleId);
const installation={...budget,bundleId:build.bundleId,generation:build.generation,fileBytes:bytes.length,sha256:sha(bytes),
  candidateSha256:sha(candidateBytes),m86Sha256:'2eb372957727aea5b4cc03cc61c2d14cafb5d772bea157ca472dbe8b7e374567',
  contentStamp:candidate.contentStamp,executables:executables.map(e=>({module:e.logicalModule,bytes:Buffer.byteLength(e.source),sha256:sha(e.source)}))};
await writeFile(join(out,'installation.json'),JSON.stringify(installation,null,2)+'\n');console.log(JSON.stringify({directory:out,...installation}));
