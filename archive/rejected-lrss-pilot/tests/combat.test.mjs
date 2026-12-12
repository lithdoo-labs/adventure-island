import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Handler} from '../src/runtime.mjs';
import {loadGroundContent,createHeadlessResources} from '../src/adapters/exported-content.mjs';
import {prepareCombatContent} from '../projects/world-travel/scripts/lrss/combat-content.mjs';
import {GameSession} from '../projects/world-travel/apps/lrss/session.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const report=JSON.parse(await readFile(resolve(root,'projects/world-travel/dist/lrss-client/build-report.json'),'utf8'));
const base=await loadGroundContent(resolve(root,process.env.LRSS_CONTENT_DIR??report.contentDirectory));
const prepared=await prepareCombatContent(base),content=prepared.runtime;
const movement={walkSpeed:125,jumpSpeed:555,gravityAcc:2000,fallSpeed:670};
async function create(t,{template='3000001',position={x:290,y:333},resources,...options}={}){
  const c=structuredClone(content);c.maps['222000000'].slots=c.maps['222000000'].slots.filter(s=>s.templateId===template);
  const h=await Handler.create(c,{movement,position,bodyId:'morph:1001',...options,resources:resources??createHeadlessResources(c)});
  t.after(()=>{if(h.avatar.state.active)h.close();});return h;
}
const hit=()=>({effect:'hit'});
function stepUntil(h,predicate,{intent={},resolver=hit,max=1000}={}){for(let i=0;i<max;i++){if(predicate())return;h.step(intent,resolver);}assert.fail('condition not reached');}
async function provoke(h){await h.useSkill('5121005');stepUntil(h,()=>Boolean(h.map.state.mobs[0].skillExecution));}

test('source combat has separate registries, real body/effect resources and authored supported slots',()=>{
  assert.deepEqual(Object.keys(content.mobSkills).sort(),['120/1','123/1']);assert.equal(content.playerSkills['123/1'],undefined);
  assert.equal(content.maps['222000000'].slots.length,3);assert.equal(prepared.resources.filter(r=>r.resource.namespace==='resource.MobSkill').length,21);
  assert.equal(content.mobs['3000001'].skills[0].releaseMs,20);assert.equal(content.mobSkills['123/1'].durationMs,5000);
  assert.equal(content.mobs['3000002'].skills[0].sourceIndex,1);
});

test('positive player hit starts real stun body; next tick releases once, controls expire and recovery is independent',async t=>{
  const h=await create(t);await provoke(h);const cast=h.map.state.mobs[0].skillExecution;
  assert.equal(cast.elapsedMs,0);assert.equal(h.avatar.state.controls.stun,undefined);
  const events=h.step({},hit);assert.equal(events.filter(e=>e.kind==='mob-skill-hit').length,1);
  assert.equal(h.avatar.state.controls.stun.remainingMs,5000);const before=h.avatar.state.movement;
  await assert.rejects(h.useSkill('5121005'),/cannot/);assert.equal(h.avatar.state.execution?.skillId,'5121005','accepted player action survives a control');
  for(let i=0;i<20;i++)h.step({right:true,jumpPressed:true},hit);
  assert.equal(h.avatar.state.movement.worldX,before.worldX);assert.equal(h.avatar.state.movement.grounded,true);
  await h.selectBody('avatar:default');assert.ok(h.avatar.state.controls.stun);
  stepUntil(h,()=>!h.avatar.state.controls.stun);assert.equal(h.map.state.mobs[0].skillExecution,null);
  assert.ok(h.map.state.mobs[0].cooldowns['123/1']>0);
  h.step({right:true},hit);assert.ok(h.avatar.state.movement.velocityX>0);
});

test('seal rejects new skills but allows movement and restoring normal Avatar',async t=>{
  const h=await create(t,{template:'3000002',position:{x:650,y:333}});await provoke(h);h.step({},hit);
  assert.equal(h.avatar.state.controls.seal.remainingMs,30000);await assert.rejects(h.useSkill('5121003'),/cannot/);
  await h.selectBody('avatar:default');const x=h.avatar.state.movement.worldX;
  for(let i=0;i<10;i++)h.step({left:true});assert.ok(h.avatar.state.movement.worldX<x);assert.ok(h.avatar.state.controls.seal);
});

test('MobSkill resolver failure atomically rolls back random stream, release, control and clock',async t=>{
  const h=await create(t);await provoke(h);const before=h.state;
  assert.throws(()=>h.step({},fact=>{if(fact.kind==='mob-skill-hit')throw Error('reject commit');return {effect:'hit'};}),/reject commit/);
  assert.deepEqual(h.state,before);h.step({},hit);assert.equal(h.avatar.state.controls.stun.executionId,before.map.mobs[0].skillExecution.id);
  for(let i=0;i<50;i++)h.step({},hit);
  assert.equal(h.drainEvents().filter(e=>e.kind==='mob-skill-hit').length,1);
});

