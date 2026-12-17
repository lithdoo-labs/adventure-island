import assert from 'node:assert/strict';
import test from 'node:test';
import {createSceneProjection, publishSceneChanges} from '../../../../../src/presentation/projection/scene-projection.mjs';
import {replayRenderOps} from '../../../test/render-replay.mjs';

const node = (key, children = []) => ({key, children, tag: 'unit', attrs: {x: '0'}, data: {visible: true}});

test('mixed births, retirements and sibling moves publish atomically and retry from the last commit', () => {
  const background = node('back'), actor = node('actor', [node('body')]);
  const root = node('scene', [background, actor, node('old', [node('expired')]), node('front')]);
  const scene = createSceneProjection(root);
  const stage = () => scene.prepare({
    children: [root.children[3], background, node('hit'), node('damage'), actor],
    updates: [
      {key: 'body', attrs: {set: {x: '1', y: '3'}}, data: {remove: ['visible']}},
      {key: 'body', attrs: {set: {x: '2'}, remove: ['y']}},
      {key: 'hit', attrs: {set: {x: '4'}}},
    ],
  });
  const rejected = stage();
  assert.throws(() => publishSceneChanges({patch() { throw Error('reject'); }}, rejected), /reject/);
  assert.equal(scene.root, root);
  assert.equal(scene.get('body'), actor.children[0]);
  assert.equal(scene.get('hit'), undefined);
  const retry = stage();
  assert.deepEqual(retry.edits, rejected.edits);
  const calls = [];
  publishSceneChanges({patch: patch => calls.push(patch)}, retry);
  assert.equal(calls.length, 1);
  assert.deepEqual(replayRenderOps({roots: [root]}, calls[0].ops).roots, [retry.root]);
  retry.commit();
  assert.equal(scene.get('expired'), undefined);
  assert.equal(scene.get('back'), background);
  assert.deepEqual(scene.get('body').attrs, {x: '2'});
  assert.deepEqual(scene.get('body').data, {});
  assert.equal(scene.get('hit').attrs.x, '4');
  assert.throws(() => rejected.commit(), /stale/);
  assert.throws(() => scene.prepare({updates: [{key: 'expired'}]}), /missing/);
});

test('attribute-only frames share cached payloads and suppress no-ops across independent owners', () => {
  const root = node('scene', [node('a'), node('b')]);
  const scene = createSceneProjection(root), other = createSceneProjection(root);
  const updates = [{key: 'a', attrs: {set: {x: '1'}}, data: {set: {visible: true}}}];
  const frame = scene.prepare({updates});
  let delivered;
  publishSceneChanges({update: batch => { delivered = batch; }}, frame);
  assert.deepEqual(delivered, {nodes: [{key: 'a', attrs: {set: {x: '1'}}}]});
  frame.commit();
  assert.equal(scene.get('a').data, other.get('a').data);
  assert.equal(scene.get('b'), other.get('b'));
  assert.equal(other.get('a').attrs.x, '0');
  const idle = scene.prepare({updates});
  publishSceneChanges({}, idle);
  assert.equal(idle.root, scene.root);
});

test('new subtree reserves ancestor keys before visiting descendants, without poisoning retries', () => {
  const root = node('scene', [node('existing')]);
  const scene = createSceneProjection(root);
  const add = branch => scene.prepare({children: [...root.children, branch]});
  assert.throws(() => add(node('born', [node('middle', [node('born')])])), /duplicate scene key/);
  assert.equal(scene.root, root);
  assert.equal(scene.get('born'), undefined);
  const retry = add(node('born', [node('middle')]));
  retry.commit();
  assert.equal(scene.get('born').children[0], scene.get('middle'));
});
