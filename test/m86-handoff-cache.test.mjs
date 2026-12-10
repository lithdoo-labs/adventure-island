import test from 'node:test';
import assert from 'node:assert/strict';
import { HandoffCache } from '../scripts/m86/handoff-cache.mjs';
import { skillHandoff, HANDOFF_CHANNEL } from '../scripts/m86/handoff-domain.mjs';

const version='sha256:'+'a'.repeat(64);
const a='211040101',b='230040200';
const frames=(start,n,width=1,height=1)=>Array.from({length:n},(_,i)=>({
  resource:{namespace:'resource.Skill',key:String(start+i),contentVersion:version},width,height}));
function scene(cache,mapId,epoch,fromMapId){
  return cache.createLease({manifest:true,mapId,epoch,fromMapId});
}
test('256 per epoch, 320 shared only while two linked map manifests are retained',()=>{
  const cache=new HandoffCache({resource(){throw Error('reservation must not read');}});
  const old=scene(cache,a,1);
  assert.throws(()=>old.retain(frames(0,257)),/manifest/);
  old.retain(frames(0,256));
  const effect=cache.createLease({epoch:1});
  assert.throws(()=>effect.retain(frames(256,1)),/manifest/);
  assert.throws(()=>scene(cache,a,2,a),/invalid concurrent/);
  assert.throws(()=>scene(cache,b,1,a),/invalid concurrent/);
  assert.throws(()=>scene(cache,b,2,'999999999'),/invalid concurrent/);
  const target=scene(cache,b,2,a);
  assert.throws(()=>scene(cache,'999999999',3,b),/invalid concurrent/);
  assert.throws(()=>target.retain(frames(65,256)),/320/);
  assert.equal(target.frames.size,0);
  target.retain(frames(64,256));
  assert.equal(cache.owner.maxEntries,320);
  assert.throws(()=>effect.retain(frames(256,1)),/single scene/);
  assert.throws(()=>cache.createLease({epoch:3}),/unrelated/);
  const targetEffect=cache.createLease({epoch:2});
  assert.throws(()=>targetEffect.retain(frames(0,1)),/single scene/);
  targetEffect.retain(frames(64,1));
  target.close();
  assert.ok(targetEffect.closed);
  assert.equal(cache.owner.maxEntries,256);
  assert.equal(old.frames.size,256);
  const retry=scene(cache,b,3,a);
  retry.retain(frames(64,256));old.close();
  assert.ok(effect.closed);
  assert.throws(()=>cache.createLease({epoch:1}),/unrelated/);
  assert.equal(cache.owner.maxEntries,256);
  assert.equal(retry.frames.size,256);
  retry.close();
});

test('32 MiB remains inclusive across maps, with no reservation left after a byte rejection',()=>{
  const cache=new HandoffCache({resource(){throw Error('reservation must not read');}});
  const old=scene(cache,a,1),next=scene(cache,b,2,a);
  old.retain(frames(0,1,2048,2048));
  assert.throws(()=>next.retain([...frames(1,1,2048,2048),...frames(2,1)]),/byte budget/);
  assert.equal(next.frames.size,0);
  next.retain(frames(1,1,2048,2048));
  next.close();old.close();
});

test('wrong tokens and foreign senders cannot commit a pending domain; abort releases it once',async()=>{
  const abort=new AbortController();
  let callback,closed=0,unsubscribed=0;
  const scope={events:{async subscribe(_,cb){callback=cb;return {closed:new Promise(()=>{}),close(){unsubscribed++;}};}}};
  const pending=skillHandoff.prepare(scope,token=>{
    const send=(key,t)=>callback({channel:HANDOFF_CHANNEL,type:'skill.handoff',source:{subsystemKey:key},
      payload:{domainId:'domain',targetKey:'player:adventure:skill-resources',data:{token:t,state:'ready'}}});
    send('other',token);send('adventure-map',token+'old');
    queueMicrotask(()=>abort.abort());
    return {close(){closed++;}};
  },abort.signal);
  assert.equal(await pending,null);
  assert.equal(closed,1);assert.equal(unsubscribed,1);
});
