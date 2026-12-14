import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join,resolve } from 'node:path';

/** Exercise the generated window entry and installer on a fresh loopback origin. */
export async function probeLocalInstall(directory,bundleId) {
  const {chromium}=createRequire(resolve('../../frameworks/loom-realm/apps/pwa/package.json'))('playwright');
  const files=new Set(await readdir(directory)), prefix='/pwa/adventure-island/';
  for(const name of ['window.js','session-worker.js','service-worker.js','installation-bundle.json'])assert.ok(files.has(name),'missing '+name);
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    const name=path===prefix?'index.html':path.slice(prefix.length);
    if(!path.startsWith(prefix)||!files.has(name)){res.writeHead(404).end();return;}
    const mime=name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':'application/json';
    res.writeHead(200,{'content-type':mime});
    createReadStream(join(directory,name)).on('error',()=>res.destroy()).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch();
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+prefix);
    await page.waitForFunction(id=>(navigator.serviceWorker.controller && document.querySelector("ms-viewport-frame") && Object.keys(localStorage).some(k=>k.endsWith(id)))||window.__loomrealmPwa?.failure,bundleId,{timeout:240000});
    const failure=await page.evaluate(()=>window.__loomrealmPwa?.failure);
    if(failure)throw new Error('installation boot: '+failure);
    const result=await page.evaluate(async id=>{
      const installationId=localStorage.getItem(Object.keys(localStorage).find(k=>k.endsWith(id)));
      const database=await new Promise((resolve,reject)=>{
        const r=indexedDB.open('loomrealm-pwa-installations-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
      });
      const record=await new Promise((resolve,reject)=>{
        const r=database.transaction('installations').objectStore('installations').get(installationId);
        r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
      });
      database.close();
      return {state:record.state,contentIndexEntries:record.contentIndex.length,executables:record.executableIndex.length,
        maps:record.contentIndex.filter(e=>e.namespace==='struct.AdventureMapSimulationPlan').length,
        skillRecord:record.contentIndex.some(e=>e.namespace==='struct.AdventureMobSkillPlan' && e.key==='m86.mob-skill.v2')};
    },bundleId);
    assert.equal(result.state,'complete');assert.equal(result.maps,122);assert.ok(result.skillRecord);
    return {browserVersion:browser.version(),...result};
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
