import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {defineMap,defineAction,Population,PlayerSkillRegistry,MobSkillRegistry,createHost} from '../../src/simulation/index.mjs';
import {mapDefinitions} from '../../projects/world-travel/systems/adventure-map/hosts/logical-definitions.mjs';
import {mobAppearance} from '../../projects/world-travel/systems/adventure-map/presentation/appearance-definitions.mjs';
const slot={id:'one',template:'mob',placement:{x:0,y:0}};
const definition=defineMap({version:1,id:'map',revision:'original',slots:[slot],dynamicSlots:true});

test('separate skill schemas reject unsupported capabilities/dependencies/conflicts and preserve bound revisions',()=>{
  const players=new PlayerSkillRegistry({capabilities:['strike'],dependency:id=>id==='body'});
  const input={version:1,id:'skill',revision:'one',action:'attack',nodes:[{atMs:20,operation:'strike'}],requires:['strike'],dependencies:['body']};
  const bound=players.register(input);input.nodes[0].atMs=80;
  assert.equal(bound.nodes[0].atMs,20);assert.throws(()=>players.register({...input}),/REGISTRATION_CONFLICT/);
  players.register({...input,revision:'two'});assert.equal(players.get('skill'),players.get('skill','two'));
  assert.equal(bound.nodes[0].atMs,20);assert.equal(players.get('skill','one'),bound);
  assert.throws(()=>players.register({...input,id:'bad',requires:['unknown']}),/UNSUPPORTED_CAPABILITY/);
  assert.throws(()=>players.register({...input,id:'bad',dependencies:['missing']}),/MISSING_DEPENDENCY/);
  assert.throws(()=>players.register({...input,id:'bad',family:'strike'}),/PLAYER_SCHEMA/);
  const mobs=new MobSkillRegistry({capabilities:['control']});
  mobs.register({version:1,id:'control',revision:'one',family:'control',events:[{atMs:0,operation:'apply'}],requires:['control']});
  assert.throws(()=>mobs.register({...input}),/INVALID_ID/);
  assert.throws(()=>players.register({...input,version:2}),/UNSUPPORTED_VERSION/);
});

test('Slot preparation/failure, dying occupancy, retirement and regeneration never rebind old life tickets',()=>{
  const map=new Population(definition,'instance');
  assert.throws(()=>map.prepareSpawn('one',()=>{throw Error('source failed');}),/source failed/);
  assert.equal(map.inspect()[0].occupant,null);
  const first=map.prepareSpawn('one',()=>({})),competitor=map.prepareSpawn('one',()=>({}));
  assert.throws(()=>first.publish(()=>{throw Error('publication rejected');}),/publication rejected/);
  assert.equal(map.inspect()[0].occupant,null);first.commit();
  assert.throws(()=>competitor.commit(),/STALE_POPULATION/);
  map.prepareLife(first.result,'dying').commit();assert.throws(()=>map.prepareSpawn('one',()=>({})),/SLOT_OCCUPIED/);
  const old=map.prepareLife(first.result,'retired');old.commit();
  const next=map.prepareSpawn('one',()=>({}));next.commit();
  assert.notEqual(next.result.life,first.result.life);assert.equal(map.resolve(first.result),null);
  assert.throws(()=>old.commit(),/STALE_POPULATION/);assert.equal(map.resolve(next.result).life,'alive');
});

