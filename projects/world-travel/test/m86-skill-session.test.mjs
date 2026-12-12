import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareReferenceSkills } from '../scripts/m86/prepare-reference-skills.mjs';
import { createSkillSessionOwner, referenceScene } from '../scripts/m86/reference-skills.mjs';
import { restoreSkillDeparture } from '../scripts/m86/skill-departure.mjs';
import { projectionHash } from '../../../msc/components/ms-map-adapter/src/hash.mjs';

const path = process.env.M86_COMPLETE_CANDIDATE, real = { skip: !path && 'requires a verified complete DR-02 candidate' };
const maps = path && (await prepareReferenceSkills(path)).maps;
const planFor = id => [...maps.values()].find(m => m.placements.some(p => p.templateId === id));
function scenario(template, seed = 1, plan = planFor(template), all = maps) {
  const p = plan.placements.find(p => p.templateId === template), x = p.worldX, y = p.worldY;
  const owner = createSkillSessionOwner(all, plan, { seed, morph: true, token: 'test-session', rect: { left:x-1, right:x+1, top:y-6, bottom:y } });
  const tick = input => { const ticket = owner.prepare([input ?? {}]); owner.commit(ticket); return ticket.ticks[0]; };
  const wait = (n, input = {}) => { for (let i=0; i<n; i++) tick(input); };
  return { p, id:p.placementId, owner, plan, tick, wait,
    get state() { return owner.state; }, get room() { return owner.state.rooms[owner.state.mapId]; } };
}
const travel = (map, nowMs) => ({ acceptedTravel: { mapId:map.mapId, point:{ x:0, y:0, sourceIndex:0 } }, nowMs });
for (const [template,key,family,ms] of [
  ['3000002','120/1','seal',30000],['3000001','123/1','stun',5000],['5100005','126/1','slow',10000],
  ['8150101','126/2','slow',15000],['8220001','123/8','stun',2000],
]) test('real automatic binding '+key+' uses its own release, probability and entry controls', real, () => {
  let applied = false;
  for (let seed=1;seed<=24 && !applied;seed++) {
    const s=scenario(template,seed);
    assert.deepEqual(s.tick().events,[]);
    let start=s.tick({positiveHit:s.id});
    if (template === '8220001') {
      // The first authored skill is summon. Let the selector alternate through one ordinary action.
      assert.equal(start.events[0].key,'200/77');
      let found=false;
      for(let i=0;i<700 && !found;i++) {
        start=s.tick(i%100===0?{positiveHit:s.id}:{});
        found=start.events.some(e=>e.kind==='skill-start' && e.key===key);
      }
      assert.ok(found);
    } else assert.equal(start.events[0].key,key);
    assert.ok(!s.state.session.slots[family]);
    const n=s.room.randomCursor, tick=s.tick();
    assert.equal(s.room.randomCursor-n,family==='slow'?0:1);
    if (!s.state.session.slots[family]) continue;
    applied=true;
    assert.equal(tick.controls.activeMotionScale,1);
    assert.equal(s.state.session.slots[family].remainingMs,ms);
    assert.ok(referenceScene(s.state,maps).some(f=>f.family===family && f.bitmap));
    const next=s.tick({retire:[s.id]});
    assert.equal(next.controls.allowNewSkill,family==='slow');
    assert.equal(next.controls.activeMotionScale,family==='slow'?0.8:family==='stun'?0:1);
    assert.equal(next.controls.allowPortal,family!=='stun');
    assert.equal(s.state.session.slots[family].remainingMs,ms-20);
  }
  assert.ok(applied);
});
test('exact expiry, same-family ignore, no refresh, no HP and no consumption on missing body/loading',real,()=>{
  const s=scenario('5100005');
  assert.deepEqual(s.tick({positiveHit:s.id,rect:null}).events,[]);
  const x=s.p.worldX,y=s.p.worldY;
  s.tick({rect:{left:x-1,right:x+1,top:y-6,bottom:y}});
  s.tick({ready:false}); assert.equal(s.state.session.sequence,0);
  assert.deepEqual(s.tick().events,[]);
  assert.equal(s.room.randomCursor,0);
  let applied=false;
  for(let i=0;i<550 && !applied;i++){
    s.tick(i%100===0?{positiveHit:s.id}:{});
    applied=!!s.state.session.slots.slow;
  }
  assert.ok(applied);
  const application=s.state.session.sequence;
  // A second eligible release during the active slot must not refresh it.
  s.wait(499);assert.equal(s.state.session.slots.slow.remainingMs,20);
  assert.equal(s.state.session.sequence,application);
  const last=s.tick({targetValid:false}); assert.equal(last.controls.activeMotionScale,0.8);
  assert.equal(s.state.session.slots.slow,null);
  assert.equal(s.tick().controls.activeMotionScale,1);
});
test('independent preference and cursors yield skill, ordinary, next skill with no serial consumed on refusal',real,()=>{
  const s=scenario('8220001');
  s.tick({positiveHit:s.id,busyOwners:[s.id]});
  assert.equal(s.room.actors[s.id].castSerial,0);
  const starts=[];
  for(let i=0;i<1100 && starts.length<5;i++){
    const r=s.tick(i%100===0?{positiveHit:s.id}:{});
    starts.push(...r.events.filter(e=>e.owner===s.id && e.kind.endsWith('-start')));
  }
  assert.deepEqual(starts.map(e=>e.key),['200/77','attack1','123/8','attack1','131/7']);
  assert.deepEqual(starts.map(e=>e.serial),[1,2,3,4,5]);
});
test('cache round trip through serialized v5 restores RNG, cooldowns, cursor and summons, rejects corruption and other sessions',real,()=>{
  const s=scenario('8220001');
  s.tick({positiveHit:s.id});s.tick();
  const children=Object.keys(s.room.actors).filter(id=>id.startsWith('summon:'));assert.equal(children.length,2);
  const other=[...maps.values()].find(m=>m.mapId!==s.plan.mapId);
  s.tick(travel(other,100));const ss=JSON.parse(JSON.stringify(s.state.session.cache[0].snapshot));
  const restored=restoreSkillDeparture(s.plan,ss,'test-session');
  assert.equal(restored.actors[s.id].cast,null);assert.equal(restored.actors[s.id].skillCursor,1);
  assert.equal(restoreSkillDeparture(s.plan,ss,'another-session'),null);
  assert.equal(restoreSkillDeparture(s.plan,{...ss,formatVersion:4},'test-session'),null);
  const bad=structuredClone(ss);bad.room.random++;
  assert.throws(()=>restoreSkillDeparture(s.plan,bad,'test-session'),/checksum/);
  const {stateStamp,...payload}=bad;
  assert.throws(()=>restoreSkillDeparture(s.plan,{...payload,stateStamp:projectionHash(payload)},'test-session'),/clock/);
  s.tick(travel(s.plan,200));
  assert.deepEqual(s.room,restored);
  assert.ok(children.every(id=>s.room.actors[id]?.owner===s.id));
  assert.equal(s.state.session.cache.length,1);
});
test('three inactive maps, TTL exact boundary, new generation and no copied session controls',real,()=>{
  const s=scenario('5100005');s.tick({positiveHit:s.id});s.tick();
  const destinations=[...maps.values()].filter(m=>m.mapId!==s.plan.mapId).slice(0,4);
  s.tick(travel(destinations[0],100));
  assert.equal(s.state.session.slots.slow.remainingMs,9980);
  assert.ok(!JSON.stringify(s.state.session.cache[0]).includes('"slots"'));
  s.tick(travel(s.plan,300100));
  assert.equal(s.room.generation,3);assert.equal(s.room.actors[s.id].castSerial,0);
  assert.equal(s.state.session.slots.slow.remainingMs,9960);
  for(const [i,m] of destinations.entries())s.tick(travel(m,300120+20*i));
  assert.equal(s.state.session.cache.length,3);
  assert.ok(!s.state.session.cache.some(e=>e.snapshot.mapId===s.plan.mapId));
});
test('failed travel, retries, batch replay, competing tickets and close are atomic',real,()=>{
  const a=scenario('3000002'),b=scenario('3000002');
  const inputs=[{positiveHit:a.id},{},{},{},{},{},{},{}];
  const batch=a.owner.prepare(inputs),duplicate=a.owner.prepare(inputs);
  assert.deepEqual(batch.state,duplicate.state);
  for(const input of inputs)b.tick(input);
  assert.deepEqual(batch.state,b.state);
  const before=a.state;
  assert.throws(()=>a.owner.prepare([{positiveHit:a.id},{acceptedTravel:{mapId:'unknown',point:{x:0,y:0}}}]));
  assert.strictEqual(a.state,before);
  assert.throws(()=>b.owner.commit(batch));
  a.owner.commit(batch);assert.throws(()=>a.owner.commit(duplicate));
  assert.throws(()=>a.owner.prepare([{sessionToken:'wrong'}]),/stale/);
  const late=a.owner.prepare([{}]);a.owner.close();assert.equal(a.state,null);
  assert.throws(()=>a.owner.commit(late));assert.throws(()=>a.owner.prepare([{}]));
});
test('same-tick controls coexist, identical family skips its RNG, accepted player nodes settle and new starts obey the entry view',real,()=>{
  const home=planFor('3000002'), ids=['3000002','3000001','3000001','5100005'];
  const templates=[...new Set(ids)].map(id=>planFor(id).templates.find(t=>t.templateId===id));
  const source=home.placements.find(p=>p.templateId==='3000002');
  const placements=ids.map((id,i)=>({...source,templateId:id,placementId:'source-'+i,sourceOrder:i}));
  // Deliberately reverse array order while retaining authored sourceOrder for the same-tick tie.
  const combined={...home,templates,placements:[...placements].reverse(),compatibilityStamp:projectionHash(placements)};
  const all=new Map(maps);all.set(home.mapId,combined);
  let covered=false;
  for(let seed=0;seed<100 && !covered;seed++){
    const s=scenario('3000002',seed,combined,all);
    const targets=placements.map(p=>p.placementId);
    s.tick({beginPlayerCast:{serial:1,skillId:'5121005',targets},playerNodes:targets.map(target=>({serial:1,target,amount:101}))});
    const releases=s.tick({incomingProtected:true});
    const slots=s.state.session.slots;
    if(!slots.seal || !slots.slow || slots.stun?.source.owner!=='source-1')continue;
    covered=true;
    assert.deepEqual(releases.events.filter(e=>e.kind==='control-applied').map(e=>e.owner),['source-0','source-1','source-3']);
    assert.equal(s.room.randomCursor,2); assert.equal(s.state.session.sequence,3);
    const later=s.tick({playerNodes:[{serial:1,target:targets[0],amount:200}],settleSerial:1});
    assert.equal(later.controls.allowNewSkill,false);assert.equal(later.controls.allowPortal,false);
    assert.equal(later.events[0].amount,200); assert.equal(s.room.actors[targets[0]].hitCasts,1);
    assert.equal(s.tick({beginPlayerCast:{serial:2,skillId:'5121004',targets:[targets[0]]}}).events[0].kind,'player-cast-rejected');
    s.tick({morph:false});assert.equal(s.state.morph,false);
    s.tick({morph:true});assert.equal(s.state.morph,false);
    const dest=[...maps.values()].find(m=>m.mapId!==combined.mapId);
    s.tick(travel(dest,1000));assert.equal(s.state.mapId,dest.mapId);
    assert.equal(s.state.session.slots.slow.sequence,slots.slow.sequence);
    assert.deepEqual(referenceScene(s.state,all).map(e=>e.family).sort(),['seal','slow','stun']);
  }
  assert.ok(covered);
});

