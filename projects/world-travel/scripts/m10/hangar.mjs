import assert from 'node:assert/strict';
import {avatarSortKey} from '../../../../src/content/map/depth.mjs';
import {reactorDrawable} from '../../../../src/presentation/projection/map-adapter/reactor.mjs';

export function hangarDrawables(template, segments) {
  assert.equal(template.templateId, '2212004');
  assert.equal(template.instances.length, 9);
  return staticDrawables(template, segments, '221000200');
}

export function staticDrawables(template, segments, mapId, offset = 0) {
  assert.equal(template.graph.length, 1);
  assert.deepEqual(template.graph[0].transitions, []);
  return template.instances.map((placement, sourceOrder) => {
    assert.equal(placement.mapId, mapId);
    const distance = s => Math.abs(s.y1 + (placement.x-s.x1)*(s.y2-s.y1)/(s.x2-s.x1) - placement.y);
    const ground = segments.filter(s => s.x1 <= placement.x && placement.x < s.x2)
      .sort((a,b) => distance(a)-distance(b))[0];
    assert.ok(ground && distance(ground) <= 4, placement.key+' missing source floor');
    return reactorDrawable(template, placement, {
      state: 0, sourceOrder: offset+sourceOrder, sortKey: avatarSortKey(ground.layer, ground.platform)-1,
    });
  });
}
