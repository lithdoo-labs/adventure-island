import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { buildM85PreparedContent, serializeM85PreparedContent, assertPublishedM85PreparedContent } from '../../../scripts/pwa/build-m85-prepared-content.mjs';
import { compileMobOrdinaryEntries, assertPublishedMobOrdinaryAttackContent } from '../../../scripts/pwa/read-mob-ordinary-attack-content.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../../../scripts/pwa/read-adventure-map-simulation-plan.mjs';
import { assertPublishedPlayerAttackContent } from '../../../scripts/pwa/validate-player-attack-content.mjs';
import { validateMobOrdinaryAttackPlan, loadMobOrdinaryAttackPlan } from '../combat/mob/mob-ordinary-attack-plan.mjs';
import { assertMobOrdinaryAttackPlanHash } from '../content-build/mob-ordinary-attack-plan-build.mjs';
import { validateMapSimulationPlan, assertSnapshotPlanCompatibility } from '../map/map-simulation-plan.mjs';
import { assertMapSimulationPlanHash } from '../content-build/map-simulation-plan-build.mjs';
import { PLAYER_ATTACK_POLICY, M85_PLAYER_ATTACK_POLICY } from '../combat/player/player-attack-policy.mjs';
import { validatePlayerAttackContentPlan, loadPlayerAttackContentPlan } from '../combat/player/player-attack-content-plan.mjs';
import { createMapRuntime, restoreSnapshot, mobActionFrame, mobOpacity } from '../map/map-runtime-state.mjs';
import { validateMobAppearance, validateMobData, collectMobRenderResources } from '../../../../../src/presentation/components/ms-mob/src/validate.mjs';

const built = await buildM85PreparedContent();
const prepared = serializeM85PreparedContent(built);
const plan = built.ordinaryPlan, attacks = plan.templates.flatMap(t => t.ordinaryAttacks);
const registry = JSON.parse(await readFile(new URL('../../../design/references/M8.5-ADOPTION-REGISTRY.json', import.meta.url)));
const replace = (entry, bytes) => built.entries.map(e => e === entry ? { ...e, bytes, contentVersion: undefined } : e);
const jsonBytes = value => Buffer.from(JSON.stringify(value), 'utf8');

test('all 35 definitions use the adopted families, release/body/recovery and projectile values', () => {
  assert.equal(plan.templates.length, 68); assert.equal(attacks.length, 35);
  assert.equal(plan.templates.filter(t => !t.ordinaryAttacks.length).length, 34);
  assert.deepEqual([0, 1, 2].map(type => attacks.filter(a => a.sourceType === type).length), [12, 17, 6]);
  for (const template of plan.templates) for (const attack of template.ordinaryAttacks) {
    const adopted = registry.actions.find(a => a.templateId === template.templateId && a.action === attack.action);
    assert.deepEqual(attack.geometry, adopted.geometry);
    assert.deepEqual(attack.body.frames.map(f => f.durationMs), adopted.bodyFrameDurationsMs);
    assert.equal(attack.attackAfterMs, adopted.attackAfterSourceMs); assert.equal(attack.releaseAgeMs, adopted.releaseAgeMs);
    assert.equal(attack.bodyDurationMs, adopted.bodyDurationMs); assert.equal(attack.bodyExitAgeMs, adopted.bodyExitAgeMs);
    assert.equal(attack.recoveryMs, 1000);
    assert.equal(attack.effectStartAgeMs, attack.clips.effect ? adopted.effectStartAgeMs : null);
    if (attack.projectile) {
      assert.equal(attack.projectile.speed, adopted.projectileSpeedPxPerSec);
      assert.equal(attack.projectile.maxDistance, adopted.projectileMaxDistancePx);
      assert.equal(attack.projectile.maxAge, adopted.projectileMaxAgeMs);
    }
    assert.equal(Object.hasOwn(attack, 'desease'), false); assert.equal(Object.hasOwn(attack, 'conMP'), false);
  }
  assert.equal(plan.policy.mobSkillEnabled, false); assert.equal(plan.policy.diseaseEnabled, false);
  assert.equal(plan.policy.jumpAttackMotionEnabled, false); assert.equal(plan.policy.mpConsumptionEnabled, false);
  assert.ok(Object.isFrozen(plan.templates[0].ordinaryAttacks)); assertMobOrdinaryAttackPlanHash(plan);
});

