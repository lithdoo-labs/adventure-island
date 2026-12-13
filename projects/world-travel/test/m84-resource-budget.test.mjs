import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validatePwaBundlePayload} from '../../../frameworks/loom-realm/apps/pwa/scripts/build-bundle.mjs';
import {auditPublishedSceneResources} from '../scripts/pwa/scene-resource-budget.mjs';
import {accountSceneCanvases} from '../scripts/pwa/scene-canvas-accounting.mjs';
import {auditAttackFeedbackSlots} from '../scripts/pwa/attack-feedback-budget.mjs';
import {buildAdventureIslandInstallationBundle} from '../scripts/pwa/build-installation-bundle.mjs';
import {assertPublishedPlayerAttackContent} from '../scripts/pwa/validate-player-attack-content.mjs';
import {RenderResourceService} from '../../../src/presentation/components/ms-field/src/render-resource-service.mjs';

const directory=new URL('../dist/m84-cr01-dr06/',import.meta.url);
const bytes=await readFile(new URL('installation-bundle.json',directory));
const payload=validatePwaBundlePayload(JSON.parse(bytes));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifact={path:'dist/m84-cr01-dr06/installation-bundle.json',sha256:sha(bytes),bytes:bytes.length};
const audit=await auditPublishedSceneResources(payload.content);
const write=async(name,value)=>writeFile(new URL(name,directory),JSON.stringify(value,null,2)+'\n');

test('DR-06 final payload and source reassembly are byte-identical, including formal executable and classic resources',async()=>{
  for(const e of payload.executables)assert.equal(e.contentVersion,`sha256:${sha(e.source)}`);
  const entries=payload.content.filter(e=>e.namespace!=='resource.Presentation')
    .map(e=>({kind:e.kind,namespace:e.namespace,key:e.key,mime:e.mime,bytes:Buffer.from(e.body,'base64')}));
  const outputFile=fileURLToPath(new URL('reassembled.json',directory));
  await buildAdventureIslandInstallationBundle({outputFile,adventureContent:async()=>({entries})});
  assert.deepEqual(await readFile(outputFile),bytes);
  await write('final-byte-validation.json',{artifact,formatVersion:payload.formatVersion,content:payload.content.length,
    executables:payload.executables.map(({logicalModule,contentVersion,source})=>({logicalModule,contentVersion,bytes:Buffer.byteLength(source)})),
    presentation:payload.content.filter(e=>e.namespace==='resource.Presentation').map(e=>({key:e.key,sha256:sha(Buffer.from(e.body,'base64'))})),
    currentSourceReassemblyIdentical:true,frameworkPayloadValidated:true,attackPlanStamp:audit.attackPlan.compatibilityStamp});
});

test('DR-06 CR-01 publishes policy v2 and snapshot v3 compatibility while preserving all image identities',async()=>{
  const policy=audit.attackPlan.policy;
  assert.equal(policy.id,'m84-player-attack-v2');
  assert.equal(policy.outcome.lethalSkillHitCount,3);assert.equal(policy.outcome.countAt,'cast-settlement');
  assert.equal(policy.outcome.snapshotVersion,3);
  for(const plan of audit.plans)assert.deepEqual(plan.mobPlan.attackPolicy,policy);
  const oldAudit=JSON.parse(await readFile(new URL('../design/references/M8.4-SCENE-RESOURCE-BUDGET.json',import.meta.url)));
  assert.deepEqual(audit.identities,oldAudit.identities);
  const previous=JSON.parse(await readFile(new URL('../design/references/M8.4-DR06-VALIDATION.json',import.meta.url)));
  assert.notEqual(artifact.sha256,previous.publication.artifact.sha256);
  assert.notEqual(audit.attackPlan.compatibilityStamp,previous.publication.attackPlanStamp);
  const executable=payload.executables.find(e=>e.logicalModule.includes('adventure-map'));
  assert.notEqual(executable.contentVersion,previous.publication.executables.find(e=>e.logicalModule===executable.logicalModule).contentVersion);
  await write('cr01-compatibility.json',{policyId:policy.id,snapshotVersion:policy.outcome.snapshotVersion,
    countAt:policy.outcome.countAt,lethalSkillHitCount:policy.outcome.lethalSkillHitCount,
    mapPlansChecked:audit.plans.length,imageIdentitiesUnchanged:audit.identities.length,
    previousArtifact:previous.publication.artifact,artifact,
    previousAttackPlanStamp:previous.publication.attackPlanStamp,attackPlanStamp:audit.attackPlan.compatibilityStamp,
    currentExecutable:executable.contentVersion});
});