test('a lethal third cast cancels a same-tick release; a MISS never starts aggro',real,()=>{
  const s=scenario('5100005');
  const hit=(serial,amount)=>({beginPlayerCast:{serial,skillId:'5121004',targets:[s.id]},
    playerNodes:[{serial,target:s.id,amount}],settleSerial:serial});
  s.tick(hit(1,0));assert.equal(s.room.actors[s.id].aggro,false);
  s.tick({...hit(2,101),ready:false});s.tick(hit(3,1));
  assert.ok(s.room.actors[s.id].cast);
  const lethal=s.tick(hit(4,1));
  assert.equal(s.room.actors[s.id].alive,false);assert.equal(s.room.actors[s.id].hitCasts,3);
  assert.equal(s.state.session.sequence,0);assert.ok(!lethal.events.some(e=>e.kind==='control-applied'));
});

test('same-map travel cancels casting and preserves generation, cooldown and current session; expiry never replays release',real,()=>{
  const s=scenario('3000002');s.tick({positiveHit:s.id});
  const current=s.room.generation, prior=s.room.actors[s.id].ready['120/1'];
  s.tick(travel(s.plan,40));assert.equal(s.room.generation,current);assert.equal(s.room.actors[s.id].cast,null);
  assert.equal(s.room.actors[s.id].ready['120/1'],prior);assert.equal(s.state.session.cache.length,0);
  assert.equal(s.room.randomCursor,0);assert.equal(s.state.session.sequence,0);
  s.wait(3,{travelPending:true});assert.equal(s.room.randomCursor,0);
});
test('every adopted binding can be selected from the complete plan without a requested skill ID',real,()=>{
  const requirements=new Map();
  for(const map of maps.values())for(const t of map.templates)if(t.skillBindings.length)
    requirements.set(t.templateId,new Set(t.skillBindings.map(b=>b.skillId+'/'+b.level)));
  let total=0;
  for(const [template,required] of requirements){
    const s=scenario(template);const seen=new Set();
    for(let i=0;i<1600 && seen.size<required.size;i++){
      const r=s.tick(i%100===0?{positiveHit:s.id}:{});
      for(const e of r.events)if(e.kind==='skill-start' && e.owner===s.id)seen.add(e.key);
      if(s.state.mapId!==s.plan.mapId)break;
    }
    assert.deepEqual(seen,required,template);
    total+=seen.size;
  }
  assert.equal(total,15);
});
test('ordinary and skill readiness are independent, projectile/reaction occupancy blocks new starts and late readiness never repeats a release',real,()=>{
  const mixed=scenario('8220001');
  const ordinary=mixed.tick({positiveHit:mixed.id,skillsPrepared:false});
  assert.deepEqual(ordinary.events.map(e=>e.kind),['ordinary-start']);
  const s=scenario('3000002');
  s.tick({positiveHit:s.id,skillsPrepared:false,ordinaryPrepared:false});
  assert.equal(s.room.actors[s.id].castSerial,0);
  s.tick({busyOwners:[s.id]});assert.equal(s.room.actors[s.id].castSerial,0);
  const start=s.tick({ordinaryPrepared:false});assert.equal(start.events[0].key,'120/1');
  s.tick({skillsPrepared:false});assert.equal(s.room.randomCursor,0);
  s.tick();assert.equal(s.room.randomCursor,0);assert.equal(s.state.session.sequence,0);
  assert.throws(()=>s.tick({playerId:'foreign'}),/foreign/);
  s.tick({targetValid:false});assert.equal(s.room.actors[s.id].cast,null);
});
