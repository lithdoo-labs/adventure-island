/** Decode two simultaneous sets of real render leases in Chromium. */
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {contentVersionOf} from '../../../../src/content/identity/hash.mjs';
import {MOB_RENDER_LIMITS} from '../../../../src/presentation/components/ms-mob/src/limits.mjs';

export async function verifyDeepBrowser(root,plans) {
  const {chromium}=createRequire(new URL('../../../../frameworks/loom-realm/package.json',import.meta.url))('playwright');
  const bundle=await build({entryPoints:['../../src/presentation/resources/render-resource-service.mjs'],
    bundle:true,write:false,platform:'browser',format:'iife',globalName:'cache'});
  const browser=await chromium.launch({headless:true});
  try {
    // Some components concatenate explicit file lists instead of bundling imports.
    // Load them on isolated pages so registrations cannot hide a stale script.
    for (const [component,tag] of [['ms-field','ms-scene-view'],['ms-mob','ms-mob'],['ms-skill-visual','ms-effect']]) {
      const isolated=await browser.newPage();
      const errors=[];
      isolated.on('pageerror',e=>errors.push(e.message));
      await isolated.addScriptTag({path:join('../../src/presentation/components',component,'browser',component+'.browser.js')});
      const registered=await isolated.evaluate(name=>!!customElements.get(name),tag);
      assert.deepEqual(errors,[],component+' initialization: '+errors.join(', '));
      assert.ok(registered,component+' missing '+tag);
      if (component==='ms-mob') {
        const states=await isolated.evaluate(items=>items.map(data=>{
          const element=document.createElement('ms-mob');
          element.receiveRenderData(data);
          return element.getAttribute('data-render-state');
        }),plans.map(p=>p.data));
        assert.deepEqual(states,plans.map(()=>'loading'));
      }
      await isolated.close();
    }
    const page=await browser.newPage();
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    // Each individual map must fit ms-mob. Shared residency uses the renderer's own budget.
    const combined={id:'combined',resources:plans.flatMap(p=>p.resources)};
    for (const {id,resources} of [...plans,combined]) {
      const files={};
      for (const {resource} of resources) {
        const bytes=await readFile(join(root,'content/[FSDB]adventure/[resource]Mob',resource.key+'.png'));
        assert.equal(contentVersionOf(bytes),resource.contentVersion);
        files[resource.key]=bytes.toString('base64');
      }
      const report=await page.evaluate(async ({files,resources,maxDecodedBytes})=>{
        const service=new cache.RenderResourceService({
          async resource(db,ns,key,contentVersion) {
            return {mime:'image/png',contentVersion,bytes:Uint8Array.from(atob(files[key]),c=>c.charCodeAt(0))};
          },
        },maxDecodedBytes ? {maxDecodedBytes} : {});
        const acquire=()=>resources.map(({resource,width,height})=>service.acquire(resource,{width,height}));
        const first=acquire(), second=acquire();
        const bitmaps=await Promise.all([...first,...second].map(lease=>lease.ready));
        const shared=first.every((_,i)=>bitmaps[i]===bitmaps[i+first.length]);
        const {bytes,decodes}=service.diagnostics();
        first.forEach(lease=>lease.release());
        const again=acquire();
        await Promise.all(again.map(l=>l.ready));
        const warm=service.diagnostics().decodes;
        [...second,...again].forEach(lease=>lease.release());
        service.configure({idleTtlMs:0});
        return {shared,bytes,decodes,warm,remaining:service.diagnostics().bytes};
      },{files,resources,maxDecodedBytes:id===combined.id ? null : MOB_RENDER_LIMITS.maxDecodedBytes});
      assert.deepEqual(report,{shared:true,bytes:resources.reduce((n,f)=>n+4*f.width*f.height,0),
        decodes:resources.length,warm:resources.length,remaining:0});
      console.log('Chromium',id,report);
    }
  } finally {await browser.close();}
}
