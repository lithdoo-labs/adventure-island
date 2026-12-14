/** Isolated starting point for a real worker, keyboard, and renderer trip. */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { buildAdventureIslandPwaStaging } from '../pwa/build-staging.mjs';
import { createGameServer } from '../test-hub/serve.mjs';
const { chromium } = createRequire(
  new URL('../../../../frameworks/loom-realm/package.json', import.meta.url),
)('playwright');
const city = process.argv.includes('--city');
const name = city ? 'm9-city-test' : 'm9-elevator-test';
const stagingDir = resolve('dist/staging', name);
const payloadOutputFile = resolve('dist', name + '.json');
await buildAdventureIslandPwaStaging({
  stagingDir,
  payloadOutputFile,
  runPayloadBuilder: async ({ outputFile }) => {
    const payload = JSON.parse(await readFile('dist/adventure-island-installation-bundle.json'));
    const fields = payload.content.filter((e) => e.namespace === 'struct.AdventureFieldPlan');
    const start = JSON.parse(
      Buffer.from(fields.find((e) => e.key === (city ? 'map220000500' : 'map222020100')).body, 'base64'),
    );
    Object.assign(
      start.fieldState.player,
      city
        ? { worldX: -2004, worldY: 102, layer: 3, zM: 0 }
        : { worldX: -139, worldY: 290, layer: 3, zM: 24 },
    );
    fields.find((e) => e.key === 'bootstrap').body = Buffer.from(JSON.stringify(start)).toString('base64');
    await writeFile(outputFile, JSON.stringify(payload));
    return { outputFile };
  },
});
const server = createGameServer(stagingDir);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 500));
  });
  const sample = () =>
    page.evaluate(() => {
      const host = document.querySelector('ms-avatar,ms-morph')?.parentElement;
      const door = document.querySelector('ms-reactor');
      return {
        map: document.querySelector('ms-scene-view')?._data?.mapId,
        x: host?.getAttribute('world-x'),
        y: host?.getAttribute('world-y'),
        frame: door?._data?.frameIndex,
        state: document.querySelector('ms-viewport-frame')?.diagnostics?.().presentation?.state,
        product: document.documentElement.dataset.loomrealmProduct,
        error: document.documentElement.dataset.loomrealmPresentationError ?? window.__loomrealmPwa?.failure,
        preparation: document.querySelector('ms-viewport-frame')?.diagnostics?.().preparation?.error,
      };
    });
  await page.goto('http://127.0.0.1:' + server.address().port + '/pwa/world-travel/');
  let booting = true;
  const wait = async (map) => {
    try {
      await page.waitForFunction(
        (id) =>
          document.querySelector('ms-scene-view')?._data?.mapId === id &&
          document.querySelector('ms-viewport-frame')?.diagnostics?.().presentation?.state === 'ready',
        map,
        { timeout: booting ? 120000 : 65000 },
      );
    } catch (err) {
      console.log(await sample(), errors);
      throw err;
    }
    booting = false;
    console.log(await sample());
  };
  const up = () => page.keyboard.press('ArrowUp', { delay: 100 });
  const open = () =>
    page.waitForFunction(() => document.querySelector('ms-reactor')?._data?.frameIndex === 0);
  if (city) {
    await wait('220000500');
    await up();
    await wait('220000000');
    assert.equal(await page.locator('ms-npc').count(), 35);
    await up();
    await wait('220000500');
  } else {
    await wait('222020100');
    await open();
    await up();
    await wait('222020110');
    await wait('222020111');
    await wait('222020200');
    await open();
    await page.keyboard.down('ArrowLeft');
    try {
      await page.keyboard.press('KeyZ', { delay: 100 });
      await page.waitForFunction(
        () =>
          Number(document.querySelector('ms-avatar,ms-morph')?.parentElement?.getAttribute('world-x')) <=
          -116,
      );
    } finally {
      await page.keyboard.up('ArrowLeft');
    }
    await page.waitForTimeout(1100);
    if (Number((await sample()).y) === 2040) {
      await page.keyboard.press('KeyZ', { delay: 100 });
      await page.waitForTimeout(1200);
    }
    const platform = await sample();
    console.log(platform);
    // The sloping approach and the upper lip both lie inside in00's trigger box.
    assert.ok(Math.abs(Number(platform.y) - 1963) <= 50 && Math.abs(Number(platform.x) + 133) <= 20);
    await up();
    await wait('222020210');
    await wait('222020211');
    await wait('222020100');
    await open();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
