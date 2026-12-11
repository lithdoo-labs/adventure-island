/** Verify the installed hub bytes against the current executable and classic artifacts. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CONTENT_SCRIPT_SOURCE_BINDINGS,bundleExecutableSource} from '../pwa/build-installation-bundle.mjs';
import {assertInstallShell} from '../pwa/install-shell.mjs';
import {assertInstallationBudget} from '../pwa/assert-installation-budget.mjs';
import {verifyFlowFields} from './verify-flow-fields.mjs';
const path='dist/staging/adventure-island/installation-bundle.json',bytes=await readFile(path),payload=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
for(const [id,path] of Object.entries(CONTENT_SCRIPT_SOURCE_BINDINGS)){
 const [,ns,key]=id.split('\0'),e=payload.content.find(e=>e.namespace===ns&&e.key===key);assert.equal(e.body,(await readFile(path)).toString('base64'),'stale classic '+path);
}
const executable=payload.executables.find(e=>e.logicalModule==='subsystems/adventure-map.mjs');
assert.equal(executable.source,await bundleExecutableSource(process.cwd(),'systems/adventure-map/subsystem.mjs',executable.logicalModule),'stale production executable');
const decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
assert.equal(decode(payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='bootstrap')).mapId,'910000000');
assert.equal(decode(payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='map222000000')).mapId,'222000000');
await assertInstallShell('dist/staging/adventure-island');
const report={bundleId:payload.bundleId,sha256:sha(bytes),fileBytes:bytes.length,initialMapId:'910000000',classicArtifacts:Object.keys(CONTENT_SCRIPT_SOURCE_BINDINGS).length,
 workerSha256:sha(executable.source),...assertInstallationBudget(payload)};
await mkdir('.work/test-hub',{recursive:true});await writeFile('.work/test-hub/installation.json',JSON.stringify(report,null,2)+'\n');
await writeFile('.work/test-hub/flow-fields.json',JSON.stringify(await verifyFlowFields(payload),null,2)+'\n');
await import('./audit-costs.mjs');console.log(JSON.stringify(report));
