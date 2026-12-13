import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,travel,ready} from './mob-pwa-shared.mjs';
import {glyphPlan,numberOutcome} from './m83-number-fixture.mjs';
import {createDamageNumberProjection} from '../systems/adventure-map/presentation/combat/damage-number-projection.mjs';
import {buildBodyVisualPlan,bodyNumberAnchor} from '../systems/adventure-map/presentation/combat/body-visual-plan.mjs';
import {planWorldRanks} from '../systems/adventure-map/presentation/field/world-rank-plan.mjs';
import {staticWorldOrderKey} from '../../../msc/components/ms-map-adapter/src/world-order.mjs';

async function pixel(page,point) {
  const png=await page.screenshot();
  return page.evaluate(async({png,point})=>{const img=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})),c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();return [...ctx.getImageData(...point,1,1).data];},{png:png.toString('base64'),point});
}
test('DR-06 published PWA: real warm glyphs, Morph anchor, foreground/UI, fade and portal retirement', {timeout:120000},async t=>{
  const {page,pageErrors}=await setup(t,{ids:['222010000','230040410'],keepHistory:false});
  assert.equal(await page.evaluate(()=>customElements.get('ms-damage-number')?.name),'MsDamageNumber');
  const initial=await page.evaluate(()=>{const m=document.querySelector('ms-skill-resources');return {count:m._data.resources.length,cache:m.diagnostics().cache};});assert.equal(initial.count,133);
  await page.keyboard.press('KeyC');await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready');
  await page.waitForFunction(()=>!document.querySelector('ms-effect'));
  const morph=await page.evaluate(()=>{const m=document.querySelector('ms-morph');return {tag:'ms-morph',data:m._data,action:m.getAttribute('action'),frameIndex:Number(m.getAttribute('frame-index')),top:parseFloat(m.shadowRoot.querySelector('canvas').style.top)};});
  const visual=buildBodyVisualPlan(morph),anchor=bodyNumberAnchor(visual,{action:morph.action,frameIndex:morph.frameIndex,worldX:0,worldY:0});assert.equal(anchor.worldY,morph.top);
  await page.keyboard.press('KeyX');await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('action')==='demolition');
  const ranks=await page.evaluate(()=>[...document.querySelector('ms-scene-view').children].map((n,i)=>({key:`existing:${i}`,rank:Number(n.getAttribute('stack-rank'))})).sort((a,b)=>a.rank-b.rank));
  const projected=createDamageNumberProjection(glyphPlan).project([{outcome:numberOutcome(200),ageMs:0}]);
  const capacity=2**Math.ceil(Math.log2(Math.max(4,Math.ceil(Math.max(...ranks.map(n=>n.rank))/(ranks.length+1)))));
  const planned=planWorldRanks({minimumCapacity:capacity,staticUnits:ranks.map(n=>{const k=staticWorldOrderKey({stableId:n.key,sourceOrder:n.rank,tieKey:n.rank,sortKey:n.rank});return {key:n.key,firstOrderKey:k,lastOrderKey:k};}),dynamics:projected.dynamics});
  assert.ok(Number(planned.ranks[projected.nodes[0].key])>Math.max(...ranks.map(n=>n.rank)));
  // Deterministic test injection exercises the published component and live resource client.
  // Live contact acceptance/atomic transport remains DR-08, not enabled by this fixture.
  await page.evaluate(({node,rank})=>{
    const scene=document.querySelector('ms-scene-view'),owner=document.querySelector('ms-skill-resources');
    window.testNumber=document.createElement('ms-damage-number');
    const attrs={...node.attrs,'world-x':String(Number(scene.getAttribute('camera-x'))+250),'world-y':String(Number(scene.getAttribute('camera-y'))+150),'stack-rank':rank};
    for(const [k,v] of Object.entries(attrs))testNumber.setAttribute(k,v);
    testNumber.receiveRenderContext(owner._context);testNumber.receiveRenderData(node.data);scene.append(testNumber);
    window.numberTransitions=[];const prep=document.querySelector('ms-viewport-frame')._preparation,show=prep.show;prep.show=s=>{numberTransitions.push(s);show(s);};
  },{node:projected.nodes[0],rank:planned.ranks[projected.nodes[0].key]});
  await page.waitForFunction(()=>testNumber.getAttribute('data-render-state')==='ready');
  const sample=await page.evaluate(()=>{const c=testNumber.shadowRoot.querySelector('canvas'),ctx=c.getContext('2d'),d=ctx.getImageData(0,0,c.width,c.height).data;
    for(let y=2;y<c.height-2;y++)for(let x=2;x<c.width-2;x++)if(d[(y*c.width+x)*4]>100&&d[(y*c.width+x)*4+2]>100&&[-1,0,1].every(dy=>[-1,0,1].every(dx=>d[((y+dy)*c.width+x+dx)*4+3]===255)))return {x,y,rgb:[...d.slice((y*c.width+x)*4,(y*c.width+x)*4+3)]};throw Error('missing opaque interior');});
  const ages=[];
  for(const age of [0,400,420,980]) {
    await page.evaluate(age=>testNumber.setAttribute('elapsed-ms',String(age)),age);
    const point=await page.evaluate(({x,y})=>{const c=testNumber.shadowRoot.querySelector('canvas'),r=c.getBoundingClientRect();return [Math.floor(r.x+(x+.5)*r.width/c.width),Math.floor(r.y+(y+.5)*r.height/c.height)];},sample);
    const actual=await pixel(page,point);
    await page.evaluate(()=>testNumber.shadowRoot.querySelector('canvas').style.visibility='hidden');const background=await pixel(page,point);
    await page.evaluate(()=>testNumber.shadowRoot.querySelector('canvas').style.visibility='visible');
    const alpha=age<=400?1:(1000-age)/600;
    for(let i=0;i<3;i++)assert.ok(Math.abs(actual[i]-(sample.rgb[i]*alpha+background[i]*(1-alpha)))<=5,JSON.stringify({age,actual,background,rgb:sample.rgb}));
    ages.push({age,actual,background});
  }
  await page.evaluate(()=>testNumber.setAttribute('elapsed-ms','0'));
  const point=await page.evaluate(({x,y})=>{const r=testNumber.shadowRoot.querySelector('canvas').getBoundingClientRect();return [Math.floor(r.x+x),Math.floor(r.y+y)];},sample);
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');v._loading.hidden=false;v._loading.style.background='#123456';});
  assert.deepEqual((await pixel(page,point)).slice(0,3),[18,52,86]);
  await page.evaluate(()=>document.querySelector('ms-viewport-frame')._loading.hidden=true);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});await page.screenshot({path:new URL('number-pwa.png',directory).pathname.replace(/^\/([A-Z]:)/,'$1')});
  const after=await page.evaluate(()=>document.querySelector('ms-skill-resources').diagnostics().cache);
  assert.equal(after.reads,initial.cache.reads);assert.equal(after.decodes,initial.cache.decodes);
  assert.deepEqual(await page.evaluate(()=>numberTransitions.filter(s=>s==='loading')),[]);
  await page.evaluate(()=>{testNumber.setAttribute('elapsed-ms','1000');window.expiredHidden=testNumber.shadowRoot.querySelector('canvas').hidden;testNumber.remove();});
  assert.equal(await page.evaluate(()=>expiredHidden),true);
  await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('action')==='stand');
  await page.evaluate(()=>{const next=document.createElement('ms-damage-number');for(const name of ['world-x','world-y','stack-rank','visible'])next.setAttribute(name,testNumber.getAttribute(name));next.setAttribute('elapsed-ms','20');next.receiveRenderContext(document.querySelector('ms-skill-resources')._context);next.receiveRenderData({...testNumber._data,presentation:{sceneEpoch:0,eventId:'0:2'}});testNumber=next;document.querySelector('ms-scene-view').append(next);});
  await page.waitForFunction(()=>testNumber.getAttribute('data-render-state')==='ready');
  await travel(page,2);await ready(page);assert.equal(await page.locator('ms-damage-number').count(),0);
  assert.equal(await page.evaluate(()=>testNumber._lease),null);
  await travel(page,3);await ready(page);assert.equal(await page.locator('ms-damage-number').count(),0);
  assert.deepEqual(pageErrors,[]);
  await writeFile(new URL('number-pwa.json',directory),JSON.stringify({scope:'Published component/resource and deterministic number injection; live contact remains disabled',bundleId:canonical.bundleId,
    manifest:initial.count,morphTop:anchor.worldY,foregroundRank:planned.ranks[projected.nodes[0].key],worldUnits:ranks.length,viewportOverlay:true,ages,
    warmExtraReads:after.reads-initial.cache.reads,warmExtraDecodes:after.decodes-initial.cache.decodes,transitions:2,pageErrors},null,2)+'\n');
});
