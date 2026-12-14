import test from 'node:test';
import assert from 'node:assert/strict';
import { contactPairIntersection, contactRectsIntersect, resetContactMotion, shrinkMobContactRect,
  sweptContactRect, validateContactShape } from '../combat/contact/contact-geometry.mjs';
import { rect, shape, point, motion } from './contact-state-fixture.mjs';

test('current local frame is mirrored once at both endpoints, retaining fractional motion', () => {
  assert.deepEqual(sweptContactRect(rect(10, -30, 41, -4), 'right', motion(point(-10.5, 2), point(20, -8))),
    rect(-51.5, -38, 10, -2));
  assert.deepEqual(sweptContactRect(null, 'left', motion(point(-100), point(100))), null);
});

test('main shrink follows world union and truncates negative centers toward zero', () => {
  assert.deepEqual(shrinkMobContactRect(rect(-8, -8, -3, -3)), rect(-6, -6, -4, -4));
  const combined = sweptContactRect(rect(0, 0, 10, 10), 'left', motion(point(), point(100, 100)));
  assert.deepEqual(shrinkMobContactRect(combined), rect(25, 30, 85, 100));
  assert.equal(shrinkMobContactRect(null), null);
});

test('strict area rejects touching edges and corners, accepts a fractional overlap', () => {
  assert.equal(contactRectsIntersect(rect(0, 0, 10, 10), rect(10, 0, 20, 10)), false);
  assert.equal(contactRectsIntersect(rect(0, 0, 10, 10), rect(10, 10, 20, 20)), false);
  assert.equal(contactRectsIntersect(rect(0, 0, 10, 10), rect(9.999, 0, 20, 10)), true);
});

test('extra rectangles stay independent, unshrunk and first; misses fall back to main', () => {
  const extras = [{ index: 0, ...rect(-60, -20, -30, 0) }, { index: 2, ...rect(30, -20, 60, 0) }];
  const player = shape(rect(-5, -15, 5, -5));
  assert.equal(contactPairIntersection(player, motion(), shape(null, extras), motion()), null, 'do not fill the gap');
  assert.deepEqual(contactPairIntersection(player, motion(), shape(rect(-50, -100, 50, 0), extras), motion()), { kind: 'main', index: null });
  assert.deepEqual(contactPairIntersection(player, motion(point(35)), shape(null, extras), motion()), { kind: 'extra', index: 2 });
  assert.equal(contactPairIntersection(shape(null), motion(), shape(null, extras), motion()), null);
});

test('both actors use endpoint unions; discontinuities discard the old endpoint', () => {
  const player = shape(rect(-2, -2, 2, 2)), mob = shape(null, [{ index: 0, ...rect(-2, -2, 2, 2) }]);
  const crossing = motion(point(-100), point(100));
  assert.ok(contactPairIntersection(player, crossing, mob, motion()));
  assert.equal(contactPairIntersection(player, { ...crossing, discontinuous: true }, mob, motion()), null);
  assert.ok(contactPairIntersection(player, motion(), mob, crossing));
  assert.equal(contactPairIntersection(player, motion(), mob, resetContactMotion(point(100))), null);
  const p = point(100); const reset = resetContactMotion(p); p.worldX = -100;
  assert.equal(reset.previous.worldX, 100); assert.equal(reset.current.worldX, 100);
});

test('invalid geometry fails explicitly, including duplicate or unordered extra indices', () => {
  for (const bad of [shape(rect(0, 0, 0, 1)), shape(rect(0, 0, NaN, 1)), shape(rect(0.5, 0, 1, 1)),
    shape(null, [{ index: 2, ...rect() }, { index: 1, ...rect() }]), shape(null, [], 'down')]) {
    assert.throws(() => validateContactShape(bad));
  }
  assert.throws(() => sweptContactRect(rect(), 'left', motion(point(Infinity))));
});
