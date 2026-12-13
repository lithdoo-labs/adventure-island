/** Package the current run's numeric evidence without changing product content. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const dir='design/architecture/evidence/issue70-78',sha=b=>createHash('sha256').update(b).digest('hex');await mkdir(dir,{recursive:true});
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const installation=await json('.work/test-hub/installation.json'),flow=await json('.work/test-hub/flow-fields.json');
const pwa=await json('.work/issue70-78/pwa.json'),background=await json('.work/issue66/verification.json'),pixels=await json('.work/issue70-78/obj-pixels.json');
assert.equal(pwa.publishedBundleId,installation.bundleId);assert.equal(background.publishedBundleId,installation.bundleId);assert.deepEqual(pixels.failures,[]);
const reference=await json(dir+'/openms-background-reference.json'),gmsRoot='.work/references/maplestory-v62-decomp';
const gmsCommit=execFileSync('git',['-C',gmsRoot,'rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(gmsCommit,'e7e4ca75337fbb9581127614f7de8b6bfa83e4be');
const gmsFiles={};for(const name of ['FUN_005a08cb.c','FUN_005a1a4d.c','FUN_005a3a5d.c','FUN_005a4e8c.c']){
 const path='src/c/gmsv62/'+name;assert.equal(execFileSync('git',['-C',gmsRoot,'diff','HEAD','--',path],{encoding:'utf8'}),'');gmsFiles[path]=sha(await readFile(gmsRoot+'/'+path));
}
const sources={};for(const path of ['../../src/presentation/projection/map-adapter/obj-flow-geometry.mjs','../../src/presentation/projection/map-adapter/obj-flow.mjs',
 '../../src/presentation/projection/map-adapter/resolve.mjs','../../src/presentation/projection/map-adapter/project.mjs','../../src/presentation/projection/map-adapter/back-layout.mjs',
 '../../src/presentation/components/ms-field/src/validate.mjs','../../src/presentation/components/ms-field/src/elements.mjs','../../src/presentation/components/ms-field/browser/ms-field.browser.js',
 'systems/adventure-map/presentation/field/viewport-view-projection.mjs','systems/adventure-map/validation/map-m7-publishability.mjs',
 'scripts/test-hub/refresh-flow-fields.mjs','scripts/test-hub/build.mjs','scripts/test-hub/verify-flow-fields.mjs'])sources[path]=sha(await readFile(path));
const checks={};for(const [name,path]of Object.entries({referenceAndPixels:'.work/flow-reference-final.log',fieldAndMapRegression:'.work/flow-regression-final.log',
 pwaJoint:'.work/flow-joint-pwa-final.log',postClockCorrectionBrowser:'.work/flow-browser-final.log',hub:'.work/flow-hub-final.log'})){
 const bytes=await readFile(path),text=bytes.toString();
 assert.match(text,/ℹ fail 0/u);
 checks[name]={path,sha256:sha(bytes),tests:Number(text.match(/ℹ tests (\d+)/u)?.[1]),passed:Number(text.match(/ℹ pass (\d+)/u)?.[1]),skipped:Number(text.match(/ℹ skipped (\d+)/u)?.[1])};
}
for(const [source,name]of [['.work/issue70-78/pwa.json','pwa.json'],['.work/issue66/verification.json','background-pwa.json'],['.work/issue70-78/obj-pixels.json','obj-pixels.json'],
 ['.work/issue70-78/flow3-lifecycle.json','flow3-lifecycle.json'],['.work/test-hub/flow-fields.json','flow-fields.json']])await copyFile(source,dir+'/'+name);
const screenshots={};for(const [source,name]of [['.work/issue66/native-start-current.png','native-current.png'],['.work/issue66/wide-right-current.png','wide-current.png'],
 ['.work/issue66/native-start-old-order-control.png','old-order-positive-control.png'],['.work/issue70-78/pwa-230010200-1.png','water-map.png']]){
 await copyFile(source,dir+'/'+name);screenshots[name]=sha(await readFile(source));
}
const report={date:'2026-12-11',baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),testedWorkingTree:true,
 framework:execFileSync('git',['-C','../../frameworks/loom-realm','rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 adoption:{approved:'fixed GMS062 Obj and OpenMS Back reference adoption',cms079PixelEquivalenceVerified:false,npcInteraction:false},
 references:{openms:reference.reference,gms062:{commit:gmsCommit,files:gmsFiles}},sources,installation,
 content:{legacyFlow1:flow.legacyFlow1,unchangedStaticMaps:flow.unchangedStaticMaps,restoredFlow2:flow.maps.reduce((n,m)=>n+m.objects.length,0),addedPngs:flow.addedPngs.length,addedPngBytes:flow.addedPngBytes},
 supplementalLegacySuites:{status:'stopped; not counted as passing full suites',portalSubtestsPassed:6,stagingPreflightPassed:true,
  scope:'The old CLI repeated full regeneration and stub staging suites were stopped; acceptance uses the current test-hub production staging/verify and real PWA tests.'},
 backReferenceCases:reference.cases.length,objPixelCases:pixels.cases,background:{cameras:background.cases.map(c=>c.camera),anchors:background.cases.reduce((n,c)=>n+c.reference.length,0),
  positiveControlChanges:background.cases.reduce((n,c)=>n+c.pixels.oldOrderChanges,0),matches:background.cases.reduce((n,c)=>n+c.pixels.currentMatchesHidden,0)},checks,screenshots,
 preliminaryFixtureCorrection:'The second PWA run missed a one-shot test Portal within 10 seconds. Final fixture uses an authored flat support farthest from initial Mob spawns and the existing 30s preparation envelope, preserving all AI/business clocks; final A-B-A passed.'};
await writeFile(dir+'/verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({bundleId:installation.bundleId,objPixelCases:report.objPixelCases,background:report.background}));
