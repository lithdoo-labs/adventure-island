import assert from 'node:assert/strict';
import test from 'node:test';
import {createMapTransition} from '../src/map-transition.mjs';
import {validateViewportData, transitionNow} from '../src/scene-presentation-contract.mjs';
import {wrapSceneWithViewportFrame} from '../src/viewport-frame.mjs';

function fixture() {
  const gate = {ready:false};
  const messages = [];
  let resets = 0;
  const transition = createMapTransition(gate, ({nodes:[node]}) => {
    assert.equal(node.key, 'viewport:frame');
    validateViewportData(node.data.set);
    messages.push(node.data.set.transition);
  }, () => resets++);
  return {gate, messages, transition, resets:()=>resets};
}

test('cold start and cross-map travel resume at ready, without waiting for the visual fade', async () => {
  const {transition, gate, messages, resets} = fixture();
  const scene = {key:'s',tag:'ms-scene-view'};
  const wrapped = wrapSceneWithViewportFrame(scene, null, transition.data);
  assert.equal(wrapped.data.transition.phase, 'hold');
  assert.equal(transition.running,false);
  gate.ready = true;
  transition.sync();
  assert.equal(transition.playable,true);
  const operation = transition.begin();
  const {blackAt} = transition.data;
  assert.equal(transition.running,true);
  assert.equal(transition.playable,false);
  assert.throws(()=>transition.begin(),/not playable/);
  transition.sync(); // A source ready publication cannot release a pending transfer.
  assert.equal(await operation.delay,true);
  assert.ok(transitionNow() >= blackAt);
  assert.deepEqual(transition.data,{phase:'hold',blackAt});
  assert.equal(transition.running,false);
  assert.equal(resets(),2);
  gate.ready = false; // Target binding committed
  operation.finish();
  assert.equal(transition.running,false);
  gate.ready = true;
  transition.sync();
  assert.equal(transition.running,true);
  assert.equal(transition.playable,true);
  assert.equal(resets(),3);
  transition.sync();
  assert.deepEqual(messages,[null,{phase:'cover',blackAt},null]);
});

test('preparation failure releases the source and disposal cancels a pending delay',async()=>{
  const {gate, transition, messages} = fixture();
  gate.ready = true;
  transition.sync();
  const failed = transition.begin();
  await failed.delay;
  failed.finish();
  assert.equal(transition.playable,true);
  const next = transition.begin();
  failed.finish();
  assert.equal(transition.playable,false);
  transition.close();
  assert.equal(await next.delay,false);
  assert.equal(transition.running,false);
  assert.equal(messages.at(-1).phase,'cover');
});

test('transition schema rejects unknown fields, invalid clocks and phases',()=>{
  for(const transition of [{phase:'ready',blackAt:0},{phase:'cover',blackAt:NaN},
    {phase:'hold',blackAt:-1},{phase:'cover',blackAt:1,other:true}])
    assert.throws(()=>validateViewportData({transition}));
  assert.equal(validateViewportData({transition:null}),null);
});