test('exactly 40 path-specific 100ms adoptions retain source null, including all body and auxiliary cases', () => {
  const missing = plan.templates.flatMap(t => t.ordinaryAttacks.flatMap(a => [['body', a.body], ...Object.entries(a.clips)]
    .flatMap(([kind, c]) => c.frames.filter(f => f.sourceDelay === null).map(f => ({ templateId: t.templateId, action: a.action, kind, sourcePath: f.source, sourceDelay: f.sourceDelay, adoptedDelayMs: f.durationMs })))));
  const expected = registry.delayOverrides.map(({ basis, ...row }) => row);
  const key = row => `${row.templateId}/${row.action}/${row.kind}/${row.sourcePath}`;
  assert.deepEqual(missing.sort((a,b) => key(a).localeCompare(key(b))), expected.sort((a,b) => key(a).localeCompare(key(b))));
  const blue = plan.templates.find(t => t.templateId === '4230200').ordinaryAttacks[0];
  assert.equal(blue.bodyDurationMs, 1280); assert.deepEqual(blue.body.frames.slice(0,4).map(f=>f.durationMs), [120,120,120,120]);
  for (const attack of attacks) for (const clip of [attack.body, ...Object.values(attack.clips)]) for (const frame of clip.frames) {
    assert.equal(frame.delayBasis, frame.sourceDelay === null ? 'PRODUCT-DECISION' : 'source');
    assert.equal(frame.durationMs, frame.sourceDelay ?? 100);
  }
});

test('all 122 map v4 closures include ordinary bodies, current geometry, alpha and complete auxiliary declarations', () => {
  assert.equal(built.maps.length, 122);
  const resources = new Map(built.entries.filter(e => e.kind === 'resource').map(e => [`${e.namespace}/${e.key}`, e]));
  const bodyKeys = new Set(), auxKeys = new Set(); let bodyRefs = 0, auxRefs = 0;
  for (const template of plan.templates) for (const attack of template.ordinaryAttacks) {
    bodyRefs += attack.body.frames.length;
    attack.body.frames.forEach(f => bodyKeys.add(f.resource.key));
    for (const clip of Object.values(attack.clips)) { auxRefs += clip.frames.length; clip.frames.forEach(f => auxKeys.add(f.resource.key)); }
  }
  assert.deepEqual([bodyRefs, bodyKeys.size, auxRefs, auxKeys.size], [461,447,160,144]);
  const admittedTemplates = new Set();
  for (const map of built.maps) {
    assert.equal(map.formatVersion,4); assert.equal(map.policy.snapshotFormat,4); assert.equal(map.attackPolicy.outcome.snapshotVersion,4);
    assert.equal(map.ordinaryContentStamp,plan.compatibilityStamp); assertMapSimulationPlanHash(map);
    for (const template of map.templates) {
      admittedTemplates.add(template.templateId);
      validateMobAppearance({ mirroring:template.mirroring, actions:template.actions }, { ordinary:true });
      const data = { presentation:{sceneEpoch:1,bodyKey:`body:${template.templateId}`}, mirroring:template.mirroring,
        actions:template.actions, auxiliaryResources:template.auxiliaryResources };
      validateMobData(data); // DR-05: the complete real component ABI, including union/data budgets.
      const preparation = collectMobRenderResources(data);
      assert.equal(preparation.length,new Set([...Object.values(template.actions).flatMap(a=>a.frames.map(f=>f.resource.key)),
        ...template.auxiliaryResources.map(r=>r.key)]).size);
      const expected = plan.templates.find(t => t.templateId === template.templateId);
      assert.deepEqual(template.ordinaryAttacks, expected.ordinaryAttacks);
      for (const attack of template.ordinaryAttacks) {
        assert.equal(template.actions[attack.action].playback.mode,'once');
        assert.equal(template.contact.actions[attack.action].length, attack.body.frames.length);
        assert.deepEqual(template.attack.alpha[attack.action],attack.body.frames.map(f=>f.alpha));
        assert.equal(template.contact.actions[attack.action].some(f=>!f.mainRect),false);
      }
      const refs = [...Object.values(template.actions).flatMap(a=>a.frames.map(f=>({ ...f.resource,width:f.width,height:f.height }))), ...template.auxiliaryResources];
      for (const ref of refs) {
        const image = resources.get(`${ref.namespace}/${ref.key}`); assert.ok(image);
        assert.equal(image.contentVersion,ref.contentVersion); assert.equal(image.bytes.readUInt32BE(16),ref.width); assert.equal(image.bytes.readUInt32BE(20),ref.height);
      }
    }
  }
  assert.equal(admittedTemplates.size,68);
});