test('DR-06 122 final-byte closures and all 7503 scene pairs include the 186-image M8.4 manifest',async()=>{
  assert.equal(audit.maps.length,122);assert.equal(audit.pairCount,7503);
  assert.equal(audit.preload.images,186);assert.equal(audit.preload.decodedBytes,7055636);
  assert.equal(audit.mobTemplates.length,68);
  assert.ok(audit.mobTemplates.every(t=>t.dataBytes<=256*1024));
  assert.ok(audit.maximumPair.decodedBytes<256*1024*1024);
  assert.ok(audit.maximumRawPair.rawBytes<64*1024*1024);
  assert.ok(audit.publishedImageUnion.decodedBytes>256*1024*1024,'whole library is not simultaneously resident');
  assert.equal(new Set(audit.identities.map(i=>i.identity)).size,audit.identities.length);
  for(const family of ['basic/NoRed0/','basic/NoRed1/','skill/5121004/hit/','skill/5121005/mob/'])
    assert.ok(audit.identities.some(i=>i.key.startsWith(family)));
  const {skillPlan,attackPlan,plans,...report}=audit;await write('scene-resource-audit.json',{artifact,...report});
});

test('DR-06 two owners of one map retain one physical image union',async()=>{
  const r=await auditPublishedSceneResources(payload.content,{plans:[audit.plans[0],audit.plans[0]]});
  assert.equal(r.maximumPair.decodedBytes,r.maps[0].decodedBytes);assert.equal(r.maximumPair.images,r.maps[0].images);
});

test('DR-06 absent NoRed, changed target PNG and forged attack plan are rejected from final bytes',async()=>{
  const red=payload.content.find(e=>e.namespace==='resource.Effect'&&e.key==='basic/NoRed0/Miss');
  await assert.rejects(auditPublishedSceneResources(payload.content.filter(e=>e!==red)),/missing published attack content/);
  const image=payload.content.find(e=>e.namespace==='resource.Skill'&&e.key==='skill/5121004/hit/0/0');
  const corrupt=Buffer.from(image.body,'base64');corrupt[corrupt.length-1]^=1;
  assert.throws(()=>assertPublishedPlayerAttackContent(payload.content.map(e=>e===image?{...e,body:corrupt.toString('base64')}:e)),/compatibility mismatch/);
  const plan=payload.content.find(e=>e.namespace==='struct.AdventurePlayerAttackPlan'),wrong=JSON.parse(Buffer.from(plan.body,'base64'));
  wrong.skills['5121005'].maxTargets=7;
  assert.throws(()=>assertPublishedPlayerAttackContent(payload.content.map(e=>e===plan?{...e,body:Buffer.from(JSON.stringify(wrong)).toString('base64')}:e)),/target count mismatch/);
});

test('DR-06 single-scene and pair-only overflow reject; corrupt PNG identities and oversized crop declarations reject',async()=>{
  await assert.rejects(auditPublishedSceneResources(payload.content,{decodedLimit:1}),/RESOURCE_LIMIT map/);
  await assert.rejects(auditPublishedSceneResources(payload.content,{decodedLimit:audit.maximumMap.decodedBytes}),/RESOURCE_LIMIT scene pair/);
  const image=audit.identities.find(i=>i.namespace==='resource.Map');
  const entry=payload.content.find(e=>e.namespace===image.namespace&&e.key===image.key),wrong=Buffer.from(entry.body,'base64');wrong[wrong.length-1]^=1;
  await assert.rejects(auditPublishedSceneResources(payload.content.map(e=>e===entry?{...e,body:wrong.toString('base64')}:e)),/invalid published image/);
  await assert.rejects(auditPublishedSceneResources(payload.content,{plans:[{mapId:'fixture',data:{resource:image,width:image.width+1,height:image.height}}]}),/smaller than declared extent/);
});

