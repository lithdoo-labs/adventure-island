/** Run against the two installed PWA builds. Collect actual paint samples and optional video. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createGameServer as battle} from '../../projects/boss-battle/scripts/serve.mjs';
import {createGameServer as travel} from '../../projects/world-travel/scripts/test-hub/serve.mjs';

const {chromium} = createRequire(new URL('../../frameworks/loom-realm/package.json', import.meta.url))('playwright');
const output = resolve('.work/map-transition');
await mkdir(output, {recursive:true});
const browser = await chromium.launch();

function sampleFrames() {
  const samples = [];
  const sample = () => {
    const viewport = document.querySelector('ms-viewport-frame');
    const avatar = document.querySelector('ms-avatar,ms-morph');
    if (viewport && avatar) {
      const layer = viewport.shadowRoot.querySelector('.loading');
      const dot = layer.querySelector('i');
      const {phase, sceneTime} = viewport.diagnostics().transition;
      samples.push({ms: Math.round(performance.now()), map: document.querySelector('ms-scene-view')._data.mapId,
        phase, alpha: layer.hidden ? 0 : Number(getComputedStyle(layer).opacity),
        dot: layer.classList.contains('waiting') ? Number(getComputedStyle(dot).opacity) : null,
        sceneTime: Math.round(sceneTime), avatarMs: avatar.getAttribute('elapsed-ms'),
        x: avatar.parentElement.getAttribute('world-x')});
    }
    id = requestAnimationFrame(sample);
  };
  let id = requestAnimationFrame(sample);
  window.stopSampling = () => {cancelAnimationFrame(id); return samples;};
}

async function verify(product, server, destination) {
  const viewport = {width:1000, height:700};
  const context = await browser.newContext({viewport, ...(process.argv.includes('--video') &&
    {recordVideo:{dir:output, size:viewport}})});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text().slice(0,300)); });
  const ready = (map, timeout = 20000) => page.waitForFunction(id => {
    const frame = document.querySelector('ms-viewport-frame')?.diagnostics?.();
    return document.querySelector('ms-scene-view')?._data?.mapId === id &&
      frame?.presentation?.state === 'ready' && frame.transition.phase === 'idle';
  }, map, {timeout});
  const report = {product, errors, trips: []};
  try {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const hub = '910000000';
    await ready(hub, 180000);
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(() => Number(document.querySelector('ms-avatar').parentElement.getAttribute('world-x')) >= 507);
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(650);
    for (const to of [destination,hub]) {
      await page.evaluate(sampleFrames);
      await page.keyboard.press('ArrowUp', {delay:50});
      await ready(to);
      await page.waitForTimeout(550);
      const samples = await page.evaluate(() => window.stopSampling());
      const frames = phase => samples.filter(s => s.phase === phase);
      const cover = frames('cover'), hold = frames('hold'), reveal = frames('reveal');
      const changed = samples.find(s => s.map === to);
      const summary = {to, cover: cover.length, hold:hold.length, reveal:reveal.length,
        mapChangeAlpha:changed?.alpha, dotLevels:new Set(hold.map(s=>s.dot).filter(v=>v!==null)).size,
        avatarTimesDuringReveal:new Set(reveal.map(s=>s.avatarMs)).size};
      console.log(product, summary);
      report.trips.push({summary,samples});
      assert.ok(cover.some(s=>s.alpha>0 && s.alpha<1), 'missing cover');
      assert.ok(new Set(cover.map(s=>s.avatarMs)).size>1,'source paused before full black');
      assert.ok(cover.every((s,i)=>!i || s.alpha>=cover[i-1].alpha), 'fade reversed');
      assert.equal(changed?.alpha,1,'destination exposed during swap');
      assert.ok(hold.length && hold.every(s=>s.alpha===1), 'incomplete black');
      for(const map of new Set(hold.map(s=>s.map))) {
        const frozen = hold.filter(s=>s.map===map);
        assert.equal(new Set(frozen.map(s=>s.sceneTime)).size,1,'scene clock advanced under black');
        assert.equal(new Set(frozen.map(s=>s.x)).size,1,'player moved under black');
        assert.equal(new Set(frozen.map(s=>s.avatarMs)).size,1,'avatar clock advanced under black');
      }
      if (hold.at(-1).ms - hold[0].ms > 400) assert.ok(summary.dotLevels>1,'static loading indicator');
      assert.ok(reveal.some(s=>s.alpha>0 && s.alpha<1), 'missing reveal');
      assert.ok(reveal.every((s,i)=>!i || s.alpha<=reveal[i-1].alpha), 'reveal reversed');
      assert.ok(summary.avatarTimesDuringReveal>1,'avatar paused until end of reveal');
      assert.equal(samples.at(-1).alpha,0);
    }
    assert.deepEqual(errors,[]);
  } catch (e) {
    report.failure = {message:e.message, diagnostics:await page.evaluate(()=>({
      state:{...document.documentElement.dataset}, frame:document.querySelector('ms-viewport-frame')?.diagnostics?.(),
      text:document.body.innerText.slice(0,200), failure:window.__loomrealmPwa?.failure
    }))};
    console.error(report.failure);
    throw e;
  } finally {
    await writeFile(resolve(output,product+'.json'),JSON.stringify(report,null,2));
    await context.close();
    if (page.video()) await page.video().saveAs(resolve(output,product+'.webm'));
    server.closeAllConnections();
    server.close();
  }
}

try {
  if (!process.argv.includes('--travel')) await verify('battle',battle(),'200090010');
  if (!process.argv.includes('--battle')) await verify('travel',travel(),'200000000');
} finally { await browser.close(); }
