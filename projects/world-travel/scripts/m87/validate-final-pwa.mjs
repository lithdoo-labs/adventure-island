// Loopback-only entry/Portal/clock/trusted-display-input fixture. Installed executables and Content stay exact.
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const directory='.work/m87-dr07/final-v2',out='.work/m87-dr08';await mkdir(out,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex'),bytes=await readFile(join(directory,'staging/installation-bundle.json'));
assert.equal(sha(bytes),'0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3');
const pkg=JSON.parse(bytes),decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
const plans=pkg.content.filter(e=>e.namespace==='struct.AdventureNpcMapPlan').map(decode);
const ids=['222000000','200000001','200000300','230000000','211000000','200000000'];
const tids=['2071000','2012003','9040004','9250023','9250024','9250046'];
const entries=Object.fromEntries(ids.map((id,i)=>{const p=plans.find(p=>p.mapId===id).placements.find(p=>p.templateId===tids[i]);
 return [id,[p.worldX+30,p.worldY,p.layer,p.platform]];}));
let route=ids;const prefix='/pwa/adventure-island/',staging=join(directory,'staging'),files=new Set(await readdir(staging));
const original=await readFile(join(staging,'worker-runner.js'),'utf8');
const once=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,()=>b);};
const adapter=`const fixture=__FIXTURE__; const game=self.name==='loomrealm-adventure-map';let bootstrapRead=false,now=0,serial=-1,frameRef,moduleRef;
function entryKey(key){if(game&&key==='bootstrap'&&!bootstrapRead){bootstrapRead=true;return fixture.route[0]==='222000000'?'bootstrap':'map'+fixture.route[0];}return key;}
function placeEntry(field){if(!game||!fixture.entries[field.mapId])return field;
 const [worldX,worldY,layer,zM]=fixture.entries[field.mapId];Object.assign(field.fieldState.player,{worldX,worldY,layer,zM,facing:'right'});
 const i=fixture.route.indexOf(field.mapId),to=fixture.route[(i+1)%fixture.route.length];
 field.portalLogicalIndex={formatVersion:1,mapId:field.mapId,entries:[{sourceOrder:0,name:'m87-acceptance',type:2,x:worldX,y:worldY+8,targetMap:Number(to),targetName:'m87-acceptance',enabled:true}]};return field;}
if(game){const intervals=new Map(),set=self.setInterval.bind(self),clear=self.clearInterval.bind(self);performance.now=()=>now;
 self.setInterval=(fn,ms,...args)=>{if(ms!==4)return set(fn,ms,...args);intervals.set(--serial,fn);return serial;};self.clearInterval=id=>{if(!intervals.delete(id))clear(id);};
 const channel=new BroadcastChannel('m87-acceptance');channel.onmessage=({data})=>{try{
 if(data.op==='tick'){now+=data.ms;for(const fn of intervals.values())fn();}
 if(data.op==='batch'){const n=moduleRef.npcFrameDiagnostics(frameRef).npc;moduleRef.replaceNpcDisplayBatch(frameRef,{mapId:moduleRef.npcFrameDiagnostics(frameRef).activeMapId,
 expectedPlanStamp:n.planStamp,expectedContextRevision:n.contextRevision,revision:n.state.displayRevision+1,changes:[{placementId:'npc:222000000:life:12',markerCandidates:data.value}]});}
 channel.postMessage({ack:data.request,status:moduleRef?.npcFrameDiagnostics(frameRef)});
 }catch(e){channel.postMessage({ack:data.request,error:e.message});}};}
`;
const start=original.indexOf('    record(databasePathValue, namespaceValue, keyValue, options) {'),end=original.indexOf('    group(databasePathValue',start);
assert.ok(start>0&&end>start);
let record=once(original.slice(start,end),'named(keyValue,','named(namespaceValue==="struct.AdventureFieldPlan"?entryKey(keyValue):keyValue,');
record=once(record,'return Object.freeze({ value, contentVersion: observedVersion });','return Object.freeze({ value:namespaceValue==="struct.AdventureFieldPlan"?placeEntry(value):value, contentVersion: observedVersion });');
let runner=original.slice(0,start)+record+original.slice(end);
runner=once(runner,'definition: imported.default,',`definition: game ? (scope)=>{const d=imported.default(scope);moduleRef=imported;return {...d,frame(f){frameRef=f;return d.frame(f);}};} : imported.default,`);
const server=createServer((req,res)=>{const path=new URL(req.url,'http://localhost').pathname,name=path.slice(prefix.length)||'index.html';
 if(!path.startsWith(prefix)||!files.has(name)){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':'application/json','cache-control':name==='installation-launch.json'?'no-cache':'no-store'});
 if(name==='worker-runner.js')res.end(adapter.replace('__FIXTURE__',JSON.stringify({route,entries}))+'\n'+runner);else createReadStream(join(staging,name)).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const {chromium}=createRequire(resolve('../../frameworks/loom-realm/apps/pwa/package.json'))('playwright'),browser=await chromium.launch();
const report={date:'2026-12-11',sha256:sha(bytes),bundleId:pkg.bundleId,steps:[],fixture:'loopback worker-runner: player entry, Portal ring, controlled business clock, trusted owner batch API only; installed Content/executables unchanged',startedAt:new Date().toISOString()};
const save=()=>writeFile(join(out,'run.json'),JSON.stringify(report,null,2)+'\n');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const ready=p=>p.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().presentation?.state==='ready',null,{timeout:30000});
const command=(p,op,extra={})=>p.evaluate(({op,extra})=>new Promise((resolve,reject)=>{const ch=new BroadcastChannel('m87-acceptance'),request=crypto.randomUUID(),timer=setTimeout(()=>{ch.close();reject(Error('owner timeout'));},2500);
 ch.onmessage=({data})=>{if(data.ack!==request)return;clearTimeout(timer);ch.close();data.error?reject(Error(data.error)):resolve(data.status);};ch.postMessage({request,op,...extra});}),{op,extra});
async function tick(p,ms){for(let left=ms;left>0;left-=100){await command(p,'tick',{ms:Math.min(left,100)});await wait(18);}}
async function read(p){return p.evaluate(()=>({map:document.querySelector('ms-scene-view')?._data.mapId,
 npc:[...document.querySelectorAll('ms-npc')].map(e=>({id:e._data.templateId,key:e._data.presentation.bodyKey,name:e._data.namePlan,state:e._state,flip:e._data.bodyClip.flipX,screen:!!e._data.screenPlan,
 ready:e.getAttribute('data-render-state'),painted:Object.fromEntries(Object.entries(e._layers).map(([k,c])=>[k,{hidden:c.hidden,w:c.width,h:c.height}]))})),
 player:document.querySelector('ms-avatar,ms-morph')?.getAttribute('action'),errors:window.__loomrealmPwa?.failure}));}
async function step(name,fn){const row={name};report.steps.push(row);try{row.evidence=await fn();row.status='passed';}catch(e){row.status='failed';row.error=e.stack;throw e;}finally{await save();console.log(name,row.status);}}
let context,page;const errors=[];
async function open(){context=await browser.newContext({viewport:{width:1000,height:700}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+prefix);await ready(page);
 assert.ok(await page.evaluate(id=>navigator.serviceWorker.controller&&Object.keys(localStorage).some(k=>k.endsWith(id)),pkg.bundleId));}
async function portal(to){await page.keyboard.press('ArrowUp');await page.waitForFunction(to=>document.querySelector('ms-scene-view')?._data.mapId===to,to,{timeout:20000});await ready(page);}
try{
 if(!process.argv.includes('--ring-only')){
 route=ids.slice(0,2);await open();
 await step('demo four authored semantics through accepted business ticks',async()=>{const seen=[];for(let i=0;i<4;i++){const s=await read(page),d=s.npc.find(n=>n.id==='2071000');assert.equal(d.state.markerSemantic,['available','in-progress','ready','none'][i]);seen.push({semantic:d.state.markerSemantic,phase:d.state.markerPhaseMs});await page.screenshot({path:join(out,'demo-'+i+'.png')});if(i<3)await tick(page,6000);}return seen;});
 await step('trusted display override, explicit none and use-config reset',async()=>{const values=[['ready'],[],'use-config'],seen=[];for(const value of values){await command(page,'batch',{value});await tick(page,20);const s=await read(page);seen.push(s.npc.find(n=>n.id==='2071000').state.markerSemantic);}assert.deepEqual(seen,['ready','none','none']);return seen;});
 await step('real Controls Portal A-B-A restores paused NPC phase with fresh body identity',async()=>{const before=await read(page),n=before.npc.find(n=>n.id==='2071000');await portal(ids[1]);await tick(page,200);await portal(ids[0]);const after=await read(page),d=after.npc.find(n=>n.id==='2071000');assert.equal(d.state.bodyPhaseMs,n.state.bodyPhaseMs);assert.equal(d.state.markerPhaseMs,n.state.markerPhaseMs);assert.notEqual(d.key,n.key);return {before:n,after:d,cache:(await command(page,'status')).cached};});
 await step('actual clicks and C X V have no NPC display input or interaction UI',async()=>{const before=(await command(page,'status')).npc.state.displayRevision;const e=page.locator('ms-npc').filter({has:page.locator('never-matches')});
 const point=await page.evaluate(()=>{const e=[...document.querySelectorAll('ms-npc')].find(e=>e._data.templateId==='2071000'),r=e._layers.body.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});await page.mouse.click(point.x,point.y);
 for(const key of ['KeyC','KeyX','KeyV']){await page.keyboard.press(key);await tick(page,400);}assert.equal((await command(page,'status')).npc.state.displayRevision,before);assert.equal(await page.locator('dialog,[role=dialog]').count(),0);return {displayRevision:before,keys:['click','C','X','V'],after:await read(page)};});
 await step('installed resource rejection and real Retry preserve current NPC phases',async()=>{const n=(await read(page)).npc.find(n=>n.id==='2071000');const limit=await page.evaluate(()=>{const f=document.querySelector('ms-viewport-frame'),s=f.getRenderResourceService(),v=s.config.maxDecodedBytes;s.configure({maxDecodedBytes:1});f._preparation.schedule();return v;});await page.waitForFunction(()=>document.querySelector('ms-viewport-frame').diagnostics().preparation.state==='error');await page.evaluate(limit=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:limit}),limit);await page.getByRole('button',{name:'Retry',exact:true}).click();await ready(page);const after=(await read(page)).npc.find(n=>n.id==='2071000');assert.equal(after.state.bodyPhaseMs,n.state.bodyPhaseMs);return {before:n.state,after:after.state};});
 await context.close();
 }
 route=ids;await open();
 await step('six-map real Portal ring: special NPCs, four TVs, hidden/float/names and cache eviction',async()=>{const rows=[];for(let i=0;i<ids.length;i++){const initial=await read(page);await tick(page,2000);const s=await read(page),p=plans.find(p=>p.mapId===s.map);assert.equal(s.npc.length,p.placements.filter(p=>!p.hidden).length);assert.ok(s.npc.every(n=>n.ready==='ready'));assert.ok(s.npc.some(n=>n.id===tids[i]));const selected=s.npc.find(n=>n.id===tids[i]);assert.ok(selected.painted.body.w>0);for(const n of s.npc.filter(n=>n.screen)){assert.ok(n.painted.media.w>0&&n.painted.banner.w>0);assert.equal(n.name.sourceName,null);assert.notEqual(n.state.mediaFrame,initial.npc.find(x=>x.id===n.id).state.mediaFrame);}if(s.map==='200000300')assert.ok(!s.npc.some(n=>n.id==='2012023'));await page.screenshot({path:join(out,s.map+'.png')});rows.push(s);await portal(ids[(i+1)%ids.length]);}const status=await command(page,'status');assert.equal(status.cached.length,3);assert.equal(status.npc.cacheResult,'absent');assert.equal(status.npc.state.demoPhaseMs,0);return {maps:rows,afterEviction:status};});
 assert.deepEqual(errors,[]);report.status='CLOSED';
}catch(e){report.status='OPEN';report.error=e.stack;if(page){report.failure=await page.evaluate(()=>({failure:window.__loomrealmPwa?.failure,text:document.body.innerText,diag:document.querySelector('ms-viewport-frame')?.diagnostics()})).catch(()=>null);await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});}process.exitCode=1;}
finally{report.errors=errors;report.endedAt=new Date().toISOString();await save();await context?.close();await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
