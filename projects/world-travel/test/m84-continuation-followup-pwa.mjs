// DR07 attempt 3: bounded independent paths; failures retain evidence and continue.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setup,ready} from './mob-pwa-shared.mjs';
import {playerInPortalTriggerBox} from '../systems/adventure-map/portal/logic/portal-trigger.mjs';
const diagnosticOnly=process.env.DR07_DIAGNOSTIC_ONLY==='1';
const dir=process.env.DR07_EVIDENCE_DIR??(diagnosticOnly?'dist/m84-dr07-attempt03-diagnostic':'dist/m84-dr07-attempt03-followup'),startedAt=process.env.DR07_STARTED_AT??'2026-12-05T16:02:17Z';
await fs.mkdir(dir);
const previous=JSON.parse(await fs.readFile('dist/m84-dr07/run.json'));
const report={attempt:3,startedAt,deadline:new Date(Date.parse(startedAt)+600000).toISOString(),budgetSeconds:600,stopOnFirstFailure:false,steps:[],navigations:[],staging:previous.staging,payloadSha256:previous.payloadSha256,reusedXEvidence:'design/references/M8.4-DR07-ATTEMPT02.json'};
let page,plans;const cleanups=[];
const save=()=>fs.writeFile(`${dir}/run.json`,JSON.stringify(report,null,2)+'\n');
const admission=async()=>{await ready(page);await page.waitForFunction(()=>mobDiag()?.presentation?.accepted&&mobDiag().presentation.state==='ready',null,{timeout:20000});};
async function snap(){return page&&!page.isClosed()?page.evaluate(()=>({player:window.dr07Player?.(),arrivals:window.mobEvidence?.arrivalCount,diag:window.mobDiag?.(),feedback:window.dr07,poses:window.mobPose?.()})):null;}
async function step(name,fn){const row={name,startedAt:new Date().toISOString()};report.steps.push(row);if(Date.now()>Date.parse(report.deadline)-90000){row.status='budget-skipped';await save();return false;}try{row.evidence=await fn();row.status='passed';return true;}catch(e){row.status='failed';row.error={message:e.message,stack:e.stack};try{row.failure=await snap();if(page&&!page.isClosed())await page.screenshot({path:`${dir}/failure-${report.steps.length}.png`,timeout:5000});}catch(c){row.captureError=c.message;}return false;}finally{row.endedAt=new Date().toISOString();await save();}}
async function bodyReady(){await page.waitForFunction(()=>['stand','walk'].includes(document.querySelector('ms-morph')?.getAttribute('action')),null,{timeout:10000});await admission();}
async function morph(){if(!await page.locator('ms-morph').count()){await page.keyboard.press('KeyC');await bodyReady();}}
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
  window.dr07Player=()=>{const b=document.querySelector('ms-morph,ms-avatar');let h=b;while(h&&!h.hasAttribute('world-x'))h=h.parentElement;return h?{worldX:Number(h.getAttribute('world-x')),worldY:Number(h.getAttribute('world-y')),action:b.getAttribute('action'),facing:b.getAttribute('facing')}:null;};dr07.players=[];dr07.incoming=[];dr07.mobSamples={};dr07.installs=count;dr07.timeOrigin=performance.timeOrigin;dr07.samples=[];
  const scan=()=>{const p=dr07Player();const last=dr07.players.at(-1);if(p&&dr07.players.length<3000&&(!last||last.worldX!==p.worldX||last.worldY!==p.worldY||last.action!==p.action))dr07.players.push({...p,time:performance.now()});
   for(const n of document.querySelectorAll('ms-damage-number')) {
    const d=n._data, keys=d?.glyphs?.map(g=>g.resource.key)??[];
    const id=d?.presentation?.eventId;if(keys.some(k=>k.includes('NoViolet'))&&!dr07Seen.has('incoming'+id)){dr07Seen.add('incoming'+id);dr07.incoming.push({id,keys,player:dr07Player(),time:performance.now()});}
    if(keys.some(k=>k.includes('NoRed'))&&n.getAttribute('data-render-state')==='ready'&&!dr07Seen.has('n'+id)) {dr07Seen.add('n'+id);dr07.numbers.push({id,keys,amount:keys.some(k=>/miss/i.test(k))?0:Number(keys.map(k=>k.split('/').at(-1).replace(/\.png$/,'')).join('')),x:n.getAttribute('world-x'),y:n.getAttribute('world-y'),rank:n.getAttribute('stack-rank'),time:performance.now()});}
   }
   for(const e of document.querySelectorAll('ms-effect')) {const key=e._data?.presentation?.effectKey;if(key?.startsWith('attack:')&&!dr07Seen.has(key)&&e.getAttribute('data-render-state')==='ready'){dr07Seen.add(key);dr07.effects.push({key,time:performance.now()});}}
   for(const m of document.querySelectorAll('ms-mob')) {const key=m._data?.presentation?.bodyKey;if(!key)continue;dr07Bodies.set(key,m);const action=m.getAttribute('action'),x=Number(m.parentElement.getAttribute('world-x'));const samples=dr07.mobSamples[key]??=[];if(samples.length<600){const last=samples.at(-1);if(!last||last.action!==action||last.x!==x)samples.push({action,x,time:performance.now()});}if(key==='mob:e0:v1:body'&&dr07.samples.length<2000){const last=dr07.samples.at(-1);if(!last||last.x!==x||last.action!==action)dr07.samples.push({x,action,time:performance.now()});}if(action?.startsWith('die')&&!dr07Seen.has('d'+key)){dr07Seen.add('d'+key);dr07.deaths.push({key,time:performance.now(),x});}}
   for(const [key,m] of dr07Bodies) if(!m.isConnected&&!dr07Seen.has('r'+key)){dr07Seen.add('r'+key);dr07.removed.push({key,leaseNull:m._lease==null,width:m._canvas?.width,height:m._canvas?.height});}
  }; new MutationObserver(scan).observe(document,{subtree:true,childList:true,attributes:true});scan();
 });
}
try{
 await step('Diagnose original Portal position after combat',async()=>{const s=await setup({after:f=>cleanups.push(f)},{ids:['200030000','200000000'],entryPosition:{x:-740,y:-265},viewport:{width:1280,height:720},beforeNavigate:observe});plans=s.plans;await admission();const before=await snap();await morph();await page.keyboard.press('KeyX');await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('action')==='demolition',null,{timeout:10000});await bodyReady();const after=await snap(),entry=plans[0].portalLogicalIndex.entries[0];const inside=playerInPortalTriggerBox(after.player,entry);await page.screenshot({path:`${dir}/original-position.png`});return {before,after,entry,insideAfterCombat:inside,scope:'position/contact diagnosis only; prior X acceptance evidence reused'};});
 if(!diagnosticOnly)await step('V legal narrow-map entry, natural MISS and recoil',async()=>{
  const s=await setup({after:f=>cleanups.push(f)},{ids:['200080500'],entryPosition:{x:-55,y:-377},viewport:{width:1280,height:720},beforeNavigate:observe});plans=s.plans;report.fixtureBundleId=s.bundleId;await admission();await morph();const before=await snap();await page.keyboard.press('KeyV');
  await page.waitForFunction(()=>dr07.numbers.length>=2,null,{timeout:10000});await page.screenshot({path:`${dir}/v-feedback.png`});await bodyReady();const after=await snap();assert.deepEqual(after.feedback.numbers.slice(0,2).map(n=>n.amount),[102,0]);
  const hit=after.feedback.effects.find(e=>e.key.endsWith(':hit'));assert.ok(hit,'positive target Hit painted');const match=hit.key.match(/200080500:(\d+):hit$/);assert.ok(match,'target placement identified');const key=`mob:e0:v${Number(match[1])+1}:body`,samples=after.feedback.mobSamples[key].filter(p=>p.action==='hit1');assert.ok(samples.length>1&&samples.some(p=>p.x!==samples[0].x),'V >100 recoil during hit1');return {before,after,positiveTargetBody:key,recoilSamples:samples};
 });
}finally{
 for(const cleanup of cleanups.reverse()){try{await cleanup();}catch(e){report.cleanupErrors??=[];report.cleanupErrors.push(e.message);}}
 report.status=report.steps.every(s=>s.status==='passed')&&!report.cleanupErrors?'passed':'partial';report.finishedAt=new Date().toISOString();report.elapsedSeconds=(Date.now()-Date.parse(startedAt))/1000;await save();console.log(JSON.stringify({status:report.status,steps:report.steps.map(s=>({name:s.name,status:s.status,error:s.error?.message})),elapsedSeconds:report.elapsedSeconds}));
}