test('only admitted source bodies are published; no skill1/skill2, regen, jump or chase PNGs/frames', () => {
  const forbidden = /\/(?:skill[1-9][0-9]*|regen|jump|chase)\//u;
  for (const entry of built.entries) {
    assert.equal(/MobSkill/iu.test(`${entry.namespace}/${entry.key}`),false);
    if (entry.namespace === 'resource.Mob') assert.equal(forbidden.test(entry.key),false);
    if (entry.namespace === 'group.mob.ActionFrame') {
      const frames = entry.bytes.toString('utf8').trim().split('\n').map(JSON.parse);
      assert.ok(frames.every(f=>/^(stand|move|fly|hit1|die1|attack[12])$/u.test(f.action)));
    }
  }
  const injected={kind:'resource',namespace:'resource.Mob',key:'mob/3230200/skill1/0',mime:'image/png',bytes:Buffer.alloc(33)};
  assert.throws(()=>compileMobOrdinaryEntries([...built.entries,injected]),/unreviewed/);
  assert.throws(()=>compileMobOrdinaryEntries([...built.entries,{...injected,namespace:'resource.Skill',key:'MobSkill/1/0'}]),/MobSkill/);
});

test('plan/player v2 compatibility is explicit while inherited CR-01 gameplay remains identical', () => {
  const player = assertPublishedPlayerAttackContent(built.entries,{formatVersion:2});
  assert.equal(player.formatVersion,2);assert.equal(player.policy.id,'m85-player-attack-v3');
  assert.equal(player.policy.marker,'reaction-active');assert.equal(player.policy.outcome.snapshotVersion,4);
  assert.deepEqual(player.policy.skills,PLAYER_ATTACK_POLICY.skills);
  assert.deepEqual(player.policy.recoil,PLAYER_ATTACK_POLICY.recoil);
  assert.deepEqual({...player.policy.outcome,snapshotVersion:3},PLAYER_ATTACK_POLICY.outcome);
  assert.deepEqual(player.policy,M85_PLAYER_ATTACK_POLICY);
  assert.throws(()=>validatePlayerAttackContentPlan({...player,formatVersion:1}));
  assert.throws(()=>validatePlayerAttackContentPlan({...player,policy:PLAYER_ATTACK_POLICY}));
  const map=built.maps.find(p=>p.placements.length);
  for(const version of [1,2,3]) {
    const snapshot={formatVersion:version,mapId:map.mapId,compatibilityStamp:map.compatibilityStamp};
    assert.throws(()=>assertSnapshotPlanCompatibility(map,snapshot),/incompatible/);
    assert.equal(restoreSnapshot(map,{...snapshot,instanceGeneration:1,simulationTimeMs:0,attackRngState:{},mobs:[]}).kind,'invalid-snapshot');
  }
  assertSnapshotPlanCompatibility(map,{formatVersion:4,mapId:map.mapId,compatibilityStamp:map.compatibilityStamp});
  assert.throws(()=>assertSnapshotPlanCompatibility(map,{formatVersion:4,mapId:map.mapId,compatibilityStamp:`sha256:${'0'.repeat(64)}`}));
  let allocations=0;assert.throws(()=>createMapRuntime(map,{allocate(){allocations++;return 1;}}),/not enabled/);assert.equal(allocations,0);
});

