import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {readFile,writeFile,readdir,mkdir,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {decode,sha,fieldNs} from './cost-candidate.mjs';
import {drawContactAmount,createContactRandom} from '../../systems/adventure-map/combat/contact/contact-random.mjs';

const [dir,...selected]=process.argv.slice(2), staging=join(dir,'staging'), out=join(dir,'pwa');
await mkdir(out,{recursive:true});
const installation=JSON.parse(await readFile(join(dir,'installation.json')));
const bytes=await readFile(join(staging,'installation-bundle.json'));
assert.equal(sha(bytes),installation.sha256);
const pkg=JSON.parse(bytes);
const fields=new Map(pkg.content.filter(e=>e.namespace===fieldNs).map(e=>{const f=decode(e);return [f.mapId,f];}));
const bySpawn=(id,t)=>{const p=fields.get(id).mobPlan.placements.find(p=>p.templateId===t);return [p.worldX-90,p.worldY,p.depthAnchor.layer,p.depthAnchor.platform];};
let contactSeed=0;while(drawContactAmount(createContactRandom({id:'probe',seed:contactSeed})).amount!==0)contactSeed++;
const scenarios=[
  {name:'startup'},{name:'retry'},
  {name:'portals',map:'200030000',start:[-972,83,0,0]},
  {name:'seal',map:'200030000',start:bySpawn('200030000','3000002'),seed:0,portal:'200020000'},
  {name:'stun',map:'200020000',start:bySpawn('200020000','3000001'),seed:1},
  {name:'slow',map:'222010100',start:bySpawn('222010100','5100005'),seed:contactSeed},
  {name:'physical',map:'230040400',start:[180,30,4,66],seed:contactSeed},
  {name:'dispel',map:'230040400',start:[55,821,4,43],seed:contactSeed},
  {name:'tile',map:'230040300',start:[-182,431.7,4,26],seed:1},
  {name:'summon',map:'211040101',start:[266,274,5,0],seed:1},
  {name:'banish',map:'211010000',start:[1285,-206,5,0],seed:0},
  {name:'magic',map:'230040000',start:[-915,330.8,4,32],seed:0},
];
assert.ok(selected.every(name=>scenarios.some(s=>s.name===name)),'unknown DR-08 scenario');
const prefix='/pwa/adventure-island/',files=new Set(await readdir(staging));
let fixture={};
const adapter=await readFile(new URL('./pwa-fixture-worker.mjs',import.meta.url),'utf8');
const runner=await readFile(join(staging,'worker-runner.js'),'utf8');
function replaceOnce(s,from,to){assert.equal(s.split(from).length,2);return s.replace(from,()=>to);}
const scoped=runner.indexOf('    record(databasePathValue, namespaceValue, keyValue, options) {');
assert.ok(scoped>0);
const end=runner.indexOf('    group(databasePathValue',scoped);
const record=replaceOnce(replaceOnce(runner.slice(scoped,end),'named(keyValue,','named(namespaceValue==="struct.AdventureFieldPlan"?entryKey(keyValue):keyValue,'),
  'return Object.freeze({ value, contentVersion: observedVersion });','return Object.freeze({ value:namespaceValue==="struct.AdventureFieldPlan"?placeEntry(value):value, contentVersion: observedVersion });');
const fixtureRunner=adapter+'\n'+runner.slice(0,scoped)+record+runner.slice(end);
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const name=path.slice(prefix.length)||'index.html';
  if(!path.startsWith(prefix)||!(files.has(name)||['icons/icon-192.png','icons/icon-512.png'].includes(name))){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':name.endsWith('.png')?'image/png':'application/json','Cache-Control':name==='installation-launch.json'?'no-cache':'no-store','Service-Worker-Allowed':'/'});
  if(fixture.map&&name==='worker-runner.js'){res.end(fixtureRunner.replace('__M86_FIXTURE__',()=>JSON.stringify(fixture)));return;}
  createReadStream(join(staging,name)).on('error',()=>res.destroy()).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=createRequire(resolve('../../frameworks/loom-realm/apps/pwa/package.json'))('playwright');
const browser=await chromium.launch();
const ready=page=>page.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().presentation?.state==='ready',null,{timeout:60000});
function snapshot(){
  const field=document.querySelector('ms-scene-view'),body=document.querySelector('ms-morph,ms-avatar'),host=body?.parentElement;
  const effects=[...document.querySelectorAll('ms-effect')].map(e=>({key:e._data?.presentation?.effectKey,
    frames:e._data?.clip.frames.map(f=>[f.resource.key,f.durationMs]),state:e.getAttribute('data-render-state')}));
  return {map:field?._data?.mapId,body:body?.localName,action:body?.getAttribute('action'),
    x:Number(host?.getAttribute('world-x')),y:Number(host?.getAttribute('world-y')),effects,
    mobs:document.querySelectorAll('ms-mob').length,casts:[...document.querySelectorAll('ms-mob[action^="skill"]')].map(n=>n._data?.skillTemplate),
    numbers:[...document.querySelectorAll('ms-damage-number')].map(n=>n._data?.glyphs.map(f=>f.resource.key)),
    gate:document.querySelector('ms-viewport-frame')?.diagnostics()?.presentation?.state,
    preparation:document.querySelector('ms-viewport-frame')?.diagnostics()?.preparation?.state};
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function step(page,ms){
  await page.evaluate(ms=>new Promise((resolve,reject)=>{
    const ch=new BroadcastChannel('m86-validation-clock'),request=crypto.randomUUID();
    const timer=setTimeout(()=>{ch.close();reject(Error('no business clock'));},3000);
    ch.onmessage=({data})=>{if(data.ack===request){clearTimeout(timer);ch.close();resolve();}};
    ch.postMessage({request,ms});
  }),ms);
  await pause(45);
}
const status=(s,name)=>s.effects.find(e=>e.key?.startsWith('m86:'+name+':'));
async function validate(page,scenario){
  const read=()=>page.evaluate(snapshot);
  const key=async k=>{await page.keyboard.press(k,{delay:35});await pause(75);};
  const initial=await read();
  if(scenario.name==='retry'){
    const before=await page.evaluate(()=>{
      const v=document.querySelector('ms-viewport-frame'),service=v.getRenderResourceService();
      const budget=service.config.maxDecodedBytes,attempt=v.diagnostics().presentation.attempt;
      service.configure({maxDecodedBytes:1});v._preparation.schedule();return {budget,attempt};
    });
    await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().presentation.state==='error');
    const error=await page.evaluate(()=>document.querySelector('ms-viewport-frame').diagnostics().preparation.error);
    assert.match(error,/RESOURCE_LIMIT/);
    await page.evaluate(budget=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:budget}),before.budget);
    await page.getByRole('button',{name:'Retry',exact:true}).click();await ready(page);
    const after=await page.evaluate(()=>document.querySelector('ms-viewport-frame').diagnostics().presentation.attempt);
    assert.ok(after>before.attempt);
    return {map:initial.map,error,beforeAttempt:before.attempt,afterAttempt:after};
  }
  if(scenario.name==='startup'){
    await key('KeyC');await page.waitForSelector('ms-morph[data-render-state="ready"]',{state:'attached'});
    await key('KeyV');await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('action')==='snatch');
    return {map:initial.map,actualKeyboardCast:'snatch'};
  }
  assert.equal(initial.map,scenario.map);
  if(scenario.name==='portals'){
    const route=[];
    for(const to of ['200020000','200030000']){
      await key('ArrowUp');
      await page.waitForFunction(id=>document.querySelector('ms-scene-view')?._data?.mapId===id,to,{timeout:15000});
      await ready(page);const at=await read();route.push({map:at.map,x:at.x,y:at.y});
    }
    return {start:initial.map,authoredRoute:route};
  }
  if(!['seal','slow','stun'].includes(scenario.name)){
    await step(page,100);
    await step(page,100);
  }
  await key('KeyC');await page.waitForSelector('ms-morph[data-render-state="ready"]',{state:'attached'});
  await ready(page);await key('KeyV');
  const observed=new Set();let hit=false,s,found,firstImmunity;
  for(let i=0;i<150;i++){
    await step(page,i<10?40:80);
    s=await read();s.effects.forEach(e=>observed.add(e.key?.split(':').slice(0,2).join(':')));
    hit ||= s.numbers.some(keys=>keys?.some(k=>k.includes('NoRed')&&!k.toLowerCase().includes('miss')));
    found=status(s,scenario.name);
    if(found && found.state==='ready')break;
    if(scenario.name==='magic'&&!firstImmunity&&status(s,'physical')?.state==='ready'){
      firstImmunity=status(s,'physical').key;
      const inhibit=async()=>{
        const limit=await page.evaluate(()=>{
          const v=document.querySelector('ms-viewport-frame'),r=v.getRenderResourceService(),limit=r.config.maxDecodedBytes;
          r.configure({maxDecodedBytes:1});v._preparation.schedule();return limit;
        });
        await page.waitForFunction(()=>document.querySelector('ms-viewport-frame').diagnostics().presentation.state==='error');
        return async()=>{
          await page.evaluate(n=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:n}),limit);
          await page.getByRole('button',{name:'Retry',exact:true}).click();await ready(page);
        };
      };
      let resume=await inhibit();
      for(let n=0;n<85;n++)await step(page,100);
      await resume();await key('KeyV');resume=await inhibit();
      for(let n=0;n<15;n++)await step(page,100);
      await resume();
    }
  }
  assert.ok(hit,'positive V hit '+JSON.stringify(s));
  assert.ok(found && found.state==='ready','missing '+scenario.name+' '+JSON.stringify({observed:[...observed],s}));
  await ready(page);
  const paint=await page.evaluate(key=>{
    const node=[...document.querySelectorAll('ms-effect')].find(el=>el._data?.presentation?.effectKey===key);
    const canvas=node?.shadowRoot?.querySelector('canvas');
    if(!canvas?.width||!canvas.height)return null;
    const rgba=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let paintedPixels=0;
    for(let i=3;i<rgba.length;i+=4)if(rgba[i])paintedPixels++;
    const b=canvas.getBoundingClientRect();
    return {paintedPixels,width:canvas.width,height:canvas.height,inViewport:b.right>0&&b.left<innerWidth&&b.bottom>0&&b.top<innerHeight};
  },found.key);
  assert.ok(paint?.paintedPixels,'effect canvas must paint the installed clip');
  await page.screenshot({path:join(out,scenario.name+'.png')});
  const result={map:s.map,body:s.body,hit,path:found.frames[0][0],frames:found.frames.length,observed:[...observed],paint};
  if(scenario.name==='magic'){
    assert.equal(found.key.replace('m86:magic:','').split(':').slice(0,-1).join(':'),firstImmunity.replace('m86:physical:','').split(':').slice(0,-1).join(':'));
    result.replacedPhysical=firstImmunity;
  }
  if(scenario.name==='dispel')assert.equal(s.body,'ms-avatar');
  if(scenario.name==='summon'){
    result.additionalMobs=s.mobs-initial.mobs;
    result.frameDurationsMs=found.frames.map(f=>f[1]);
    assert.equal(result.additionalMobs,2);
    assert.deepEqual(result.frameDurationsMs,[100,100,100,100]);
  }
  if(scenario.name==='banish')assert.equal(s.map,'211000000');
  if(['seal','stun','slow'].includes(scenario.name)){
    await page.keyboard.down('ArrowRight');await pause(65);await step(page,80);await page.keyboard.up('ArrowRight');
    result.controlDx=(await read()).x-s.x;
    if(scenario.name==='stun')assert.equal(result.controlDx,0);
    else assert.ok(result.controlDx>0,'held movement');
    if(scenario.name==='seal'){
      await key('KeyX');await step(page,20);assert.notEqual((await read()).action,'demolition');
      for(const to of [scenario.portal,scenario.map]){
        await key('ArrowUp');await page.waitForFunction(to=>document.querySelector('ms-scene-view')?._data?.mapId===to,to,{timeout:12000});
        await ready(page);assert.ok(status(await read(),'seal'));
      }
      result.carriedReturn=true;
    }
  }
  return result;
}
let failed=false;
try{
  for(const scenario of scenarios.filter(s=>!selected.length||selected.includes(s.name))){
    fixture={...scenario,contactSeed};
    const context=await browser.newContext({viewport:{width:960,height:600}}),page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+prefix);
      await ready(page);
      assert.ok(await page.evaluate(id=>Object.keys(localStorage).some(k=>k.endsWith(id))&&!!navigator.serviceWorker.controller,installation.bundleId));
      const evidence=await validate(page,scenario);
      assert.deepEqual(errors,[]);
      await writeFile(join(out,scenario.name+'.json'),JSON.stringify({sha256:installation.sha256,scenario:scenario.name,browser:browser.version(),evidence},null,2));
      await rm(join(out,scenario.name+'.error.txt'),{force:true});
      console.log(scenario.name,'PASS',JSON.stringify(evidence));
    }catch(error){
      failed=true;
      await rm(join(out,scenario.name+'.json'),{force:true});
      console.error(scenario.name,'FAIL',error.message.slice(0,1100),JSON.stringify(await page.evaluate(snapshot).catch(()=>null)).slice(0,400),errors.slice(0,2));
      const detail=await page.evaluate(()=>({failure:window.__loomrealmPwa?.failure,product:document.documentElement.dataset.loomrealmProduct,
        text:document.body.innerText.slice(0,2000),diag:document.querySelector('ms-viewport-frame')?.diagnostics()})).catch(()=>null);
      await writeFile(join(out,scenario.name+'.error.txt'),String(error.stack)+'\n'+JSON.stringify({detail,errors}));
    }finally{await context.close();}
  }
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
if(failed)process.exitCode=1;
