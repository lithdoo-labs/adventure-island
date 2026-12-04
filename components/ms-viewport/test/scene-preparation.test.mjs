import test from 'node:test';
import assert from 'node:assert/strict';
import {ScenePreparation} from '../src/scene-preparation.mjs';
const frame={width:2,height:2,resource:{namespace:'resource.Skill',key:'test',contentVersion:`sha256:${'a'.repeat(64)}`}};
function setup() {
  const reads=[],states=[];let frames=[frame];
  const root={localName:'ms-scene-view',querySelectorAll:()=>[],getRenderPreparation:()=>({state:'ready',resources:frames})};
  const service={config:{maxDecodedBytes:1000,prepareTimeoutMs:5000},acquire(){let resolve,reject;const ready=new Promise((a,b)=>{resolve=a;reject=b;});const lease={ready,released:false,release(){this.released=true;}};reads.push({resolve,reject,lease});return lease;}};
  const host={removeEventListener(){},firstElementChild:root,ownerDocument:{querySelectorAll:()=>[]},getRenderResourceService:()=>service};
  const prep=new ScenePreparation(host,s=>states.push(s));prep.schedule=()=>{};
  return {prep,host,root,reads,states,setFrames:f=>{frames=f;}};
}
test('a failed old-root promise cannot fail the new scene before MutationObserver runs',async t=>{
  const f=setup();t.after(()=>f.prep.disconnect());f.prep.check();const old=f.reads[0];
  f.host.firstElementChild={...f.root};old.reject(Error('old root'));await Promise.resolve();assert.notEqual(f.prep.state,'error');
  f.prep.check();assert.equal(old.lease.released,true);f.reads[1].resolve();await Promise.resolve();f.prep.check();assert.equal(f.prep.state,'ready');
});
test('same-root failure is checked against current declarations; removed resources cannot poison a replacement',async t=>{
  const f=setup();t.after(()=>f.prep.disconnect());f.prep.check();f.setFrames([]);f.reads[0].reject(Error('removed resource'));await Promise.resolve();
  f.prep.check();assert.equal(f.prep.state,'ready');assert.equal(f.reads[0].lease.released,true);
});
test('a current failure closes preparation; Retry advances generation and old completions stay invalid',async t=>{
  const f=setup();t.after(()=>f.prep.disconnect());f.prep.check();f.reads[0].reject(Error('current failure'));await Promise.resolve();f.prep.check();assert.equal(f.prep.state,'error');
  const old=f.prep.generation;f.prep.retry();assert.ok(f.prep.generation>old);f.prep.check();f.reads[1].resolve();await Promise.resolve();f.prep.check();assert.equal(f.prep.state,'ready');
  assert.deepEqual(f.states,['loading','error','loading','ready']);
});
