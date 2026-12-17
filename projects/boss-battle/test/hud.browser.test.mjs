import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const {chromium} = createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json', import.meta.url))('playwright');

test('standalone HUD fits portrait, landscape and desktop screens without capturing game input', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<button style="position:fixed;inset:0">game</button><bb-altar-status></bb-altar-status>');
    await page.addScriptTag({path: fileURLToPath(new URL('../presentation/boss-hud.browser.js', import.meta.url))});
    const hud = page.locator('bb-altar-status');
    for (const [width, height] of [[280, 640], [320, 568], [390, 844], [640, 360], [844, 390],
      [640, 480], [1000, 700], [1280, 720], [1920, 1080], [3840, 2160]]) {
      await page.setViewportSize({width, height});
      for (const status of [
        {phase: 'arms', stage: 0, cleanse: true, count: 5, total: 8},
        {phase: 'core', stage: 3, hp: 110000000, maxHP: 110000000},
        {phase: 'core-dying', stage: 3, hp: 0, maxHP: 220000},
        {phase: 'victory', stage: 3, elapsed: 184},
      ]) {
        const outcome = await hud.evaluate((host, status) => {
          host.receiveRenderData({status});
          const panel = host.shadowRoot.querySelector('section');
          const box = panel.getBoundingClientRect();
          if (status.phase === 'victory' && (Math.abs(box.left + box.width / 2 - innerWidth / 2) > 1 ||
              Math.abs(box.top + box.height / 2 - innerHeight * .32) > 1)) throw Error('victory position');
          host.setAttribute('departing', 'true');
          if (panel.getClientRects().length) throw Error('HUD visible during cover');
          host.setAttribute('departing', 'false');
          if (!panel.getClientRects().length) throw Error('HUD missing after cancelled departure');
          const hint = panel.querySelector('.cleanse');
          const rect = hint.getBoundingClientRect();
          if (hint.hidden === !!status.cleanse || hint.textContent !== '按 W 键解除异常' ||
              (status.cleanse && (rect.top < box.bottom || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth)))
            throw Error('invalid cleanse prompt');
          const items = [...panel.querySelectorAll('b,small,output,.track,strong,span')]
            .map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
          return {
            fits: box.left >= 8 && box.right <= innerWidth - 8 && box.top >= 0 && box.bottom <= innerHeight &&
              items.every(r => r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom),
            overlap: items.some((a, i) => items.slice(i + 1).some(b =>
              a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)),
            passthrough: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2).tagName === 'BUTTON',
            visible: items.length,
          };
        }, status);
        assert.deepEqual(outcome, {fits: true, overlap: false, passthrough: true, visible: status.phase === 'victory' ? 3 : 4},
          width + 'x' + height + ' ' + status.phase);
      }
    }
  } finally { await browser.close(); }
});
