import test from 'node:test';
import assert from 'node:assert/strict';
import * as root from 'lrss-msc';
import * as simulation from 'lrss-msc/simulation';

test('simulation subpath exposes the exact existing LRSS root implementation', () => {
  assert.deepEqual(Object.keys(simulation).sort(), Object.keys(root).sort());
  for (const key of Object.keys(root)) assert.strictEqual(simulation[key], root[key], `${key} must be the same binding`);
});

test('simulation facade remains a direct source re-export without duplicate implementation', async () => {
  const facade = await import('../src/simulation/index.mjs');
  const legacy = await import('../lrss/index.mjs');
  assert.deepEqual(Object.keys(facade).sort(), Object.keys(legacy).sort());
  for (const key of Object.keys(legacy)) assert.strictEqual(facade[key], legacy[key], `${key} must retain object identity`);
});
