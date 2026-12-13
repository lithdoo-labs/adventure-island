import test from 'node:test';
import assert from 'node:assert/strict';
import * as root from 'lrss-msc';
import * as simulation from 'lrss-msc/simulation';
import * as movementFacade from '../src/simulation/movement/movement-step.mjs';
import * as legacyMovement from '../lrss/movement/movement-step.mjs';

test('simulation subpath exposes the exact existing LRSS root implementation', () => {
  assert.deepEqual(Object.keys(simulation).sort(), Object.keys(root).sort());
  for (const key of Object.keys(root)) assert.strictEqual(simulation[key], root[key], `${key} must be the same binding`);
});

test('moved movement implementation and legacy path expose identical bindings', () => {
  assert.deepEqual(Object.keys(movementFacade).sort(), Object.keys(legacyMovement).sort());
  for (const key of Object.keys(movementFacade)) assert.strictEqual(movementFacade[key], legacyMovement[key], `${key} must be shared across compatibility path`);
});

test('simulation facade remains a direct source re-export without duplicate implementation', async () => {
  const facade = await import('../src/simulation/index.mjs');
  const legacy = await import('../lrss/index.mjs');
  assert.deepEqual(Object.keys(facade).sort(), Object.keys(legacy).sort());
  for (const key of Object.keys(legacy)) assert.strictEqual(facade[key], legacy[key], `${key} must retain object identity`);
});