test('ordinary playback uses adopted once durations/alpha, and the component requires explicit auxiliaries without enabling the main loop', () => {
  const map = built.maps.find(p=>p.templates.some(t=>t.templateId==='4230200'));
  const template=map.templates.find(t=>t.templateId==='4230200');
  const mob={templateId:'4230200',combat:{life:'alive'},action:'attack1',actionElapsedMs:480};
  assert.deepEqual(mobActionFrame(map,mob),{frameIndex:4,elapsedMs:480});
  assert.equal(mobOpacity(map,mob),255);
  mob.actionElapsedMs=1279;assert.equal(mobActionFrame(map,mob).frameIndex,11);
  mob.actionElapsedMs=1280;assert.throws(()=>mobActionFrame(map,mob));
  const appearance={mirroring:template.mirroring,actions:template.actions};
  assert.throws(()=>validateMobAppearance(appearance));
  assert.throws(()=>validateMobData({presentation:{sceneEpoch:1,bodyKey:'body'},...appearance}));
  validateMobData({presentation:{sceneEpoch:1,bodyKey:'body'},...appearance,auxiliaryResources:template.auxiliaryResources});
  const legacy=structuredClone(PLAYER_ATTACK_POLICY);assert.equal(legacy.id,'m84-player-attack-v2');
});

test('loaders use the existing Content capability and explicit new keys, and reject mismatched versions', async () => {
  const calls=[];const player=assertPublishedPlayerAttackContent(built.entries,{formatVersion:2});
  const content={async record(...args){calls.push(args);return {value:args[1]==='struct.AdventureMobOrdinaryAttackPlan'?plan:player};}};
  await loadMobOrdinaryAttackPlan(content);await loadPlayerAttackContentPlan(content,undefined,2);
  assert.deepEqual(calls.map(a=>a.slice(0,3)),[['adventure','struct.AdventureMobOrdinaryAttackPlan','m85.mob-ordinary-attack'],['adventure','struct.AdventurePlayerAttackPlan','m85.player-attack']]);
  await assert.rejects(()=>loadPlayerAttackContentPlan(content),/key\/version/);
});

test('source changes, unknown missing delay, unsupported types, missing groups and changed PNG bytes fail closed', () => {
  const source=built.entries.find(e=>e.namespace==='group.mob.Attack' && e.key==='mob.4230200');
  const visual=built.entries.find(e=>e.namespace==='group.mob.AttackVisualFrame' && e.key==='mob.5130104');
  const body=built.entries.find(e=>e.namespace==='group.mob.ActionFrame' && e.key==='mob.4230200');
  const image=built.entries.find(e=>e.namespace==='resource.Mob' && /attack1\/hit/u.test(e.key));
  for(const absent of [source,visual,body,image]) assert.throws(()=>assertPublishedMobOrdinaryAttackContent(built.entries.filter(e=>e!==absent)),/missing/);
  for(const [entry,mutate] of [[source,r=>{r[0].properties.type=3;}],[source,r=>{(r[0].properties.range.sp??r[0].properties.range.lt)[0]++;}],
    [visual,r=>{r[0].source='Mob.wz/5130104.img/skill1/0';}],[body,r=>{delete r[0].properties.delay;}],
    [body,r=>{r.find(f=>f.action==='attack1'&&f.frame==='4').properties.delay=100;}]]) {
    const rows=entry.bytes.toString('utf8').trim().split('\n').map(JSON.parse);mutate(rows);
    assert.throws(()=>assertPublishedMobOrdinaryAttackContent(replace(entry,Buffer.from(rows.map(JSON.stringify).join('\n')+'\n'))),/unreviewed/);
  }
  const changed=Buffer.from(image.bytes);changed[changed.length-8]^=1;
  assert.throws(()=>assertPublishedMobOrdinaryAttackContent(replace(image,changed)),/unreviewed/);
  assert.throws(()=>assertPublishedMobOrdinaryAttackContent([...built.entries,image]),/duplicate/);
});