test('population snapshots contain only data, preserve life serials and reject incompatible or forged populations',()=>{
  const map=new Population(definition,'instance'),spawn=map.prepareSpawn('one',()=>({purpose:'fixture'}));spawn.commit();
  const snapshot=map.snapshot(),restored=Population.restore(definition,JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(restored.snapshot(),snapshot);
  assert.throws(()=>Population.restore({...definition,revision:'changed'},snapshot),/INCOMPATIBLE_SNAPSHOT/);
  assert.throws(()=>Population.restore(definition,{...snapshot,serial:0}),/INVALID_LIFE/);
  assert.throws(()=>new Population(definition,'other').prepareSpawn('one',()=>Promise.resolve({})),/EXPECTED_DATA/);
  assert.throws(()=>map.prepareSlot({id:'one'},true),/SLOT_OCCUPIED/);
  map.prepareLife(spawn.result,'retired').commit();map.prepareSlot({id:'one'},true).commit();
  map.prepareSlot({...slot,id:'two'}).commit();assert.equal(map.inspect()[0].definition.id,'two');
  assert.throws(()=>new Population({...definition,dynamicSlots:false},'fixed').prepareSlot(slot),/FIXED_POPULATION/);
  const pending=map.prepareSpawn('two',()=>({}));map.close();assert.throws(()=>pending.commit(),/MAP_CLOSED/);
});

test('all 122 frozen original maps normalize without render resources or changed action timing',async()=>{
  const frozen=JSON.parse(gunzipSync(await readFile(new URL('../fixtures/original-runtime-records.json.gz',import.meta.url))));let count=0;
  for(const entry of frozen.m87.entries.filter(e=>e.namespace==='struct.AdventureFieldPlan')){
    const plan=JSON.parse(Buffer.from(entry.body,'base64')).mobPlan,defs=mapDefinitions(plan);count++;
    assert.equal(defs.map.slots.length,plan.placements.length);assert.equal(defs.map.revision,plan.compatibilityStamp);
    for(const template of defs.templates)for(const binding of template.bindings){
      assert.ok(defs.skills.some(s=>s.id===binding.skill&&s.revision===binding.revision));
      assert.ok(defs.actions.some(a=>a.id===binding.action));
    }
    for(const template of plan.templates)for(const [name,action] of Object.entries(template.actions)){
      const normalized=defs.actions.find(a=>a.id===`${template.templateId}/${name}`);
      assert.deepEqual(normalized.frames.map(f=>f.durationMs),action.frames.map(f=>f.durationMs));
      assert.ok(mobAppearance(template).definition.actions.some(a=>a.id===normalized.id));
      const displayed=mobAppearance(template).actions[name];
      assert.deepEqual(displayed.frames.map(f=>[f.durationMs,f.resource,f.width,f.height,f.origin]),
        action.frames.map(f=>[f.durationMs,f.resource,f.width,f.height,f.origin]));
    }
    assert.equal(JSON.stringify(defs).includes('resource.'),false);
  }
  assert.equal(count,122);
  assert.throws(()=>defineAction({version:1,id:'x',revision:'x',playback:'once',frames:[{durationMs:null}]}),/INVALID_TIME/);
});

test('interned NPC catalog is exactly the pinned original catalog, including resource permissions',async()=>{
  const source=execFileSync('git',['show','84d6b873cb6504afe65f15163bbeb595d68fb889:msc/components/ms-npc/src/permissions.mjs'],{encoding:'utf8',maxBuffer:8*1024*1024});
  const original=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const {NPC_RENDER_CATALOG:current}=await import('../../src/presentation/components/ms-npc/src/permissions.mjs');
  assert.deepEqual(current,original.NPC_RENDER_CATALOG);
  const {catalogSource}=await import('../../src/presentation/components/ms-npc/scripts/catalog-source.mjs');
  const catalogText=(await readFile(new URL('../../src/presentation/components/ms-npc/src/permissions.mjs',import.meta.url),'utf8')).replace(/\r\n/gu,'\n');
  assert.equal(catalogText,catalogSource(current,{compact:true}));
  assert.ok(Object.isFrozen(Object.values(current.plans)[0].resources));
});

test('public host forwards explicit product ports and closes once',()=>{
  const events=[],state={tick:0};const host=createHost({definition,adapter:{version:1,create:()=>({query:()=>state,input:x=>x,
    cancel:()=>events.push('cancel'),close:()=>events.push('close')})}});
  assert.deepEqual(host.query(),{tick:0});assert.notEqual(host.query(),state);assert.ok(Object.isFrozen(host.query()));
  assert.throws(()=>host.prepareTransfer({}),/UNSUPPORTED_CAPABILITY/);
  host.cancel();host.close();host.close();assert.deepEqual(events,['cancel','close']);assert.throws(()=>host.query(),/HOST_CLOSED/);
});


test('business candidates isolate rejected resolver writes and do not replay a publication',async()=>{
  const {createMapRuntimeRegistry,prepareBusiness,businessResult,Actor}=await import('../../src/simulation/index.mjs');
  const registry=createMapRuntimeRegistry({validate:()=>{},captureBase:s=>s.value,matchesBase:(s,v)=>s.value===v,
    fork:s=>({...s}),freeze:Object.freeze,assert:(ok,message)=>assert.ok(ok,message),slots:()=>[],
    prepareInstall:(live,draft)=>()=>{live.value=draft.value;}});
  for(const resolve of [(draft,input)=>{draft.value+=3;return {status:'applied',facts:[{id:input.id}]};},
    (draft,input)=>{draft.value=9;return {status:'applied',facts:[{id:input.id}],reactions:[{kind:'tag'}]};}]){
    const state={value:0},map=registry(state),candidate=prepareBusiness(map,{id:'execution:1:node:0'},resolve);
    assert.equal(state.value,0);assert.throws(()=>candidate.publish(()=>{throw Error('rejected publish');}),/rejected publish/);
    assert.equal(state.value,0);candidate.commit();assert.ok(state.value>0);assert.throws(()=>candidate.commit(),/stale/);
    const before=state.value,rejected=prepareBusiness(map,{id:'execution:1:node:1'},draft=>{draft.value=400;return {status:'rejected',reason:'policy'};});
    rejected.commit();assert.equal(state.value,before);
  }
  assert.throws(()=>businessResult({status:'applied',facts:[{id:'x'},{id:'x'}]}),/DUPLICATE_FACT/);
  const actor=new Actor();actor.install({body:'a'});const first=actor.prepare({body:'b'}),late=actor.prepare({body:'c'});
  first.install();assert.deepEqual(actor.query(),{body:'b'});assert.throws(()=>late.install(),/STALE_BODY/);
  const live={body:'current'};actor.install(live);const pending=actor.prepare({body:'late'});live.body='admitted';
  assert.throws(()=>pending.install(),/STALE_BODY/);
  actor.close();assert.throws(()=>actor.query(),/ACTOR_CLOSED/);
});


test('post-publication adapter installation failure reports its actual phase and cannot replay publication',async()=>{
  const {createMapRuntimeRegistry}=await import('../../src/simulation/index.mjs');let publications=0;
  const get=createMapRuntimeRegistry({validate:()=>{},captureBase:()=>0,matchesBase:()=>true,fork:s=>({...s}),freeze:Object.freeze,
    assert:(ok,message)=>assert.ok(ok,message),slots:()=>[],prepareInstall:()=>()=>{throw Error('install');}});
  const ticket=get({}).prepare(()=>null);
  assert.throws(()=>ticket.publish(()=>publications++),/install/);assert.equal(ticket.status,'installation-failed');
  assert.throws(()=>ticket.publish(()=>publications++),/stale/);assert.equal(publications,1);
});
