import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startFieldServer } from '../../../src/presentation/components/ms-field/test/harness.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent } from '../scripts/pwa/read-adventure-map-simulation-plan.mjs';
import { buildCanonicalMobOrdinaryAttackContent } from '../scripts/pwa/read-mob-ordinary-attack-content.mjs';
import { contentVersionOf } from '../../../src/content/identity/hash.mjs';
import { createMapRuntime, createMapInstanceAllocator } from '../systems/adventure-map/map/map-runtime-state.mjs';
import { createMobVisualAllocator } from '../systems/adventure-map/presentation/field/mob-visual-identity.mjs';
import { buildMobProjection } from '../systems/adventure-map/presentation/field/mob-render-projection.mjs';
import { beginMobOrdinaryOccupancy } from '../systems/adventure-map/combat/mob/mob-combat-state.mjs';
import { ordinaryBodyAppearance } from '../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import { ordinaryClipTiming } from '../systems/adventure-map/presentation/combat/mob-ordinary-feedback-projection.mjs';
const { chromium } = createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json',import.meta.url))('playwright');
const ordinary=await buildCanonicalMobOrdinaryAttackContent();
const built=await buildCanonicalAdventureMapSimulationPlanContent({mapId:'200010000',formatVersion:4,ordinaryContent:ordinary,includeResources:true});
const context={playerId:'player:adventure',playerSessionToken:'render-test',sceneEpoch:1,contextRevision:0};
const runtime=createMapRuntime(built.plan,createMapInstanceAllocator(),{combatContext:context});
const scene=createMobVisualAllocator().createScene(1),reservation=scene.prepareBindings(runtime.mobs.map(m=>m.instanceId));scene.commitBindings(reservation);
const project=()=>buildMobProjection({plan:built.plan,runtime,sceneEpoch:1,bindings:reservation.bindings,
  ranks:Object.fromEntries(runtime.mobs.map((m,i)=>[m.instanceId,i+1]))}).nodes;
const idle=project();
const mob=runtime.mobs.find(m=>built.plan.templates.find(t=>t.templateId===m.templateId).artworkId==='3230200');
const template=built.plan.templates.find(t=>t.templateId===mob.templateId),attack=template.ordinaryAttacks[0];
mob.ai.target={...context};mob.ai.aggroRemainingMs=12000;beginMobOrdinaryOccupancy(built.plan,mob,0,'right');
const age=100;mob.ordinaryAttack.ageMs=age;mob.actionElapsedMs=Math.min(age,attack.bodyDurationMs-1);
const attacking=project();
const bodyKey=reservation.bindings[mob.instanceId].bodyKey,hostKey=reservation.bindings[mob.instanceId].hostKey;
function effect(kind,key=`ordinary-test:${kind}`,elapsed=100) {
  const source=attack.clips[kind];return {key,tag:'ms-effect',attrs:{'world-x':String({hit:140,effect:360,ball:580}[kind]),'world-y':'180',
    'stack-rank':String({hit:100,effect:101,ball:102}[kind]),visible:'true',facing:'right',...ordinaryClipTiming(source,elapsed),opacity:'128'},
    data:{clip:ordinaryBodyAppearance(source),presentation:{sceneEpoch:1,effectKey:key}},children:[]};
}
const effects=['hit','effect','ball'].map(kind=>effect(kind));
const images=Object.fromEntries(built.resources.map(r=>[r.key,{bytes:r.bytes.toString('base64'),contentVersion:contentVersionOf(r.bytes)}]));
// Standalone component probe from another admitted ordinary template, outside the map readiness count.
const alphaSource=ordinary.plan.templates.find(t=>t.templateId==='4130102').ordinaryAttacks[0].clips.effect;
for(const frame of alphaSource.frames){
  const bytes=await readFile(new URL(`../content/[FSDB]adventure/[resource]Mob/${frame.resource.key}.png`,import.meta.url));
  images[frame.resource.key]={bytes:bytes.toString('base64'),contentVersion:contentVersionOf(bytes)};
}