test('DR-06 runtime rejects actual PNG reservation before decoding and releases its failed lease',async()=>{
  const image=audit.identities.find(i=>i.key==='skill/5121004/hit/0/0'),entry=payload.content.find(e=>e.namespace===image.namespace&&e.key===image.key);
  const service=new RenderResourceService({resource:async()=>({bytes:Buffer.from(entry.body,'base64'),mime:entry.mime,contentVersion:image.contentVersion})},
    {maxDecodedBytes:image.decodedBytes-1,idleTtlMs:0});let decodes=0;
  const lease=service.acquire(image,{width:1,height:1,decodeBitmap:async()=>{decodes++;throw Error('must not decode');}});
  await assert.rejects(lease.ready,/RESOURCE_LIMIT/);lease.release();assert.equal(decodes,0);
  assert.equal(service.diagnostics().bytes,0);assert.equal(service.diagnostics().refs,0);
});

test('DR-06 actual body/reuse timings bound outgoing numbers, Hit and marker pools at 6/7/6',async()=>{
  const report=auditAttackFeedbackSlots(audit.skillPlan,audit.attackPlan);
  assert.deepEqual(report.peaks,{numbers:6,hits:7,markers:6});assert.deepEqual(report.capacity,{numbers:8,hits:8,markers:8});
  assert.equal(report.pairs.find(p=>p.from==='5121004'&&p.to==='5121005').nextHitMs,3400);
  await write('feedback-slots.json',report);
});

test('DR-06 Canvas inventories include die frames, both eight-number pools, sixteen target visible/stage pairs and preparation envelopes',async()=>{
  assert.throws(()=>accountSceneCanvases(audit.plans,audit.skillPlan),/requires the published attack plan/);
  const scenarios=[];
  for(const paintRatio of [1,2,4]) {
    const r=accountSceneCanvases(audit.plans,audit.skillPlan,{paintRatio,attackPlan:audit.attackPlan});
    assert.equal(r.maps.length,122);if(paintRatio===1)assert.deepEqual(r.rejectedMaps,[]);else assert.ok(r.rejectedMaps.length>0);
    for(const map of r.maps) {
      const plan=audit.plans.find(p=>p.mapId===map.mapId),templates=new Map(plan.mobPlan.templates.map(t=>[t.templateId,t]));
      const expected=plan.mobPlan.placements.reduce((n,p)=>n+Math.max(...Object.values(templates.get(p.templateId).actions).flatMap(a=>a.frames.map(f=>f.width*f.height)))*4,0);
      assert.equal(map.groups.mobBody?.rgbaBytes??0,expected);
      assert.equal(map.groups.mobHandoff?.canvases??0,plan.mobPlan.placements.length);
      for(const group of ['damageNumbers','outgoingDamageNumbers'])assert.equal(map.groups[group].rgbaBytes,8*128*64*4);
      for(const [kind,group] of [['hit','outgoingHit'],['mob','outgoingMob']]) {
        const max=Math.max(...Object.values(audit.attackPlan.skills).flatMap(s=>s.effects[kind].clip.frames.map(f=>f.width*f.height)));
        assert.equal(map.groups[group].canvases,16);assert.equal(map.groups[group].rgbaBytes,16*max*4);
      }
      assert.ok(map.preparationRgbaBytes>=map.retainedRgbaBytes);
      assert.equal(map.groups.outgoingDamageNumbers.preparationRgbaBytes,8*300*150*4);
    }
    scenarios.push(r);
  }
  await write('canvas-accounting.json',{artifact,scenarios});
});

test('DR-06 failed final-byte build preserves the existing output instead of publishing an incomplete package',async()=>{
  const outputFile=fileURLToPath(new URL('rejected-build.json',directory));await mkdir(directory,{recursive:true});await writeFile(outputFile,'unchanged');
  const entries=payload.content.filter(e=>e.namespace!=='resource.Presentation'&&e.key!=='basic/NoRed0/Miss')
    .map(e=>({kind:e.kind,namespace:e.namespace,key:e.key,mime:e.mime,bytes:Buffer.from(e.body,'base64')}));
  await assert.rejects(buildAdventureIslandInstallationBundle({outputFile,adventureContent:async()=>({entries})}),/missing published attack content/);
  assert.equal(await readFile(outputFile,'utf8'),'unchanged');
});
