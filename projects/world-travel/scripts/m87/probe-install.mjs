import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile,readdir,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const {chromium}=createRequire(resolve('../../frameworks/loom-realm/apps/pwa/package.json'))('playwright');
const directory=resolve(process.argv[2]??'.work/m87-dr07/final-v1'),staging=join(directory,'staging'),installation=JSON.parse(await readFile(join(directory,'installation.json')));
const bytes=await readFile(join(staging,'installation-bundle.json')),sha=b=>createHash('sha256').update(b).digest('hex');assert.equal(sha(bytes),installation.sha256);
const payload=JSON.parse(bytes),files=new Set(await readdir(staging)),prefix='/pwa/adventure-island/';
const server=createServer((req,res)=>{const path=new URL(req.url,'http://localhost').pathname,name=path===prefix?'index.html':path.slice(prefix.length);
  if(!path.startsWith(prefix)||!files.has(name)){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':'application/json'});createReadStream(join(staging,name)).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
  browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1000,height:700}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  await page.waitForFunction(id=>window.__loomrealmPwa?.failure||(navigator.serviceWorker.controller&&document.querySelector('ms-viewport-frame')&&Object.keys(localStorage).some(k=>k.endsWith(id))),payload.bundleId,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__loomrealmPwa?.failure),null);
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().preparation.state==='ready'||window.__loomrealmPwa?.failure,null,{timeout:60000});
  const report=await page.evaluate(async id=>{
    const installationId=localStorage.getItem(Object.keys(localStorage).find(k=>k.endsWith(id)));
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('loomrealm-pwa-installations-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const record=await new Promise((resolve,reject)=>{const r=db.transaction('installations').objectStore('installations').get(installationId);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});db.close();
    const frame=document.querySelector('ms-viewport-frame'),npcs=[...document.querySelectorAll('ms-npc')],demo=npcs.find(e=>e._data.templateId==='2071000');
    return {state:record.state,contentIndex:record.contentIndex,executables:record.executableIndex.length,preparation:frame.diagnostics().preparation,
      npcCount:npcs.length,npcReady:npcs.every(e=>e.getAttribute('data-render-state')==='ready'),demo:demo?{name:demo._data.namePlan,visual:demo._state}:null,
      resources:frame.diagnostics({includeResources:true}).resources,font:demo?._fontOwner.diagnostics()};
  },payload.bundleId);
  assert.equal(report.state,'complete');assert.equal(report.contentIndex.length,payload.content.length+1);assert.equal(report.executables,2);
  assert.equal(report.npcCount,32);assert.equal(report.npcReady,true);assert.ok(report.demo);assert.equal(report.preparation.state,'ready');assert.equal(errors.length,0,JSON.stringify(errors));
  const index=new Map(report.contentIndex.map(e=>[e.namespace+'/'+(Array.isArray(e.key)?e.key.join('/'):e.key),e]));
  for(const e of payload.content){const observed=index.get(e.namespace+'/'+e.key);assert.ok(observed,e.namespace+'/'+e.key);
    assert.equal(observed.contentVersion,'sha256:'+sha(Buffer.from(e.body,'base64')),e.namespace+'/'+e.key);}
  const targets=payload.content.filter(e=>e.namespace==='struct.AdventureNpcMapPlan').map(e=>JSON.parse(Buffer.from(e.body,'base64'))).map(p=>({mapId:p.mapId,planStamp:p.compatibilityStamp}));
  const fontPreparation=await page.evaluate(async targets=>{
    const frame=document.querySelector('ms-viewport-frame'),source=frame._npcSource,rows=[];let epoch=source.sceneEpoch+1;
    for(const t of targets){if(t.planStamp===source.planStamp){rows.push({mapId:t.mapId,kind:'active-ready'});continue;}
      frame.receiveRenderData({presentation:frame._binding,npcSource:source,npcPreparation:{token:'dr07-font-'+epoch,planStamp:t.planStamp,sceneEpoch:epoch++}});
      const task=frame._npcTarget;if(!task)throw Error('missing installed NPC preparation task');await task.ready;
      rows.push({mapId:t.mapId,kind:'target-prepared'});frame.receiveRenderData({presentation:frame._binding,npcSource:source,npcPreparation:null});
    }
    return {maps:rows.length,rows,font:document.querySelector('ms-npc')._fontOwner.diagnostics(),resources:frame.getRenderResourceService().diagnostics()};
  },targets);assert.equal(fontPreparation.maps,122);
  const {contentIndex,...result}=report;const proof={...result,browserVersion:browser.version(),bundleId:payload.bundleId,sha256:installation.sha256,
    contentCount:payload.content.length,contentIndexEntries:contentIndex.length,allContentVersionsMatched:true,fontPreparation,errors};
  await page.screenshot({path:join(directory,'installed-startup.png')});await writeFile(join(directory,'installer.json'),JSON.stringify(proof,null,2)+'\n');
  console.log(JSON.stringify({state:proof.state,bundleId:proof.bundleId,sha256:proof.sha256,content:proof.contentCount,executables:proof.executables,
    versionsMatched:proof.allContentVersionsMatched,npcReady:proof.npcReady,fontPreparationMaps:fontPreparation.maps,font:fontPreparation.font,errors}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
