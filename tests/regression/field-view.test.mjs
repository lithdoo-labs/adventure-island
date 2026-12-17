import assert from 'node:assert/strict';
import test from 'node:test';
import {createFieldView, projectFieldViewUpdates} from '../../src/presentation/projection/field-view.mjs';
import {createSceneProjection} from '../../src/presentation/projection/scene-projection.mjs';
import {layoutBackView, backViewAttrsForCamera} from '../../src/presentation/projection/map-adapter/back-layout.mjs';

test('first publication aligns both pinned axes and preserves the authored flow axis', () => {
  const back = {key: 'back', tag: 'ms-map-back', attrs: {'view-x': '-452', 'view-y': '-10'},
    data: {layout: {pinToViewportX: true, pinToViewportY: true}}};
  const flow = {key: 'flow', tag: 'ms-map-object', attrs: {'world-x': '75', 'world-y': '-10'},
    data: {layout: {pinToViewportY: true, worldLeft: 75}}};
  const camera = {cameraX: 2860, cameraY: -444};
  const changes = projectFieldViewUpdates([back, flow], camera);
  assert.deepEqual(changes.map(p => p.attrs.set), [
    {'view-x': '2860', 'view-y': '-444'}, {'world-y': '-444'},
  ]);
  assert.equal(back.attrs['view-x'], '-452');
  assert.equal(flow.attrs['world-y'], '-10');
});

test('a resized altar preserves the final Y even if only the old layout would change it', () => {
  const source = {type: 1, cx: 96, cy: 0, rx: 0, ry: -10};
  const {layout} = layoutBackView({type: source.type, placement: source, bounds: {x: 0, y: -290},
    frameWidth: 96, frameHeight: 96, viewport: {width: 1000, height: 700}});
  const initial = backViewAttrsForCamera(layout, -570, -745);
  const back = {tag: 'ms-map-back', key: 'back', children: [], data: {layout, source},
    attrs: {'view-x': String(initial.viewX), 'view-y': String(initial.viewY)}};
  const root = {key: 'scene', tag: 'ms-scene-view', attrs: {'camera-x': '-570', 'camera-y': '-745'},
    data: {}, children: [back]};
  const scene = createSceneProjection(root);
  const view = createFieldView(scene);
  const viewport = {width: 857, height: 600}, camera = {cameraX: -570, cameraY: -695};
  const prepare = () => scene.prepare({updates: [
    {key: root.key, attrs: {set: {'camera-y': '-695'}}}, ...view(camera, viewport, true),
  ]});
  // Both camera centres are -395. An old-height projection would shift Y by 45.
  const rejected = prepare();
  assert.equal(scene.root, root);
  const retry = prepare();
  assert.deepEqual(retry.root, rejected.root);
  retry.commit();
  const next = scene.get('back');
  assert.equal(next.data.layout.viewportHeight, 600);
  assert.equal(next.attrs['view-y'], back.attrs['view-y']);
  assert.deepEqual(projectFieldViewUpdates([next], camera, viewport), []);
  assert.deepEqual(view(camera, viewport, false), []);
  assert.equal(view({...camera, cameraX: -560}, viewport, false)[0].attrs.set['view-x'], '-560');
});