async function setup(t) {
  const server=await startFieldServer({index:new Map(),scriptBytes:new Uint8Array()});t.after(()=>server.close());
  const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:800,height:600}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
  await page.goto(server.origin);
  for(const name of ['ms-viewport','ms-field','ms-skill-visual','ms-mob'])await page.addScriptTag({content:await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`,import.meta.url),'utf8')});
  await page.evaluate(async ({images,idle,attacking,effects,bodyKey,hostKey})=>{
    const {WebProjector}=await import('/packages/renderer/dist/internal/web-projector.js');
    Object.assign(window,{images,idle,attacking,effects,bodyKey,hostKey,reads:[],failKeys:new Set(),failures:[],events:[]});
    const gates=new Map();window.hold=key=>{let release;const promise=new Promise(r=>release=r);gates.set(key,{promise,release});};
    window.release=key=>{gates.get(key)?.release();gates.delete(key);};
    const client={resource:async(_db,ns,key)=>{
      reads.push(key);await gates.get(key)?.promise;if(failKeys.has(key))throw new Error('controlled PNG failure');
      const row=images[key];if(!row||ns!=='resource.Mob')throw new Error(`outside ordinary closure: ${ns}/${key}`);
      return {bytes:Uint8Array.from(atob(row.bytes),c=>c.charCodeAt(0)),mime:'image/png',contentVersion:row.contentVersion};
    }};
    const projector=new WebProjector({document,resourceClient:client,reportFailure:e=>failures.push(e.message)});
    window.render=(bodies=idle,extras=[])=>{
      const nodes=bodies.map(n=>({...n,attrs:{...n.attrs,'world-x':'3000','world-y':'3000'}}));
      const root={key:'viewport',tag:'ms-viewport-frame',attrs:{},data:{},children:[{key:'scene',tag:'ms-scene-view',
        attrs:{'camera-x':'0','camera-y':'0',visible:'true'},data:{mapId:'200010000',pixelSnap:'round'},children:[...nodes,...extras]}]};
      projector.reevaluate({read:()=>({sessionId:'m85-render',subsystems:[{subsystemKey:'game',generation:1,eligible:true,
        domains:[{domainId:'map',zIndex:0,roots:[root]}]}]})},()=>{});
    };
    window.diag=()=>document.querySelector('ms-viewport-frame').diagnostics({includeResources:true});
    window.retry=()=>document.querySelector('ms-viewport-frame').shadowRoot.querySelector('button').click();
    window.teardown=()=>projector.teardown();
    window.comparePixels=async()=>{
      const results=[];
      for(const element of document.querySelectorAll('ms-mob,ms-effect')){
        if(element.localName==='ms-mob'&&element._data.presentation.bodyKey!==bodyKey)continue;
        const data=element._data,clip=element.localName==='ms-mob'?data.actions[element.getAttribute('action')]:data.clip;
        const index=Number(element.getAttribute('frame-index')),frame=clip.frames[index],row=images[frame.resource.key];
        const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(row.bytes),c=>c.charCodeAt(0))],{type:'image/png'}));
        const expected=document.createElement('canvas');expected.width=frame.width;expected.height=frame.height;const ctx=expected.getContext('2d');
        const mirror=element.getAttribute('facing')!==clip.sourceFacing&&(element.localName!=='ms-mob'||data.mirroring==='directional');
        if(mirror){ctx.translate(frame.width,0);ctx.scale(-1,1);}ctx.drawImage(bitmap,0,0);bitmap.close();
        const canvas=element.shadowRoot.querySelector('canvas'),actual=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        const wanted=ctx.getImageData(0,0,frame.width,frame.height).data;
        results.push({tag:element.localName,key:frame.resource.key,index,width:canvas.width,height:canvas.height,
          equal:actual.length===wanted.length&&actual.every((v,i)=>v===wanted[i]),painted:actual.some(v=>v!==0),
          origin:canvas.style.left===`${mirror?-(frame.width-frame.origin[0]):-frame.origin[0]}px`&&canvas.style.top===`${-frame.origin[1]}px`,
          opacity:canvas.style.opacity});
      }return results;
    };
  },{images,idle,attacking,effects,bodyKey,hostKey});return page;
}
const ready=page=>page.waitForFunction(()=>diag().preparation.state==='ready');
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));

test('real v4 map prepares all Mob bodies/hit/effect/ball before any effect node, then draws current mirrored source pixels without new reads', {timeout:60000},async t=>{
  const page=await setup(t),blocked=attack.clips.ball.frames.at(-1).resource.key;
  await page.evaluate(key=>{hold(key);render();},blocked);
  await page.waitForFunction(key=>reads.includes(key),blocked);
  assert.equal(await page.locator('ms-effect').count(),0);assert.equal(await page.evaluate(()=>diag().preparation.state),'loading');
  assert.equal(await page.evaluate(()=>document.querySelector('ms-viewport-frame').shadowRoot.querySelector('.stage').style.opacity),'0');
  await page.evaluate(key=>release(key),blocked);await ready(page);
  const before=await page.evaluate(()=>({reads:reads.length,decodes:diag().resources.decodes}));
  assert.equal(before.reads,built.resources.length);assert.equal(before.decodes,built.resources.length);
  await page.evaluate(()=>{window.oldBodies=[...document.querySelectorAll('ms-mob')];window.oldHosts=[...document.querySelectorAll('ms-world-item')];render(attacking,effects);});await ready(page);
  const actual=await page.evaluate(()=>comparePixels());assert.equal(actual.length,4);
  assert.ok(actual.every(p=>p.equal&&p.painted&&p.origin));assert.ok(actual.filter(p=>p.tag==='ms-effect').every(p=>Math.abs(Number(p.opacity)-128/255)<1e-6));
  assert.equal(await page.evaluate(()=>oldBodies.every((e,i)=>e===document.querySelectorAll('ms-mob')[i])&&oldHosts.every((e,i)=>e===document.querySelectorAll('ms-world-item')[i])),true);
  assert.deepEqual(await page.evaluate(()=>({reads:reads.length,decodes:diag().resources.decodes})),before);
  // Real composited alpha, with scene/background transparent and other actors kept offscreen.
  const probe=await page.evaluate(()=>{
    document.documentElement.style.background=document.body.style.background='transparent';
    document.querySelector('ms-scene-view').shadowRoot.querySelector('.viewport').style.background='transparent';
    const c=document.querySelectorAll('ms-effect')[2].shadowRoot.querySelector('canvas'),r=c.getBoundingClientRect(),rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    for(let i=3;i<rgba.length;i+=4)if(rgba[i]===255){const n=(i-3)/4;return {x:Math.floor(r.x+n%c.width),y:Math.floor(r.y+Math.floor(n/c.width))};}
  });assert.ok(probe);
  const screenshot=await page.screenshot({omitBackground:true});
  const alpha=await page.evaluate(async({bytes,probe})=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);image.close();return ctx.getImageData(probe.x,probe.y,1,1).data[3];
  },{bytes:screenshot.toString('base64'),probe});assert.ok(Math.abs(alpha-128)<=2,`compositor alpha ${alpha}`);
  await mkdir('.work/m85-dr05',{recursive:true});await writeFile('.work/m85-dr05/ordinary-render.png',screenshot);
  await writeFile('.work/m85-dr05/browser-pixels.json',JSON.stringify({mapId:built.plan.mapId,resources:before,pixels:actual,compositorAlpha:alpha},null,2));
  await page.evaluate(()=>{window.retired=[...document.querySelectorAll('ms-effect')];render(attacking,[]);});await ready(page);
  assert.equal(await page.evaluate(()=>retired.every(e=>!e.isConnected&&e._resources===null&&e._canvas.width===0)),true);
  await page.evaluate(()=>render(attacking,effects.map(e=>({...e,key:e.key+':new',data:{...e.data,presentation:{sceneEpoch:1,effectKey:e.key+':new'}}}))));await ready(page);
  assert.deepEqual(await page.evaluate(()=>({reads:reads.length,decodes:diag().resources.decodes})),before);
  assert.deepEqual(await page.evaluate(()=>failures),[]);await page.evaluate(()=>teardown());
});

test('ordinary auxiliary failure suspends actors; retry paints current adopted 100ms phase and late retired effect cannot publish', {timeout:60000},async t=>{
  const page=await setup(t),failed=attack.clips.hit.frames[0].resource.key;
  await page.evaluate(key=>{failKeys.add(key);render();},failed);await page.waitForFunction(()=>diag().preparation.state==='error');
  await page.evaluate(()=>render(attacking,effects));await settle(page);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('ms-effect')].every(e=>e.diagnostics().paintRequests===0)),true);
  await page.evaluate(key=>{failKeys.delete(key);retry();},failed);await ready(page);
  assert.ok((await page.evaluate(()=>comparePixels())).every(p=>p.equal&&p.painted&&p.origin));
  // Rebind a fresh effect to an in-flight request, retire it, and keep a newer logical key.
  const late=effect('ball','late:old',0),replacement=effect('ball','late:new',100);
  await page.evaluate(({late,replacement})=>{
    window.lateOld=document.createElement('ms-effect');for(const[k,v]of Object.entries(late.attrs))lateOld.setAttribute(k,v);
    const base=document.querySelector('ms-effect')._context;let release;window.lateGate=new Promise(r=>release=r);window.releaseLate=release;window.slowReads=0;
    const slow={...base,resources:{resource:async(...args)=>{slowReads++;await lateGate;return base.resources.resource(...args);}},emitCustomEvent:(name,payload)=>events.push({name,payload})};
    lateOld.receiveRenderContext(slow);lateOld.receiveRenderData(late.data);document.body.append(lateOld);
    window.lateCurrent=document.createElement('ms-effect');for(const[k,v]of Object.entries(late.attrs))lateCurrent.setAttribute(k,v);
    lateCurrent.receiveRenderContext(slow);lateCurrent.receiveRenderData({...late.data,presentation:{sceneEpoch:1,effectKey:'late:current'}});document.body.append(lateCurrent);
    window.lateNew=document.createElement('ms-effect');for(const[k,v]of Object.entries(replacement.attrs))lateNew.setAttribute(k,v);
    lateNew.receiveRenderContext(base);lateNew.receiveRenderData(replacement.data);document.body.append(lateNew);
  },{late,replacement});
  await page.waitForFunction(()=>slowReads>0&&lateNew.getAttribute('data-render-state')==='ready');
  await page.evaluate(attrs=>{lateOld.remove();lateCurrent.setAttribute('frame-index',attrs['frame-index']);lateCurrent.setAttribute('elapsed-ms',attrs['elapsed-ms']);lateCurrent.setAttribute('opacity','64');releaseLate();},replacement.attrs);
  await page.waitForFunction(()=>lateCurrent.getAttribute('data-render-state')==='ready');await settle(page);
  assert.equal(await page.evaluate(()=>events.some(e=>e.payload.effectKey==='late:old')),false);
  assert.equal(await page.evaluate(()=>lateOld._canvas.width),0);assert.equal(await page.evaluate(()=>lateNew.getAttribute('frame-index')),replacement.attrs['frame-index']);
  assert.equal(await page.evaluate(()=>lateCurrent.getAttribute('frame-index')),replacement.attrs['frame-index']);
  assert.ok((await page.evaluate(()=>comparePixels())).every(p=>p.equal&&p.origin));
  assert.ok(Math.abs(await page.evaluate(()=>Number(lateCurrent._canvas.style.opacity))-64/255)<1e-6);
  await page.evaluate(()=>{lateCurrent.remove();lateNew.remove();teardown();});
});

test('cold effect retry retains its current node/frame; real ordinary source alpha reaches the compositor', {timeout:30000},async t=>{
  const page=await setup(t),failed=attack.clips.hit.frames[0].resource.key;
  await page.evaluate(key=>{failKeys.add(key);render(idle,effects);},failed);
  await page.waitForFunction(()=>diag().preparation.state==='error');
  await page.evaluate(()=>{window.failedEffect=document.querySelector('ms-effect');});
  await page.evaluate(key=>{failKeys.delete(key);retry();},failed);await ready(page);
  assert.equal(await page.evaluate(()=>document.querySelector('ms-effect')===failedEffect),true);
  assert.equal(await page.evaluate(()=>failedEffect.getAttribute('data-render-error')),null);
  assert.ok((await page.evaluate(()=>comparePixels())).every(p=>p.equal&&p.origin));
  const attrs={'world-x':'140','world-y':'400','stack-rank':'200',visible:'true',facing:'right',...ordinaryClipTiming(alphaSource,140)};
  assert.equal(attrs.opacity,'136');
  await page.evaluate(({attrs,clip})=>{
    window.sourceAlpha=document.createElement('ms-effect');for(const[k,v]of Object.entries(attrs))sourceAlpha.setAttribute(k,v);
    sourceAlpha.receiveRenderContext(failedEffect._context);sourceAlpha.receiveRenderData({clip,presentation:{sceneEpoch:1,effectKey:'source-alpha:4130102'}});document.body.append(sourceAlpha);
  },{attrs,clip:ordinaryBodyAppearance(alphaSource)});
  await page.waitForFunction(()=>sourceAlpha.getAttribute('data-render-state')==='ready');
  assert.ok((await page.evaluate(()=>comparePixels())).every(p=>p.equal&&p.origin));
  const point=await page.evaluate(()=>{
    document.documentElement.style.background=document.body.style.background='transparent';
    document.querySelector('ms-scene-view').shadowRoot.querySelector('.viewport').style.background='transparent';
    const c=sourceAlpha._canvas,r=c.getBoundingClientRect(),rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    for(let i=3;i<rgba.length;i+=4)if(rgba[i]===255){const n=(i-3)/4;return {x:Math.floor(r.x+n%c.width),y:Math.floor(r.y+Math.floor(n/c.width))};}
  });assert.ok(point);
  const screenshot=await page.screenshot({omitBackground:true}),alpha=await page.evaluate(async({bytes,point})=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);image.close();return ctx.getImageData(point.x,point.y,1,1).data[3];
  },{bytes:screenshot.toString('base64'),point});assert.ok(Math.abs(alpha-136)<=2,`source compositor alpha ${alpha}`);
  await mkdir('.work/m85-dr05',{recursive:true});await writeFile('.work/m85-dr05/ordinary-source-alpha.png',screenshot);
  await writeFile('.work/m85-dr05/browser-source-alpha.json',JSON.stringify({templateId:'4130102',source:alphaSource.frames[0].source,
    sourceAlpha:alphaSource.frames[0].alpha,durationMs:300,ageMs:140,opacity:Number(attrs.opacity),compositorAlpha:alpha},null,2));
  await page.evaluate(()=>{sourceAlpha.remove();teardown();});
});
