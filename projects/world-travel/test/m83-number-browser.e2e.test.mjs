import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {startFieldServer} from '../../../src/presentation/components/ms-field/test/harness.mjs';
import {glyphPlan,glyphResources,numberOutcome} from './m83-number-fixture.mjs';
import {createDamageNumberProjection} from '../systems/adventure-map/presentation/combat/damage-number-projection.mjs';
import {buildBodyVisualPlan,bodyNumberAnchor} from '../systems/adventure-map/presentation/combat/body-visual-plan.mjs';
import {buildCanonicalAdventureAvatarContent} from '../scripts/pwa/read-adventure-fsdb.mjs';
import {projectAvatarFromPlan} from '../../../src/presentation/components/ms-avatar/src/plan-projection.mjs';
const {chromium}=createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json',import.meta.url))('playwright');

test('DR-06 real glyph paint, Avatar bounds, warm insertion, camera, fade, retirement and async lease cleanup', {timeout:60000},async t=>{
  const built=await buildCanonicalAdventureAvatarContent(),avatar=projectAvatarFromPlan(built.plan,{expressionPlans:built.feedbackPlans});
  const visual=buildBodyVisualPlan(avatar);
  const resources=[...glyphResources,...built.entries.filter(e=>e.kind==='resource').map(e=>({namespace:e.namespace,key:e.key,bytes:e.bytes.toString('base64'),contentVersion:Object.values(avatar.data.sprites.pages).find(p=>p.resource.namespace===e.namespace&&p.resource.key===e.key).resource.contentVersion}))];
  const nodes=[1,9,10,99,100,200,0].map((amount,i)=>createDamageNumberProjection(glyphPlan).project([{outcome:numberOutcome(amount,i+1),ageMs:0}]).nodes[0]);
  const server=await startFieldServer({index:new Map(),scriptBytes:new Uint8Array()});t.after(()=>server.close());
  const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:800,height:600}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(server.origin);
  for(const name of ['ms-field','ms-skill-visual','ms-viewport']) await page.addScriptTag({content:await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`,import.meta.url),'utf8')});
  await page.evaluate(async ({avatar,resources,glyphPlan,nodes})=>{
    document.documentElement.style.background=document.body.style.background='transparent';
    const {WebProjector}=await import('/packages/renderer/dist/internal/web-projector.js');
    window.reads=0;window.failures=[];window.resources=resources;
    const client={resource:async(db,ns,key,version)=>{reads++;const r=resources.find(r=>r.namespace===ns&&r.key===key&&r.contentVersion===version);if(!r)throw Error('missing fixture');return {bytes:Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0)),mime:'image/png',contentVersion:version};}};
    window.client=client;window.context={resources:client};
    const projector=new WebProjector({document,resourceClient:client,reportFailure:e=>failures.push(e.message)});
    window.avatar=avatar;window.nodes=nodes;window.numbers=[];window.camera=0;
    const manifest={key:'glyphs',tag:'ms-skill-resources',attrs:{},data:{resources:glyphPlan.map(({width,height,resource})=>({width,height,resource}))},children:[]};window.manifest=manifest;
    window.render=()=>projector.reevaluate({read:()=>({sessionId:'numbers',subsystems:[{subsystemKey:'game',generation:1,eligible:true,domains:[
      {domainId:'resources',zIndex:0,roots:[manifest]},
      {domainId:'map',zIndex:1,roots:[{key:'viewport',tag:'ms-viewport-frame',attrs:{},data:{},children:[{key:'scene',tag:'ms-scene-view',attrs:{'camera-x':String(camera),'camera-y':'0',visible:'true'},data:{mapId:'1',pixelSnap:'round'},children:[{key:'body',tag:'ms-world-item',attrs:{'world-x':'200','world-y':'220','stack-rank':'1',visible:'true','body-tint':'#4080ff'},data:{actorVisualId:'body',anchor:'feet'},children:[window.avatar]},...numbers]}]}]}]}]})},()=>{});
    window.render();window.teardown=()=>projector.teardown();
  },{avatar,resources,glyphPlan,nodes});
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')._preparation.state==='ready');
  await page.evaluate(()=>{document.querySelector('ms-scene-view').shadowRoot.querySelector('.viewport').style.background='transparent';window.warmReads=reads;window.transitions=[];const prep=document.querySelector('ms-viewport-frame')._preparation,show=prep.show;prep.show=s=>{transitions.push(s);show(s);};});
  const heights=[];
  for(const action of ['stand1','prone']) {
    await page.evaluate(action=>{window.avatar={...avatar,attrs:{...avatar.attrs,action,'frame-index':'0','elapsed-ms':'0'}};render();},action);
    await page.waitForFunction(action=>document.querySelector('ms-avatar').getAttribute('data-action')===action&&!document.querySelector('ms-avatar')._paintPending,action);
    const top=await page.evaluate(()=>Number.parseFloat(document.querySelector('ms-avatar').shadowRoot.querySelector('canvas').style.top));
    assert.equal(bodyNumberAnchor(visual,{action,frameIndex:0,worldX:200,worldY:220}).worldY,220+top);heights.push({action,top});
  }
  for(let i=0;i<nodes.length;i++) {
    await page.evaluate(i=>{numbers=[{...nodes[i],attrs:{...nodes[i].attrs,'stack-rank':'2'}}];render();},i);
    await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready');
    const pixels=await page.evaluate(async()=>{
      const n=document.querySelector('ms-damage-number'),c=n.shadowRoot.querySelector('canvas'),b=n._data.bounds;
      const expected=document.createElement('canvas');expected.width=b.width;expected.height=b.height;const ctx=expected.getContext('2d');
      for(const g of n._data.glyphs){const r=resources.find(r=>r.key===g.resource.key&&r.namespace===g.resource.namespace),image=await createImageBitmap(new Blob([Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0))],{type:'image/png'}));ctx.drawImage(image,g.left-b.left,g.top-b.top);image.close();}
      const actual=c.getContext('2d').getImageData(0,0,c.width,c.height).data,wanted=ctx.getImageData(0,0,c.width,c.height).data;
      return {equal:actual.every((v,i)=>v===wanted[i]),painted:actual.some(v=>v!==0),width:c.width,height:c.height};
    });assert.ok(pixels.equal&&pixels.painted,JSON.stringify(pixels));
  }
  const ages=[];
  for(const age of [0,400,420,980]) {
    await page.evaluate(age=>{numbers=[{...numbers[0],attrs:{...numbers[0].attrs,'elapsed-ms':String(age)}}];render();},age);
    const result=await page.evaluate(()=>{const n=document.querySelector('ms-damage-number'),c=n.shadowRoot.querySelector('canvas'),rect=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let i=0;while(i<d.length&&d[i+3]!==255)i+=4;return {alpha:Number(c.style.opacity),top:n.shadowRoot.querySelector('style').sheet.cssRules[0].style.top,point:[Math.floor(rect.x+i/4%c.width),Math.floor(rect.y+Math.floor(i/4/c.width))]};});
    assert.ok(Math.abs(result.alpha-(age<=400?1:(1000-age)/600))<0.000001);assert.equal(parseFloat(result.top),180-30*age/1000);
    // Actual compositor alpha at the opaque glyph pixel (scene is transparent).
    const png=await page.screenshot({omitBackground:true});
    const alpha=await page.evaluate(async({png,point})=>{const img=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})),c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();return ctx.getImageData(...point,1,1).data[3];},{png:png.toString('base64'),point:result.point});
    assert.ok(Math.abs(alpha-255*result.alpha)<=3,`age=${age} alpha=${alpha}`);ages.push({age,alpha,top:result.top});
  }
  const camera=await page.evaluate(async()=>{const n=document.querySelector('ms-damage-number'),c=n.shadowRoot.querySelector('canvas'),before=c.getBoundingClientRect().x;window.camera=30;render();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {before,after:c.getBoundingClientRect().x,x:n.getAttribute('world-x')};});assert.equal(camera.before-camera.after,30);assert.equal(camera.x,'200');
  await page.evaluate(()=>{window.retired=document.querySelector('ms-damage-number');numbers=[{...numbers[0],attrs:{...numbers[0].attrs,'elapsed-ms':'1000'}}];render();});
  assert.equal(await page.evaluate(()=>retired.shadowRoot.querySelector('canvas').hidden),true);
  await page.evaluate(()=>retired.setAttribute('elapsed-ms','0'));assert.equal(await page.evaluate(()=>retired.shadowRoot.querySelector('canvas').hidden),true);
  await page.evaluate(()=>{numbers=[];render();});assert.equal(await page.locator('ms-damage-number').count(),0);
  assert.equal(await page.evaluate(()=>reads),await page.evaluate(()=>warmReads));
  assert.deepEqual(await page.evaluate(()=>transitions.filter(s=>s==='loading')),[]);
  const leases=await page.evaluate(()=>document.querySelector('ms-skill-resources').diagnostics().cache.leases);assert.equal(leases,1);
  // Unauthorized version never reads; a late decode of a removed cold node never paints.
  const asyncResult=await page.evaluate(async()=>{
    const bad=document.createElement('ms-damage-number');for(const [k,v] of Object.entries(nodes[0].attrs))bad.setAttribute(k,v);
    bad.receiveRenderContext(document.querySelector("ms-skill-resources")._context);const forged=structuredClone(nodes[0].data);forged.glyphs[0].resource.contentVersion=`sha256:${'f'.repeat(64)}`;
    bad.receiveRenderData(forged);document.body.append(bad);const unauthorized=bad.getAttribute('data-render-state'),unauthorizedReason=bad.getAttribute('data-render-error');bad.receiveRenderData(nodes[0].data);const recovered=bad.getAttribute('data-render-state')==='ready'?'ready':bad.getAttribute('data-render-error');bad.remove();
    const releases=[];const coldClient={resource:async(db,ns,key,version)=>{await new Promise(r=>{releases.push(r);});return client.resource(db,ns,key,version);}};
    const coldContext={resources:coldClient},owner=document.createElement('ms-skill-resources');owner.receiveRenderContext(coldContext);owner.receiveRenderData(manifest.data);
    // Declared owner establishes authorization, while held requests leave decode pending.
    document.body.append(owner);
    const late=document.createElement('ms-damage-number');for(const [k,v] of Object.entries(nodes[0].attrs))late.setAttribute(k,v);
    late.receiveRenderContext(coldContext);late.receiveRenderData(nodes[0].data);document.body.append(late);
    const state=late.getAttribute('data-render-state');
    const expiring=document.createElement('ms-damage-number');for(const [k,v] of Object.entries(nodes[0].attrs))expiring.setAttribute(k,v);expiring.receiveRenderContext(coldContext);expiring.receiveRenderData(nodes[0].data);document.body.append(expiring);expiring.setAttribute('elapsed-ms','1000');
    late.remove();owner.remove();for(const release of releases) release();
    await new Promise(r=>setTimeout(r,30));
    const expiredHidden=expiring.shadowRoot.querySelector('canvas').hidden;expiring.remove();
    return {unauthorized,unauthorizedReason,recovered,expiredHidden,state,lateHidden:late.shadowRoot.querySelector('canvas').hidden,lateLease:late._lease,ownerLease:owner._lease};
  });assert.deepEqual(asyncResult,{unauthorized:'error',unauthorizedReason:'damage glyph is outside the prepared manifest',recovered:'ready',expiredHidden:true,state:'loading',lateHidden:true,lateLease:null,ownerLease:null});
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>failures),[]);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('number-browser.json',directory),JSON.stringify({heights,glyphRows:7,ages,camera,warmLoading:0,leasesAfterRetirement:leases,asyncResult,pageErrors:errors},null,2)+'\n');
  await page.evaluate(()=>teardown());
});