test('snapshot keeps cooldown/RNG and cancels casts; control belongs only to Avatar',async t=>{
  const h=await create(t);await provoke(h);h.step({},hit);const snapshot=h.map.snapshot(),control=h.avatar.state.controls.stun;
  assert.equal('controls' in snapshot,false);h.restoreMap(snapshot);
  assert.equal(h.map.state.mobs[0].skillExecution,null);assert.equal(h.map.state.mobs[0].target,null);
  assert.deepEqual(h.map.state.mobs[0].cooldowns,snapshot.mobs[0].cooldowns);
  assert.equal(h.map.state.mobs[0].randomState,snapshot.mobs[0].randomState);assert.deepEqual(h.avatar.state.controls.stun,control);
  const invalid=structuredClone(snapshot);invalid.mobs[0].cooldowns['123/1']=-1;assert.throws(()=>h.restoreMap(invalid),/cooldown/);
});

test('contact commits reaction, protection and detachment without introducing HP into core',async t=>{
  const h=await create(t,{position:{x:405,y:333},bodyId:'avatar:default'});
  const events=h.step({},hit);assert.ok(events.some(e=>e.kind==='mob-contact-hit'&&e.effect==='hit'));
  const a=h.avatar.state;assert.equal(a.protectionMs,1000);assert.equal(a.reactionMs,240);assert.equal(a.movement.grounded,false);assert.equal(a.movement.ropeContact,null);
  assert.equal(a.movement.velocityY,-180);assert.equal('hp' in a,false);
  for(let i=0;i<10;i++)assert.equal(h.step({},hit).filter(e=>e.kind==='mob-contact-hit').length,0);
});

test('host HP reaches death; failed respawn preserves death and successful respawn preserves identity with new generation',async t=>{
  let fail=false,released=0;const resources={prepareBody:async()=>({release(){released++;}}),prepareMap:async()=>{if(fail)throw Error('map failed');return {release(){released++;}};}};
  const h=await create(t,{position:{x:405,y:333},resources}),session=new GameSession(h),avatar=h.avatar;
  for(let n=0;n<5;n++){h.relocate({x:405,y:333});for(let i=0;i<51;i++)session.step({});}
  assert.equal(session.hp,0);assert.equal(h.avatar.state.life,'dead');assert.equal(session.deaths,1);
  await assert.rejects(h.useSkill('5121003'),/cannot/);const before=h.state;fail=true;
  await assert.rejects(session.respawn(),/map failed/);assert.equal(h.state.avatar.life,'dead');assert.equal(session.hp,0);assert.equal(h.avatar.state.generation,1);assert.equal(h.state.mapId,before.mapId);
  fail=false;await session.respawn();assert.equal(h.avatar,avatar);assert.equal(h.avatar.state.generation,2);assert.equal(session.hp,100);assert.equal(h.avatar.state.bodyId,'avatar:default');assert.equal(h.avatar.state.protectionMs,2000);assert.ok(released>=3);
});

test('host retires by HP and automatically respawns a fresh Mob life after the slot is vacated',async t=>{
  const h=await create(t,{template:'2230108',position:{x:-85,y:333}}),session=new GameSession(h),first=h.map.state.mobs[0].id;
  for(let i=0;i<3;i++){
    h.relocate({x:-85,y:333},'right');await h.useSkill('5121005');
    for(let n=0;n<130;n++)session.step({});
  }
  for(let n=0;n<300;n++)session.step({});
  assert.equal(session.kills,1);assert.equal(h.map.state.mobs.length,1);assert.notEqual(h.map.state.mobs[0].id,first);
  assert.equal(session.mobHp(h.map.state.mobs[0]),90);
});

test('unknown families and missing skill resources/actions reject before resource preparation',async()=>{
  const c=structuredClone(content);c.mobSkills['123/1'].family='invented';let called=false;
  await assert.rejects(Handler.create(c,{movement,position:{x:0,y:333},resources:{prepareBody(){called=true;},prepareMap(){}}}),/Unsupported/);assert.equal(called,false);
});

test('closing during respawn releases the late body and map leases without reviving the Avatar',async t=>{
  let mapCalls=0,finish,released=0;
  const resources={prepareBody:async()=>({release(){released++;}}),prepareMap:async()=>{
    if(++mapCalls===1)return {release(){released++;}};
    return new Promise(resolve=>{finish=()=>resolve({release(){released++;}});});
  }};
  const h=await create(t,{resources});h.setAvatarDead();const pending=h.respawn({mapId:'222000000',position:{x:-45,y:333}});
  await new Promise(resolve=>setImmediate(resolve));assert.ok(finish);h.close();finish();assert.equal(await pending,false);
  assert.equal(h.avatar.state.active,false);assert.equal(h.avatar.state.life,'dead');assert.equal(h.avatar.state.generation,1);assert.equal(released,4);
});

test('death cancels pending controls and excludes the Avatar from spatial target queries',async t=>{
  const h=await create(t);await provoke(h);h.step({},hit);assert.ok(h.avatar.state.controls.stun);
  h.setAvatarDead();assert.deepEqual(h.avatar.state.controls,{});assert.equal(h.queryActors().some(a=>a.kind==='avatar'),false);
  assert.equal(h.map.state.mobs[0].skillExecution,null);assert.equal(h.map.state.mobs[0].target,null);
  const position=h.avatar.state.movement;for(let i=0;i<10;i++)h.step({right:true,jumpPressed:true},hit);assert.deepEqual(h.avatar.state.movement,position);
});