test('closed validators reject mismatched timing, geometry, resource declarations and unadopted state fields', () => {
  for(const mutate of [p=>{p.templates.find(t=>t.ordinaryAttacks.length).ordinaryAttacks[0].releaseAgeMs++;},
    p=>{p.templates.find(t=>t.ordinaryAttacks.length).ordinaryAttacks[0].geometry.unknown=1;},
    p=>{p.templates.find(t=>t.ordinaryAttacks.length).ordinaryAttacks[0].body.frames[0].origin=[NaN,0];},
    p=>{p.templates.find(t=>t.ordinaryAttacks.length).ordinaryAttacks[0].mobSkill=1;}]) {
    const changed=structuredClone(plan);mutate(changed);assert.throws(()=>validateMobOrdinaryAttackPlan(changed));
  }
  const map=built.maps.find(p=>p.templates.some(t=>t.auxiliaryResources.length));
  for(const mutate of [p=>{p.ordinaryPolicy.snapshotFormat=3;},p=>{p.attackPolicy.marker='hit-pose-only';},
    p=>{p.templates.find(t=>t.auxiliaryResources.length).auxiliaryResources.pop();},
    p=>{delete p.templates.find(t=>t.ordinaryAttacks.length).actions.attack1;},
    p=>{p.templates.find(t=>t.ordinaryAttacks.length).attack.alpha.attack1.pop();},
    p=>{p.templates.find(t=>t.ordinaryAttacks.length).contact.actions.attack1.pop();}]) {
    const changed=structuredClone(map);mutate(changed);assert.throws(()=>validateMapSimulationPlan(changed));
  }
});

test('final serialized candidate re-derives every map from its source/resource bytes without filesystem fallback', async () => {
  const result=await assertPublishedM85PreparedContent(JSON.parse(JSON.stringify(prepared)),{mapIds:built.maps.map(p=>p.mapId)});
  assert.equal(result.maps.length,122);assert.equal(result.ordinaryPlan.compatibilityStamp,plan.compatibilityStamp);
  const resource=built.entries.find(e=>e.namespace==='resource.Mob'&&/attack1\/ball/u.test(e.key));
  await assert.rejects(()=>assertPublishedM85PreparedContent({...prepared,entries:prepared.entries.filter(e=>e.key!==resource.key)}),/missing/);
  const mapEntry=prepared.entries.find(e=>e.namespace==='struct.AdventureMapSimulationPlan'&&e.key===`map.${built.maps[0].mapId}`);
  const changed=JSON.parse(Buffer.from(mapEntry.body,'base64'));changed.ordinaryContentStamp=`sha256:${'0'.repeat(64)}`;
  await assert.rejects(()=>assertPublishedM85PreparedContent({...prepared,entries:prepared.entries.map(e=>e===mapEntry?{...e,contentVersion:undefined,body:jsonBytes(changed).toString('base64')}:e)}),/differs/);
  const rebuilt=compileMobOrdinaryEntries([...built.entries].reverse());assert.deepEqual(rebuilt.plan,plan);
  if(process.env.M85_DR02_ARTIFACT) await writeFile(process.env.M85_DR02_ARTIFACT,JSON.stringify(prepared),{flag:'wx'});
});

test('default map content remains v3 and cannot consume ordinary content accidentally', async () => {
  const legacy=await buildCanonicalAdventureMapSimulationPlanContent({mapId:'230010000'});
  assert.equal(legacy.plan.formatVersion,3);assert.equal(legacy.plan.attackPolicy.id,'m84-player-attack-v2');
  assert.equal(Object.hasOwn(legacy.plan,'ordinaryContentStamp'),false);
  assert.equal(legacy.plan.templates.some(t=>Object.hasOwn(t,'ordinaryAttacks')),false);
  await assert.rejects(()=>buildCanonicalAdventureMapSimulationPlanContent({mapId:'230010000',ordinaryContent:{entries:built.entries}}),/explicit map v4/);
});
