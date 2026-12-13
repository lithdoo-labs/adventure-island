// CR-01 formal PWA representative acceptance. One shared 600-second budget; preserve failures.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setup,ready,canonical} from './mob-pwa-shared.mjs';
import {playerInPortalTriggerBox} from '../systems/adventure-map/portal/logic/portal-trigger.mjs';
const dir=process.env.DR07_EVIDENCE_DIR,startedAt=process.env.DR07_STARTED_AT;
assert.ok(/^dist\/m84-cr01-dr07-[a-z0-9-]+$/.test(dir)&&Number.isFinite(Date.parse(startedAt)));
await fs.mkdir(dir);
const report={startedAt,deadline:new Date(Date.parse(startedAt)+600000).toISOString(),budgetSeconds:600,stopOnFirstFailure:false,steps:[],navigations:[]};
let page,plans;const cleanups=[];
const save=()=>fs.writeFile(`${dir}/run.json`,JSON.stringify(report,null,2)+'\n');
const admission=async()=>{await ready(page);await page.waitForFunction(()=>mobDiag()?.presentation?.accepted&&mobDiag().presentation.state==='ready',null,{timeout:20000});};
async function snap(){return page&&!page.isClosed()?page.evaluate(()=>({player:dr07Player(),arrivals:mobEvidence.arrivalCount,diag:mobDiag(),feedback:dr07,poses:mobPose()})):null;}
async function step(name,fn){const row={name,startedAt:new Date().toISOString()};report.steps.push(row);if(Date.now()>Date.parse(report.deadline)-90000){row.status='budget-skipped';await save();return false;}try{row.evidence=await fn();row.status='passed';return true;}catch(e){row.status='failed';row.error={message:e.message,stack:e.stack};try{row.failure=await snap();if(page&&!page.isClosed())await page.screenshot({path:`${dir}/failure-${report.steps.length}.png`,timeout:5000});}catch(c){row.captureError=c.message;}return false;}finally{row.endedAt=new Date().toISOString();await save();}}
async function bodyReady(){await page.waitForFunction(()=>['stand','walk'].includes(document.querySelector('ms-morph')?.getAttribute('action')),null,{timeout:10000});await admission();}
async function morph(){if(!await page.locator('ms-morph').count()){await page.keyboard.press('KeyC');await bodyReady();}}
let lastCastAt=0;
async function castX(targetKey,lethal){
 await morph();await bodyReady();
 const wait=4300-(Date.now()-lastCastAt);if(wait>0)await new Promise(r=>setTimeout(r,wait));
 const aim=await snap(),target=aim.poses.find(p=>p.key===targetKey);assert.ok(target,'target present before cast');
 const facing=target.x>aim.player.worldX?'right':'left';
 if(aim.player.facing!==facing)await page.keyboard.press(facing==='right'?'ArrowRight':'ArrowLeft',{delay:30});
 await bodyReady();
 const before=await snap();assert.equal(before.player.facing,facing);report.pendingCastBefore=before;await save();await page.keyboard.press('KeyX');
 await page.waitForFunction(n=>dr07.casts.length>n,before.feedback.casts.length,{timeout:6000});lastCastAt=Date.now();
 await page.waitForFunction(()=>Number(document.querySelector('ms-morph')?.getAttribute('elapsed-ms'))>=1700,null,{timeout:7000});
 const early=await snap();assert.ok(!early.feedback.deaths.some(d=>d.key===targetKey),'target alive before final X node');
 await bodyReady();const after=await snap(),numbers=after.feedback.numbers.slice(before.feedback.numbers.length);
 assert.ok(numbers.some(n=>n.amount>0),'cast has a positive node');
 assert.equal(after.feedback.deaths.some(d=>d.key===targetKey),lethal,'death only after third successful skill');
 const cast=after.feedback.casts.at(-1),death=after.feedback.deaths.find(d=>d.key===targetKey);
 if(lethal){assert.ok(death.time-cast.time>=1700,'death follows final business node');assert.ok(after.feedback.removed.some(r=>r.key===targetKey&&r.leaseNull&&r.width===0),'death retirement frees surface');}
 return {before,early,after,numbers,targetKey,cast,death};
}
async function portal(){
 const state=await page.evaluate(()=>({mapId:document.querySelector('ms-scene-view')._data.mapId,player:dr07Player(),arrivals:mobEvidence.arrivalCount}));
 const plan=plans.find(p=>p.mapId===state.mapId),entry=plan.portalLogicalIndex.entries[0];
 const trace=[state.player];
 // Walk normally on the platform; never teleport or mutate Runtime state.
 for(let i=0;i<80&&!playerInPortalTriggerBox(trace.at(-1),entry);i++){
  const pos=trace.at(-1);assert.ok(Math.abs(pos.worldY-entry.y)<=50,`Portal vertical miss: player=${JSON.stringify(pos)} portal=${JSON.stringify(entry)}`);
  const key=pos.worldX<entry.x?'ArrowRight':'ArrowLeft';await page.keyboard.down(key);await new Promise(r=>setTimeout(r,60));await page.keyboard.up(key);trace.push(await page.evaluate(()=>dr07Player()));
 }
 const confirmed=await page.evaluate(()=>dr07Player());assert.ok(playerInPortalTriggerBox(confirmed,entry),'confirmed player inside Portal trigger before Up');
 const checkpoint={mapId:state.mapId,entry,trace,confirmed,inside:true,arrivalsBefore:state.arrivals};report.portalChecks??=[];report.portalChecks.push(checkpoint);await save();
 await page.keyboard.press('ArrowUp',{delay:50});await page.waitForFunction(n=>mobEvidence.arrivalCount===n,state.arrivals+1,{timeout:15000});await admission();checkpoint.after=await page.evaluate(()=>({player:dr07Player(),mapId:document.querySelector('ms-scene-view')._data.mapId,arrivals:mobEvidence.arrivalCount}));return checkpoint;
}
async function observe(p) {
 page=p;
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())report.navigations.push({url:frame.url(),at:new Date().toISOString()});});
 await page.addInitScript(()=>{
  const count=Number(sessionStorage.getItem('dr07-observer-installs')??0)+1;sessionStorage.setItem('dr07-observer-installs',String(count));
  window.dr07={numbers:[],effects:[],deaths:[],removed:[]};window.dr07Seen=new Set();window.dr07Bodies=new Map();
  window.dr07Player=()=>{const b=document.querySelector('ms-morph,ms-avatar');let h=b;while(h&&!h.hasAttribute('world-x'))h=h.parentElement;return h?{worldX:Number(h.getAttribute('world-x')),worldY:Number(h.getAttribute('world-y')),action:b.getAttribute('action'),facing:b.getAttribute('facing')}:null;};dr07.casts=[];dr07.players=[];dr07.incoming=[];dr07.mobSamples={};dr07.installs=count;dr07.timeOrigin=performance.timeOrigin;dr07.samples=[];
  const scan=()=>{const p=dr07Player();const body=document.querySelector("ms-morph"), act=body?.getAttribute("action");if(["demolition","snatch"].includes(act)&&dr07.lastAction!==act)dr07.casts.push({action:act,time:performance.now(),age:Number(body.getAttribute("elapsed-ms"))});dr07.lastAction=act;const last=dr07.players.at(-1);if(p&&dr07.players.length<3000&&(!last||last.worldX!==p.worldX||last.worldY!==p.worldY||last.action!==p.action))dr07.players.push({...p,time:performance.now()});
   for(const n of document.querySelectorAll('ms-damage-number')) {
    const d=n._data, keys=d?.glyphs?.map(g=>g.resource.key)??[];
    const id=d?.presentation?.eventId;if(keys.some(k=>k.includes('NoViolet'))&&!dr07Seen.has('incoming'+id)){dr07Seen.add('incoming'+id);dr07.incoming.push({id,keys,player:dr07Player(),time:performance.now()});}
    if(keys.some(k=>k.includes('NoRed'))&&n.getAttribute('data-render-state')==='ready'&&!dr07Seen.has('n'+id)) {dr07Seen.add('n'+id);dr07.numbers.push({id,keys,amount:keys.some(k=>/miss/i.test(k))?0:Number(keys.map(k=>k.split('/').at(-1).replace(/\.png$/,'')).join('')),x:n.getAttribute('world-x'),y:n.getAttribute('world-y'),rank:n.getAttribute('stack-rank'),time:performance.now()});}
   }
   for(const e of document.querySelectorAll('ms-effect')) {const key=e._data?.presentation?.effectKey;if(key?.startsWith('attack:')&&!dr07Seen.has(key)&&e.getAttribute('data-render-state')==='ready'){dr07Seen.add(key);dr07.effects.push({key,time:performance.now()});}}
   for(const m of document.querySelectorAll('ms-mob')) {const key=m._data?.presentation?.bodyKey;if(!key)continue;dr07Bodies.set(key,m);const action=m.getAttribute('action'),x=Number(m.parentElement.getAttribute('world-x'));const samples=dr07.mobSamples[key]??=[];if(samples.length<600){const last=samples.at(-1);if(!last||last.action!==action||last.x!==x)samples.push({action,x,time:performance.now()});}if(key==='mob:e0:v1:body'&&dr07.samples.length<2000){const last=dr07.samples.at(-1);if(!last||last.x!==x||last.action!==action)dr07.samples.push({x,action,time:performance.now()});}if(action?.startsWith('die')&&!dr07Seen.has('d'+key)){dr07Seen.add('d'+key);dr07.deaths.push({key,time:performance.now(),x,casterAction:document.querySelector("ms-morph")?.getAttribute("action"),casterAgeMs:Number(document.querySelector("ms-morph")?.getAttribute("elapsed-ms"))});}}
   for(const [key,m] of dr07Bodies) if(!m.isConnected&&!dr07Seen.has('r'+key)){dr07Seen.add('r'+key);dr07.removed.push({key,leaseNull:m._lease==null,width:m._canvas?.width,height:m._canvas?.height});}
  }; new MutationObserver(scan).observe(document,{subtree:true,childList:true,attributes:true});scan();
 });
}
try{
 const valid=await step('CR01 DR06 payload and staging identity',async()=>{
  const bytes=await fs.readFile('dist/m84-cr01-dr06/installation-bundle.json');const sha=createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha,'14b53840b08924053cbf56a7980ee8375ffe8fed1c507ec58b27e3357c762853');
  const {bundleId,...payload}=canonical;assert.deepEqual(payload,JSON.parse(bytes));report.canonicalBundleId=bundleId;report.payloadSha256=sha;
  return {bundleId,sha,bytes:bytes.length};
 });
 let initialized=false,first=false,returned=false,second=false,dead=false,targetKey;
 if(valid)initialized=await step('Service Worker reload and safe entry',async()=>{
  const s=await setup({after:f=>cleanups.push(f)},{ids:['200030000','200000000'],entryPosition:{x:-800,y:-265},viewport:{width:1280,height:720},beforeNavigate:observe});plans=s.plans;await admission();
  report.fixtureBundleId=s.bundleId;report.fixtureChanges='entry/Portal ring/bootstrap/startup cache only; original executable, terrain, mob plans, images, RNG';
  const state=await snap();assert.ok(state.feedback.installs>=2);report.initialCount=state.poses.length;targetKey=state.poses[0].key;return state;
 });
 if(initialized){
  first=await step('First complete X: eight results count as one skill; target survives',async()=>{const e=await castX(targetKey,false);assert.equal(e.numbers.length,8);await page.screenshot({path:`${dir}/first-x-alive.png`});return e;});
  returned=await step('Portal roundtrip restores injured survivor',async()=>{assert.ok(first);const before=await snap(),outbound=await portal(),back=await portal(),after=await snap();assert.equal(after.poses.length,report.initialCount);assert.equal(after.feedback.numbers.length,before.feedback.numbers.length);targetKey=after.poses[0].key;return {before,outbound,back,after,targetKey};});
  second=await step('Second complete X after return remains alive',async()=>{assert.ok(returned);return castX(targetKey,false);});
  dead=await step('Third successful skill uses V after two complete X casts and retires the cached target',async()=>{
   assert.ok(second);const injuredExit=await portal(),injuredReturn=await portal();targetKey=(await snap()).poses[0].key;
   await morph();const aim=await snap();if(aim.player.facing!=='right')await page.keyboard.press('ArrowRight',{delay:30});await bodyReady();
   const before=await snap();assert.equal(before.player.facing,'right');assert.ok(!before.feedback.deaths.some(d=>d.key===targetKey));await page.keyboard.press('KeyV');
   await page.waitForFunction(k=>dr07.deaths.some(d=>d.key===k),targetKey,{timeout:8000});
   await page.waitForFunction(k=>dr07.removed.some(r=>r.key===k&&r.leaseNull&&r.width===0),targetKey,{timeout:6000});await bodyReady();
   const after=await snap(),death=after.feedback.deaths.find(d=>d.key===targetKey);assert.equal(death.casterAction,'snatch');assert.equal(death.casterAgeMs,280);
   assert.equal(after.poses.length,report.initialCount-1);await page.screenshot({path:`${dir}/third-skill-retired.png`});
   return {injuredExit,injuredReturn,before,after,targetKey,death,numbers:after.feedback.numbers.slice(before.feedback.numbers.length)};
  });
  await step('Portal roundtrip preserves retired casualty',async()=>{assert.ok(dead);const outbound=await portal(),back=await portal(),state=await snap();assert.equal(state.poses.length,report.initialCount-1);assert.equal(await page.locator('ms-damage-number').count(),0);return {outbound,back,state};});
  await step('RESOURCE_LIMIT and real Retry preserve casualty without new outgoing events',async()=>{
   assert.ok(dead);const before=await snap(),count=before.poses.length;
   await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');window.dr07Budget=v.getRenderResourceService().config.maxDecodedBytes;v.getRenderResourceService().configure({maxDecodedBytes:1});v._preparation.schedule();});
   try{await page.waitForFunction(()=>mobDiag().preparation.state==='error',null,{timeout:15000});const rejected=await snap();assert.match(rejected.diag.preparation.error,/RESOURCE_LIMIT/);assert.equal(rejected.diag.preparation.retained,0);
    await page.evaluate(()=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:dr07Budget}));await page.getByRole('button',{name:'Retry',exact:true}).click();await admission();const after=await snap();
    assert.equal(after.poses.length,count);assert.equal(after.feedback.numbers.length,before.feedback.numbers.length);assert.ok(after.diag.presentation.attempt>before.diag.presentation.attempt);await page.screenshot({path:`${dir}/retry-recovered.png`});return {before,rejected,after};
   }finally{await page.evaluate(()=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:dr07Budget}));}
  });
 }
 if(valid&&!process.env.DR07_REUSE_V)await step('V representative: natural MISS and positive targets survive their first skill',async()=>{
  const s=await setup({after:f=>cleanups.push(f)},{ids:['200080500'],entryPosition:{x:-55,y:-377},viewport:{width:1280,height:720},beforeNavigate:observe});plans=s.plans;await admission();await morph();const before=await snap();await page.keyboard.press('KeyV');
  await page.waitForFunction(()=>dr07.numbers.length>=2,null,{timeout:10000});await bodyReady();const after=await snap();
  assert.equal(after.feedback.numbers[0].amount,102);assert.equal(after.feedback.numbers[1].amount,0);assert.equal(after.feedback.deaths.length,0);assert.equal(after.poses.length,before.poses.length);
  await page.screenshot({path:`${dir}/v-miss-positive.png`});return {fixtureBundleId:s.bundleId,before,after};
 });

 if(valid&&process.env.DR07_REUSE_V)await step('Reuse CR01 V representative from the same package',async()=>{
  const prior=JSON.parse(await fs.readFile(process.env.DR07_REUSE_V));assert.equal(prior.payloadSha256,report.payloadSha256);
  const v=prior.steps.find(s=>s.name.startsWith('V representative:'));assert.equal(v.status,'passed');
  return {source:process.env.DR07_REUSE_V,step:v.name,fixtureBundleId:v.evidence.fixtureBundleId};
 });

}finally{
 for(const cleanup of cleanups.reverse())try{await cleanup();}catch(e){report.cleanupErrors??=[];report.cleanupErrors.push(e.message);}
 report.status=report.steps.every(s=>s.status==='passed')&&!report.cleanupErrors?'passed':'partial';report.finishedAt=new Date().toISOString();report.elapsedSeconds=(Date.now()-Date.parse(startedAt))/1000;await save();console.log(JSON.stringify({status:report.status,steps:report.steps.map(s=>({name:s.name,status:s.status,error:s.error?.message})),elapsedSeconds:report.elapsedSeconds}));
}
