import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { buildCanonicalAdventureAvatarContent } from '../scripts/pwa/read-adventure-fsdb.mjs';
import { projectAvatarFromPlan } from '../../../src/presentation/components/ms-avatar/src/plan-projection.mjs';
import { startFieldServer } from '../../../src/presentation/components/ms-field/test/harness.mjs';
const { chromium } = createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json', import.meta.url))('playwright');

async function screenPixels(page, points) {
  const png = await page.screenshot({ omitBackground: true });
  return page.evaluate(async ({ png, points }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
    const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0); image.close();
    return points.map(([x,y]) => [...ctx.getImageData(x,y,1,1).data]);
  }, { png: png.toString('base64'), points });
}

test('DR-05 WebProjector: real hit/default, warm alert, RGB/alpha tint, handoff and body replacement', { timeout: 60000 }, async t => {
  const built = await buildCanonicalAdventureAvatarContent();
  const avatar = projectAvatarFromPlan(built.plan, { expressionPlans: built.feedbackPlans, facing: 'left' });
  const resources = built.entries.filter(e => e.kind === 'resource').map(e => ({ namespace: e.namespace, key: e.key, bytes: e.bytes.toString('base64') }));
  const server = await startFieldServer({ index: new Map(), scriptBytes: new Uint8Array() }); t.after(() => server.close());
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); await page.goto(server.origin);
  for (const name of ['ms-field','ms-skill-visual','ms-viewport']) await page.addScriptTag({ content: await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`, import.meta.url), 'utf8') });
  await page.evaluate(async ({ avatar, resources }) => {
    document.documentElement.style.background = document.body.style.background = 'transparent';
    const { WebProjector } = await import('/packages/renderer/dist/internal/web-projector.js');
    const data = new Map(resources.map(r => [`${r.namespace}/${r.key}`, Uint8Array.from(atob(r.bytes), c => c.charCodeAt(0))]));
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 4;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#c86432'; ctx.fillRect(0,0,4,4);
    ctx.fillStyle = 'rgba(200,100,50,0.5)'; ctx.fillRect(4,0,4,4);
    const bytes = new Uint8Array(await (await new Promise(r => canvas.toBlob(r))).arrayBuffer());
    window.reads = 0; window.failures = [];
    const resourceClient = { resource: async (db,ns,key,version) => { window.reads++;
      if (version === window.delayedVersion) await new Promise(resolve => { window.releaseDelayed = resolve; });
      return { bytes: data.get(`${ns}/${key}`) ?? bytes, mime: 'image/png',
      contentVersion: window.versions.get(`${ns}/${key}`) ?? `sha256:${'a'.repeat(64)}` }; } };
    window.versions = new Map(Object.values(avatar.data.sprites.pages).map(p => [`${p.resource.namespace}/${p.resource.key}`,p.resource.contentVersion]));
    const projector = new WebProjector({ document, resourceClient, reportFailure: e => window.failures.push(e.message) });
    const ref = { namespace: 'resource.Skill', key: 'fixture', contentVersion: `sha256:${'a'.repeat(64)}` };
    const clip = { sourceFacing: 'left', playback: { mode: 'hold' }, frames: [{ width: 8, height: 4, origin: [0,0], durationMs: 100, resource: ref }] };
    window.makeMorph = key => ({ key, tag: 'ms-morph', attrs: { action:'stand', facing:'left', 'frame-index':'0','elapsed-ms':'0' }, data: { actions: {stand:clip} }, children: [] });
    const host = (key,x,y,body) => ({ key,tag:'ms-world-item', attrs: {'world-x':String(x),'world-y':String(y),'stack-rank':key==='real'?'1':'2',visible:'true'}, data:{actorVisualId:key,anchor:'feet'},children:[body] });
    window.real = host('real',200,220,avatar); window.pixel = host('pixel',64,64,window.makeMorph('pixel:body'));
    window.avatarTemplate = avatar;
    const effect = {key:'effect',tag:'ms-effect',attrs:{'world-x':'80','world-y':'64','stack-rank':'3',visible:'true',facing:'left','frame-index':'0','elapsed-ms':'0'},data:{clip},children:[]};
    window.render = () => projector.reevaluate({ read: () => ({ sessionId:'feedback',subsystems:[{subsystemKey:'game',generation:1,eligible:true,
      domains:[{domainId:'map',zIndex:0,roots:[{key:'viewport',tag:'ms-viewport-frame',attrs:{},data:{},children:[{key:'scene',tag:'ms-scene-view',
        attrs:{'camera-x':'0','camera-y':'0',visible:'true'},data:{mapId:'1',pixelSnap:'round'},children:[window.real,window.pixel,effect]}]}]}]}] }) },()=>{});
    window.render(); window.teardown = () => projector.teardown();
    window.avatarPixels = () => { const c=document.querySelector('ms-avatar').shadowRoot.querySelector('canvas'); return Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data); };
  }, { avatar, resources });
  await page.waitForFunction(() => ['ready','error'].includes(document.querySelector('ms-viewport-frame')?.getScenePreparationStatus?.(document.querySelector('ms-scene-view'))?.state));
  assert.equal(await page.evaluate(() => document.querySelector('ms-viewport-frame')._preparation.state), 'ready',
    JSON.stringify(await page.evaluate(() => document.querySelector('ms-viewport-frame')._preparation.diagnostics())));
  await page.evaluate(() => { document.querySelector('ms-scene-view').shadowRoot.querySelector('.viewport').style.background = 'transparent';
    window.initialReads = window.reads; window.defaultPixels = window.avatarPixels();
    const prep = document.querySelector('ms-viewport-frame')._preparation;
    window.loadingTransitions = []; if (prep) { const show=prep.show; prep.show=s=>{window.loadingTransitions.push(s);show(s);}; }
  });
  const original = await screenPixels(page, [[65,65],[69,65],[81,65]]);
  assert.deepEqual(original[0], [200,100,50,255]); assert.equal(original[1][3],128);
  await page.evaluate(() => { window.real={...window.real,children:[{...window.real.children[0],attrs:{...window.real.children[0].attrs,expression:'hit'}}]}; window.render(); });
  await page.waitForFunction(() => document.querySelector('ms-avatar')._plan.expression.name === 'hit' && !document.querySelector('ms-avatar')._paintPending);
  const hit = await page.evaluate(() => window.avatarPixels()); assert.notDeepEqual(hit, await page.evaluate(() => window.defaultPixels));
  await page.evaluate(() => { window.real={...window.real,children:[{...window.real.children[0],attrs:{...window.real.children[0].attrs,expression:'default',action:'alert'}}]}; window.render(); });
  await page.waitForFunction(() => document.querySelector('ms-avatar').getAttribute('data-action') === 'alert' && !document.querySelector('ms-avatar')._paintPending);
  await page.evaluate(() => { window.real={...window.real,children:[{...window.real.children[0],attrs:{...window.real.children[0].attrs,action:'stand1'}}]}; window.render(); });
  await page.waitForFunction(() => document.querySelector('ms-avatar').getAttribute('data-action') === 'stand1' && !document.querySelector('ms-avatar')._paintPending);
  assert.deepEqual(await page.evaluate(() => window.avatarPixels()), await page.evaluate(() => window.defaultPixels));
  const realSample = await page.evaluate(() => {
    const c=document.querySelector('ms-avatar').shadowRoot.querySelector('canvas'),ctx=c.getContext('2d'),data=ctx.getImageData(0,0,c.width,c.height).data,b=c.getBoundingClientRect();
    for(let i=0;i<data.length;i+=4) if(data[i+3]===255&&data[i]>50) return {point:[Math.floor(b.x+(i/4)%c.width),Math.floor(b.y+Math.floor(i/4/c.width))],rgba:Array.from(data.slice(i,i+4))};
  });
  assert.ok(realSample);
  await page.evaluate(()=>{window.real={...window.real,attrs:{...window.real.attrs,'body-tint':'#808080'}};window.render();});
  const realTint=(await screenPixels(page,[realSample.point]))[0];
  for(let c=0;c<3;c++) assert.ok(Math.abs(realTint[c]-realSample.rgba[c]*128/255)<=2);
  assert.equal(realTint[3],255);
  const tintSamples = [];
  for (const tint of ['#808080','#4080ff','#ffffff']) {
    await page.evaluate(tint => { window.pixel={...window.pixel,attrs:{...window.pixel.attrs,'body-tint':tint}};window.render(); }, tint);
    const pixels = await screenPixels(page,[[65,65],[69,65],[81,65]]); tintSamples.push({tint,pixels});
    const slopes=[1,3,5].map(i=>parseInt(tint.slice(i,i+2),16)/255);
    for(let j=0;j<2;j++) for(let c=0;c<4;c++) assert.ok(Math.abs(pixels[j][c]-(c===3?original[j][c]:original[j][c]*slopes[c]))<=2, `${tint} channel ${c}: ${pixels[j]}`);
    assert.deepEqual(pixels[2], original[2], 'independent effect is not tinted');
  }
  assert.equal(await page.evaluate(() => window.reads), await page.evaluate(() => window.initialReads));
  assert.deepEqual(await page.evaluate(() => window.loadingTransitions.filter(s=>s==='loading')), []);
  // The host's handoff copy and live body share tint, while status text is outside.
  await page.evaluate(()=>{
    const binding={sceneEpoch:0,bodyKey:window.pixel.children[0].key};
    window.pixel={...window.pixel,data:{...window.pixel.data,presentation:binding},attrs:{...window.pixel.attrs,'body-tint':'#808080'},
      children:[{...window.pixel.children[0],data:{...window.pixel.children[0].data,presentation:binding}}]};window.render();
  });
  await page.waitForFunction(()=>document.querySelector('ms-morph')._leaseToken!==null&&!document.querySelector('ms-morph')._paintPending);
  await page.evaluate(()=>{
    const body=document.querySelector('ms-morph'),host=body.parentElement,source=body.shadowRoot.querySelector('canvas');
    window.oldLease=body._leaseToken;host.releaseBodyVisualLease(window.oldLease,{canvas:source});
    window.newLease=host.acquireBodyVisualLease(body,window.pixel.data.presentation);source.style.visibility='hidden';
    host.releaseBodyVisualLease(window.oldLease,{canvas:source});
    host.commitBodyVisualLease(window.oldLease);
    window.handoffVisible=!host._handoff.hidden;
  });
  assert.equal(await page.evaluate(()=>window.handoffVisible),true);
  const handoff=(await screenPixels(page,[[65,65],[69,65]]));
  assert.deepEqual(handoff,tintSamples[0].pixels.slice(0,2));
  await page.evaluate(()=>{
    const host=document.querySelector('ms-morph').parentElement;host.failBodyVisualLease(window.newLease);
    window.statusOutside=!host._bodyVisual.contains(host._status)&&getComputedStyle(host._status).filter==='none';
    host._bodyLease.clearScene();host._writeStatus('');document.querySelector('ms-morph').shadowRoot.querySelector('canvas').style.visibility='';
  });
  assert.equal(await page.evaluate(()=>window.statusOutside),true);
  // Replace the actual Avatar with Morph and back without resetting host color.
  await page.evaluate(()=>{window.real={...window.real,children:[window.makeMorph('real:morph')]};window.render();});
  await page.waitForFunction(()=>[...document.querySelectorAll('ms-morph')].every(n=>n.getAttribute('data-render-state')==='ready'));
  assert.deepEqual((await screenPixels(page,[[201,221]]))[0],tintSamples[0].pixels[0]);
  await page.evaluate(()=>{
    const a=window.avatarTemplate;
    window.real={...window.real,attrs:{...window.real.attrs,'body-tint':'#ffffff'},children:[{...a,key:'real:avatar:new',children:a.children.map((n,i)=>({...n,key:`real:action:new:${i}`}))}]};window.render();
  });
  await page.waitForFunction(()=>document.querySelector('ms-avatar')?.getAttribute('data-render-state')==='ready');
  assert.deepEqual(await page.evaluate(()=>window.avatarPixels()),await page.evaluate(()=>window.defaultPixels));
  assert.deepEqual((await screenPixels(page,[realSample.point]))[0],realSample.rgba);
  // A late cold replacement must use the newest host tint, never its start color.
  await page.evaluate(()=>{
    const body=window.makeMorph('pixel:late');window.delayedVersion=`sha256:${'b'.repeat(64)}`;
    const clip=body.data.actions.stand,frame=clip.frames[0];
    window.versions.set(`${frame.resource.namespace}/${frame.resource.key}`,window.delayedVersion);
    body.data={actions:{stand:{...clip,frames:[{...frame,resource:{...frame.resource,contentVersion:window.delayedVersion}}]}}};
    window.pixel={...window.pixel,data:{actorVisualId:'pixel',anchor:'feet'},attrs:{...window.pixel.attrs,'body-tint':'#808080'},children:[body]};window.render();
  });
  await page.waitForFunction(()=>typeof window.releaseDelayed==='function');
  await page.evaluate(()=>{window.pixel={...window.pixel,attrs:{...window.pixel.attrs,'body-tint':'#ffffff'}};window.render();window.releaseDelayed();});
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')._preparation.state==='ready');
  assert.deepEqual((await screenPixels(page,[[65,65]]))[0],original[0]);
  assert.deepEqual(await page.evaluate(() => window.failures), []); assert.deepEqual(errors, []);
  const dir=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(dir,{recursive:true});
  await page.screenshot({path:new URL('feedback.png',dir).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
  await writeFile(new URL('feedback-browser.json',dir),JSON.stringify({scope:'DR-05 isolated WebProjector',original,tintSamples,realTint,handoff,
    warmReads:await page.evaluate(()=>window.initialReads),totalReads:await page.evaluate(()=>window.reads),bodyReplacement:true,lateTint:true,statusOutside:true,pageErrors:errors},null,2)+'\n');
  await page.evaluate(()=>window.teardown());
});
