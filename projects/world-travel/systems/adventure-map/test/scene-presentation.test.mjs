import test from 'node:test';
import assert from 'node:assert/strict';
import {createScenePresentationGate,sceneEventFromOwnerPublication} from '../presentation/scene-presentation-gate.mjs';
import {ScenePresentationSession,sceneConnectionDiagnostics} from '../../../../../src/presentation/components/ms-viewport/src/scene-presentation-session.mjs';
import {validateViewportData,validateSceneStatus,SCENE_PRESENTATION_CHANNEL} from '../../../../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs';
import {wrapSceneWithViewportFrame} from '../presentation/field/viewport-frame.mjs';
function fixture() {
  let n=0,r=0;const gate=createScenePresentationGate({newBindingId:()=>`b${++n}`}),events=[];
  const binding=gate.prepare('scene',0);gate.commit(binding);
  const make=(client={})=>new ScenePresentationSession(client,(name,data,options)=>events.push({channel:options.channel,name,data,source:{domainId:'map',targetKey:'viewport:frame'}}),{newRequestId:()=>`r${++r}`});
  const deliver=(session)=>{for(let i=0;i<100&&events.length;i++)gate.receive(events.shift(),b=>queueMicrotask(()=>session.bind(b)));};
  return {gate,events,make,deliver};
}
async function handshake(f,s) {s.bind(f.gate.binding);f.deliver(s);await Promise.resolve();f.deliver(s);}
test('closed binding/status schema and legacy wrapper remain valid',()=>{
  assert.equal(validateViewportData({}),null);
  const publication={channel:SCENE_PRESENTATION_CHANNEL,type:'scene.presentation',payload:{domainId:'map',targetKey:'viewport:frame',data:{}},source:{subsystemKey:'adventure-map'}};
  assert.equal(sceneEventFromOwnerPublication(publication).source.domainId,'map');
  assert.equal(sceneEventFromOwnerPublication({...publication,source:{subsystemKey:'foreign'}}),null);
  assert.equal(sceneEventFromOwnerPublication({...publication,payload:{...publication.payload,source:'forged'}}),null);
  for(const d of [{extra:1},{presentation:{}},{presentation:{sceneRootKey:'s',sceneEpoch:-1,bindingId:'b'}},
    {presentation:{sceneRootKey:'s',sceneEpoch:0,bindingId:'b',requestId:null}}])assert.throws(()=>validateViewportData(d));
  const root={key:'scene',tag:'ms-scene-view'};assert.deepEqual(wrapSceneWithViewportFrame(root).data,{});
  assert.throws(()=>wrapSceneWithViewportFrame(root,{sceneRootKey:'other',sceneEpoch:0,bindingId:'b'}));
  assert.throws(()=>validateSceneStatus({sceneRootKey:'s',sceneEpoch:0,bindingId:'b',requestId:'r',connection:1,attempt:0,sequence:1,state:'ready',domainId:'forged'}));
});
test('handshake gates first ready; duplicate, old binding, source and sequence are rejected',async()=>{
  const f=fixture(),s=f.make();s.bind(f.gate.binding);s.setState('ready');assert.equal(f.events.length,1);assert.equal(f.gate.ready,false);
  f.deliver(s);await Promise.resolve();f.deliver(s);s.setState('ready');const ready=f.events.shift();assert.equal(f.gate.receive(ready,()=>{}),true);assert.equal(f.gate.ready,true);
  for(const e of [ready,{...ready,source:{...ready.source,domainId:'other'}},{...ready,source:{...ready.source,targetKey:'other'}},
    {...ready,data:{...ready.data,bindingId:'old',sequence:3}},{...ready,data:{...ready.data,requestId:'old',sequence:3}},
    {...ready,data:{...ready.data,connection:0,sequence:3}},{...ready,data:{...ready.data,attempt:1,sequence:3}}])assert.equal(f.gate.receive(e,()=>{}),false);
  assert.equal(f.gate.ready,true);s.close();f.deliver(s);assert.equal(f.gate.ready,false);
});
test('cold replacement, Retry and zero-layout cycles have monotonic attempts and sequences',async()=>{
  const f=fixture(),s=f.make();await handshake(f,s);
  const seen=[];
  for(const [state,options] of [['ready',{}],['ready',{}],['loading',{}],['ready',{}],['error',{}],['ready',{}],['loading',{restart:true}],['ready',{}],['loading',{}],['ready',{}]]){
    s.setState(state,options);for(const e of f.events.splice(0)){seen.push(e.data);assert.equal(f.gate.receive(e,()=>{}),true);}
  }
  assert.deepEqual(seen.map(d=>[d.attempt,d.state]),[[0,'ready'],[1,'loading'],[1,'ready'],[2,'loading'],[2,'error'],[3,'loading'],[3,'ready'],[4,'loading'],[4,'ready']]);
  assert.ok(seen.every((d,i)=>i===0||d.sequence>seen[i-1].sequence));
  const old={channel:SCENE_PRESENTATION_CHANNEL,name:'scene.presentation',source:{domainId:'map',targetKey:'viewport:frame'},data:{...seen[0],sequence:999}};
  assert.equal(f.gate.receive(old,()=>{}),false);assert.equal(f.gate.ready,true);s.close();
});
test('same/new resource clients must rebind; old ready never opens a replacement connection',async()=>{
  const f=fixture(),client={},first=f.make(client);await handshake(f,first);first.setState('ready');const old=f.events.shift();f.gate.receive(old,()=>{});
  first.close();f.deliver(first);const second=f.make(client);assert.equal(second.connection,2);await handshake(f,second);assert.equal(f.gate.receive(old,()=>{}),false);
  second.setState('ready');f.deliver(second);assert.equal(f.gate.ready,true);second.close();f.deliver(second);
  const third=f.make({});assert.equal(third.connection,1);await handshake(f,third);assert.equal(f.gate.receive(old,()=>{}),false);
  third.setState('ready');f.deliver(third);assert.equal(f.gate.ready,true);third.close();assert.deepEqual(sceneConnectionDiagnostics(client),{counter:2,active:0});
});
test('failed rebind closes admission; map commit failure retains the old binding; disposal is terminal',async()=>{
  const f=fixture(),s=f.make();await handshake(f,s);s.setState('ready');f.deliver(s);
  const oldStatus={channel:SCENE_PRESENTATION_CHANNEL,name:'scene.presentation',source:{domainId:'map',targetKey:'viewport:frame'},data:{...f.gate.binding,connection:s.connection,attempt:0,sequence:99,state:'ready'}};
  const old=f.gate.binding,next=f.gate.prepare('scene2',1);assert.equal(f.gate.binding,old);assert.equal(f.gate.ready,true);
  s.request();assert.throws(()=>f.gate.receive(f.events.shift(),()=>{throw Error('publish failed');}));assert.equal(f.gate.ready,false);assert.equal(f.gate.binding,old);assert.equal(f.gate.receive(oldStatus,()=>{}),false);
  f.gate.commit(next);assert.equal(f.gate.binding.sceneRootKey,'scene2');f.gate.close();assert.equal(f.gate.ready,false);assert.throws(()=>f.gate.prepare('scene3',2));s.close();
});
test('registry is bounded by active hosts; counter exhaustion requests a fresh binding without wrapping',async()=>{
  const f=fixture(),client={};
  for(let i=0;i<100;i++){const s=f.make(client);await handshake(f,s);s.close();f.deliver(s);}
  assert.deepEqual(sceneConnectionDiagnostics(client),{counter:100,active:0});
  const s=f.make(client);await handshake(f,s);s.sequence=Number.MAX_SAFE_INTEGER-2;s.setState('ready');assert.equal(f.events[0].name,'scene.presentation.request');assert.equal(s.accepted,false);s.close();
});
