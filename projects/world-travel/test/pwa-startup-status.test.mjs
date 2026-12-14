import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {installIndexHtml} from '../scripts/pwa/install-shell.mjs';

const {chromium} = createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json', import.meta.url))('playwright');

test('startup shell covers pending bootstrap, readiness, failure and same-origin retry', async t => {
  const server = createServer((req, res) => {
    res.writeHead(200, {'content-type':'text/html'}).end(installIndexHtml());
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/pwa/world-travel/`;
  const browser = await chromium.launch();
  try {
    await t.test('feedback is visible before the runtime module arrives and waits for all ready signals', async () => {
      const page = await browser.newPage();
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route('**/bootstrap.js', async route => {
        await gate;
        await route.fulfill({contentType:'text/javascript', body:'document.documentElement.dataset.loomrealmProduct="starting";'});
      });
      await page.goto(url, {waitUntil:'commit'});
      await page.locator('#adventure-startup').waitFor({state:'visible'});
      assert.match(await page.locator('#adventure-startup-detail').innerText(), /Keep this page open/);
      assert.equal(await page.locator('#adventure-startup-retry').isVisible(), false);
      release();
      await page.waitForFunction(() => document.querySelector('#adventure-startup')?.dataset.state === 'starting');
      await page.evaluate(() => { document.documentElement.dataset.loomrealmProduct='ready'; });
      assert.equal(await page.locator('#adventure-startup').isVisible(), true);
      await page.evaluate(() => { document.documentElement.dataset.loomrealmPresentation='ready'; });
      assert.equal(await page.locator('#adventure-startup').isVisible(), true);
      await page.evaluate(() => { document.documentElement.dataset.loomrealmRenderer='installed'; });
      await page.locator('#adventure-startup').waitFor({state:'detached'});
      // Later resource failures belong to the existing in-game Retry UI.
      await page.evaluate(() => { document.documentElement.dataset.loomrealmPresentation='failed'; });
      assert.equal(await page.locator('#adventure-startup').count(), 0);
      await page.close();
    });
    for (const failure of ['module-fetch', 'module-execution', 'product', 'presentation', 'renderer']) {
      await t.test(`${failure} produces an actionable error and retry preserves origin/storage`, async () => {
        const page = await browser.newPage();
        let requests = 0;
        await page.route('**/bootstrap.js', async route => {
          requests++;
          if (requests === 1 && failure === 'module-fetch') return route.abort();
          const body = requests > 1
            ? 'Object.assign(document.documentElement.dataset,{loomrealmProduct:"ready",loomrealmPresentation:"ready",loomrealmRenderer:"installed"});'
            : failure === 'module-execution' ? 'throw new Error("fixture bootstrap failure");'
            : `document.documentElement.dataset.loomrealm${failure[0].toUpperCase()+failure.slice(1)}="failed";`;
          await route.fulfill({contentType:'text/javascript', body});
        });
        await page.goto(url);
        await page.locator('#adventure-startup-retry').waitFor({state:'visible'});
        assert.match(await page.locator('#adventure-startup-title').innerText(), /could not start/);
        await page.evaluate(() => localStorage.setItem('startup-regression-sentinel','preserved'));
        await Promise.all([page.waitForNavigation(), page.getByRole('button',{name:'Retry',exact:true}).click()]);
        await page.locator('#adventure-startup').waitFor({state:'detached'});
        assert.equal(page.url(), url);
        assert.equal(await page.evaluate(() => localStorage.getItem('startup-regression-sentinel')), 'preserved');
        assert.equal(requests, 2);
        await page.close();
      });
    }
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
