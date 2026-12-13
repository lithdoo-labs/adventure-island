import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {createGameServer, prefix} from '../scripts/serve.mjs';
import {projectRoot} from '../scripts/content.mjs';
const {chromium} = createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json', import.meta.url))('playwright');

test('real PWA cold install, controls, no skills/monsters, resize and same-origin warm refresh', {timeout: 180000}, async () => {
  const game = createGameServer(), serve = game.listeners('request')[0];
  const server = createServer((req, res) => {
    if (req.url === '/legacy.html') return res.writeHead(200, {'content-type': 'text/html'}).end('<!doctype html><title>Prior product</title>');
    if (req.url === '/service-worker.js') return res.writeHead(200, {'content-type': 'text/javascript'}).end('self.addEventListener("fetch",()=>{});');
    return serve(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(), page = await browser.newPage({viewport: {width: 1000, height: 700}});
  const errors = [], snapshots = [], output = resolve(projectRoot, '.work/browser');
  await mkdir(output, {recursive: true});
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const snapshot = label => page.evaluate(label => {
    const frame = document.querySelector('ms-viewport-frame'), avatar = document.querySelector('ms-avatar');
    return {label, url: location.href, state: {...document.documentElement.dataset},
      map: document.querySelector('ms-scene-view')?._data?.mapId,
      x: Number(avatar?.parentElement.getAttribute('world-x')), y: Number(avatar?.parentElement.getAttribute('world-y')),
      action: avatar?.getAttribute('action'), frame: avatar?.getAttribute('frame-index'),
      npcs: [...document.querySelectorAll('ms-npc')].map(n => ({template: n._data?.templateId, state: n.getAttribute('data-render-state'), visual: n.getAttribute('visual-state')})),
      mobs: document.querySelectorAll('ms-mob').length, skills: document.querySelectorAll('ms-skill-visual,ms-morph').length,
      diagnostics: frame?.diagnostics(), failure: window.__loomrealmPwa?.failure, text: document.body.innerText.slice(0, 1500)};
  }, label);
  const ready = () => page.waitForFunction(() => {
    const frame = document.querySelector('ms-viewport-frame');
    return frame?.diagnostics().presentation?.state === 'ready'
      && document.querySelectorAll('ms-npc[data-render-state="ready"]').length === 11
      && document.querySelector('ms-avatar')?.getAttribute('data-render-state') === 'ready';
  }, null, {timeout: 60000});
  try {
    // Reproduce an existing root-scoped worker without clearing registrations or storage.
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(origin + '/legacy.html');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/service-worker.js', {scope: '/'});
      await navigator.serviceWorker.ready;
      localStorage.setItem('legacy-product-sentinel', 'preserved');
    });
    await page.reload();
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), origin + '/service-worker.js');
    await page.goto(`http://127.0.0.1:${server.address().port}${prefix}`);
    await ready();
    snapshots.push(await snapshot('cold install'));
    assert.equal(snapshots[0].map, '910000000'); assert.equal(snapshots[0].x, 455);
    assert.equal(await page.locator('#startup').count(), 0);
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), origin + prefix + 'service-worker.js');
    assert.equal(await page.evaluate(() => localStorage.getItem('legacy-product-sentinel')), 'preserved');
    assert.ok(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).some(r => r.scope === location.origin + '/')));
    await page.screenshot({path: resolve(output, 'free-market.png')});
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(() => Number(document.querySelector('ms-avatar')?.parentElement.getAttribute('world-x')) > 510);
    await page.keyboard.up('ArrowRight');
    snapshots.push(await snapshot('walk'));
    await page.keyboard.press('KeyZ');
    await page.waitForFunction(() => document.querySelector('ms-avatar')?.getAttribute('action') === 'jump');
    snapshots.push(await snapshot('jump'));
    await page.waitForFunction(() => document.querySelector('ms-avatar')?.getAttribute('action') === 'stand1');
    for (const key of ['KeyC', 'KeyX', 'KeyV', 'KeyA', 'KeyS', 'KeyD']) {
      await page.keyboard.press(key); await page.waitForTimeout(80);
      assert.equal((await snapshot(key)).action, 'stand1');
    }
    await page.setViewportSize({width: 700, height: 900}); await ready();
    snapshots.push(await snapshot('portrait'));
    await page.screenshot({path: resolve(output, 'portrait.png')});
    await page.evaluate(() => localStorage.setItem('boss-battle-refresh-sentinel', 'preserved'));
    await page.reload(); await ready();
    snapshots.push(await snapshot('warm refresh'));
    assert.equal(await page.evaluate(() => localStorage.getItem('boss-battle-refresh-sentinel')), 'preserved');
    assert.equal(snapshots.at(-1).x, 455);
    for (const sample of snapshots) { assert.equal(sample.map, '910000000'); assert.equal(sample.mobs, 0); assert.equal(sample.skills, 0); }
    assert.deepEqual(errors, []);
  } finally {
    snapshots.push(await snapshot('final diagnostics').catch(error => ({error: String(error)})));
    await writeFile(resolve(output, 'acceptance.json'), JSON.stringify({browser: browser.version(), errors, snapshots}, null, 2));
    await browser.close(); await new Promise(resolve => server.close(resolve));
  }
});
