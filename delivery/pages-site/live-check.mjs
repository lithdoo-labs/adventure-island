import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
const origin = 'https://lithdoo-labs.github.io';

const output = new URL('./evidence/web/', import.meta.url);
await mkdir(output, {recursive:true});
const get = async path => {const r = await fetch(origin + path); console.log('HTTP',path,r.status); assert.equal(r.status, 200, path); return r;};
const release = await (await get('/release.json')).json();
assert.equal(release.sourceSha, process.env.EXPECTED_SOURCE_SHA);
const links = await (await get('/.well-known/assetlinks.json')).json();
for (const product of release.products) {
  const launch = Buffer.from(await (await get(product.basePath + 'installation-launch.json')).arrayBuffer());
  assert.equal(createHash('sha256').update(launch).digest('hex'), product.offline.launchSha256);
  assert.equal(JSON.parse(launch).offlineRelease.release, product.offline.release);
  const manifest = await (await get(product.basePath + 'manifest.json')).json();
  for (const key of ['id','scope','start_url']) assert.equal(manifest[key], product.basePath);
  assert.ok(links.some(link => link.target.package_name === product.apk.packageId && link.target.sha256_cert_fingerprints.includes(product.apk.certificateSha256)));
  const bytes = Buffer.from(await (await get(product.apk.path)).arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), product.apk.sha256);
}
const browser = await chromium.launch();
const context = await browser.newContext({viewport:{width:1100,height:720}});
const errors = [], snapshots = [], pages = new Map();
const ready = (page, mode = 'confirmed') => page.waitForFunction(mode => document.documentElement.dataset.loomrealmProduct === 'ready'
  && document.documentElement.dataset.loomrealmOffline === mode
  && document.querySelector('ms-viewport-frame')?.diagnostics?.().presentation?.state === 'ready'
  && document.querySelector('ms-avatar')?.getAttribute('data-render-state') === 'ready'
  && document.querySelectorAll('ms-npc[data-render-state="ready"]').length === 11, mode, {timeout:180000});
const snapshot = async (page, label) => page.evaluate(label => {
  const frame = document.querySelector('ms-viewport-frame');
  return {label,url:location.href,
    offline:document.documentElement.dataset.loomrealmOffline,
    controller:navigator.serviceWorker.controller?.scriptURL, installationId:window.__loomrealmPwa?.installationId,
    map:document.querySelector('ms-scene-view')?._data?.mapId,
    scene:frame?.diagnostics?.().presentation?.state ?? null,
    fontFace:globalThis[Symbol.for('adventure-island.npc-fonts.v1')]?.frames?.get(frame)?.diagnostics?.().face ?? null,
    npcs:document.querySelectorAll('ms-npc[data-render-state="ready"]').length,
    mobs:document.querySelectorAll('ms-mob').length,skills:document.querySelectorAll('ms-skill-visual,ms-morph').length,
    x:Number(document.querySelector('ms-avatar')?.parentElement.getAttribute('world-x')),
    sentinel:localStorage.getItem('pages-live-sentinel')};
},label);
try {
  await Promise.all(release.products.map(async product => {
    const page = await context.newPage(); pages.set(product.id,page);
    console.log('Opening',product.id);
    let networkCount=0;
    page.on('request',request=>{if(networkCount++<60)console.log(product.id,'request',request.resourceType(),request.url());});
    page.on('framenavigated',frame=>{if(frame===page.mainFrame())console.log(product.id,'navigation',frame.url());});
    page.on('pageerror', error => errors.push({product:product.id,error:error.message}));
    page.on('console', message => {if(message.type()==='error') console.log(product.id,'console',message.text());});
    page.on('requestfailed', request => console.log(product.id,'request failed',request.url(),request.failure()));
    page.on('response', response => {if(response.status()>=400)console.log(product.id,'HTTP',response.status(),response.url());});
    await page.goto(origin + product.basePath,{waitUntil:'domcontentloaded'}); await ready(page);
    const cold = await snapshot(page, product.id + ' cold'); snapshots.push(cold);
    assert.equal(cold.controller,origin + product.basePath + 'service-worker.js');
    assert.equal(cold.map,'910000000'); assert.equal(cold.npcs,11);
    if (product.id === 'boss-battle') {assert.equal(cold.mobs,0); assert.equal(cold.skills,0);}
  }));
  assert.notEqual(snapshots[0].installationId,snapshots[1].installationId);
  for (const product of release.products) {
    const page = pages.get(product.id), initial = await snapshot(page,product.id);
    await page.bringToFront();
    await page.keyboard.down('ArrowRight');
    try {await page.waitForFunction(x => Number(document.querySelector('ms-avatar')?.parentElement.getAttribute('world-x')) > x + 30,initial.x);} finally {await page.keyboard.up('ArrowRight');}
    await page.keyboard.press('KeyZ');
    await page.waitForFunction(() => document.querySelector('ms-avatar')?.getAttribute('action') === 'jump');
    await page.evaluate(() => localStorage.setItem('pages-live-sentinel','retained'));
    await page.reload({waitUntil:'domcontentloaded'}); await ready(page);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const warm = await snapshot(page,product.id + ' warm'); snapshots.push(warm);
    assert.equal(warm.installationId,initial.installationId); assert.equal(warm.sentinel,'retained');
    assert.equal(warm.scene,'ready'); assert.ok(warm.fontFace);
    await page.screenshot({path:new URL(product.id + '.png',output).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
    await page.goto(origin + product.basePath + '?lr-local=1', {waitUntil:'domcontentloaded'});
    await ready(page, 'local');
    const local = await snapshot(page, product.id + ' verified local'); snapshots.push(local);
    assert.equal(local.installationId, initial.installationId);
    assert.equal(local.map, '910000000');
  }
  const registrations = await pages.get('world-travel').evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope));
  for (const product of release.products) assert.ok(registrations.includes(origin + product.basePath));
  assert.deepEqual(errors,[]);
  await writeFile(new URL('result.json',output),JSON.stringify({status:'passed',sourceSha:release.sourceSha,browser:browser.version(),registrations,snapshots,errors},null,2));
  console.log(JSON.stringify({status:'passed',sourceSha:release.sourceSha,browser:browser.version(),snapshots},null,2));
} catch(error) {
  for(const [id,page] of pages) {
    const diagnostic=await page.evaluate(()=>({dataset:{...document.documentElement.dataset},text:document.body.innerText.slice(0,4000),pwa:window.__loomrealmPwa&&{installationId:window.__loomrealmPwa.installationId,failure:window.__loomrealmPwa.failure},viewport:document.querySelector('ms-viewport-frame')?.diagnostics?.(),controller:navigator.serviceWorker.controller?.scriptURL})).catch(e=>({error:String(e)}));
    console.log(id,JSON.stringify(diagnostic));
    await writeFile(new URL(id+'-failure.json',output),JSON.stringify(diagnostic,null,2));
    await page.screenshot({path:new URL(id+'-failure.png',output).pathname.replace(/^\/([A-Za-z]:)/,'$1')}).catch(()=>{});
  }
  throw error;
} finally {await browser.close();}
