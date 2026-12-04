import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,travel,ready} from './mob-pwa-shared.mjs';
import {auditPublishedSceneResources} from '../scripts/pwa/scene-resource-budget.mjs';
import {accountSceneCanvases} from '../scripts/pwa/scene-canvas-accounting.mjs';

test('DR-09 final PWA budgets, Canvas inventory, RESOURCE_LIMIT gate, Retry and lease return',{timeout:120000},async t=>{
  const audit=await auditPublishedSceneResources(canonical.content);
  const canvas=accountSceneCanvases(audit.plans,audit.skillPlan);
  const {page,pageErrors}=await setup(t,{ids:['230000000','200000000','230020100'],viewport:{width:1280,height:720},keepHistory:false});
  const admission=()=>page.waitForFunction(()=>{const d=mobDiag();return d.presentation?.accepted&&d.presentation.state==='ready'&&d.resources.active===0&&d.resources.queued===0;});
  const snapshot=async mapId=>{
    await ready(page);await admission();
    const state=await page.evaluate(()=>{
      const canvases=new Map(),tags=new Set();
      const add=(canvas,owner,privateStage=false)=>{if(canvas instanceof HTMLCanvasElement&&!canvases.has(canvas))canvases.set(canvas,{owner,privateStage,width:canvas.width,height:canvas.height,rgbaBytes:canvas.width*canvas.height*4});};
      const walk=(root,owner='document')=>{
        for(const element of root.querySelectorAll('*')) {
          if(element.localName.includes('-'))tags.add(element.localName);
          if(element instanceof HTMLCanvasElement)add(element,owner);
          if(element.shadowRoot)walk(element.shadowRoot,element.localName);
          add(element._stage,element.localName,true);
        }
      };
      walk(document);
      const rows=[...canvases.values()],d=mobDiag();
      const service=document.querySelector('ms-viewport-frame').getRenderResourceService();
      return {diagnostics:d,devicePixelRatio,canvases:rows,retainedRgbaBytes:rows.reduce((sum,c)=>sum+c.rgbaBytes,0),
        activeIdentities:[...service.records.values()].filter(e=>e.refs>0).map(e=>e.key).sort(),
        unregistered:[...tags].filter(tag=>!customElements.get(tag))};
    });
    assert.deepEqual(state.unregistered,[]);
    assert.equal(state.diagnostics.width,1280);assert.equal(state.diagnostics.height,720);
    assert.equal(state.diagnostics.scaleX,1);assert.equal(state.devicePixelRatio,1);
    assert.ok(state.diagnostics.resources.bytes<=audit.limits.decodedBytes);
    assert.ok(state.diagnostics.resources.reads.bytes<=audit.limits.rawCacheRetentionBytes);
    assert.ok(state.retainedRgbaBytes<=canvas.maps.find(m=>m.mapId===mapId).retainedRgbaBytes);
    return {mapId,...state};
  };
  const first=await snapshot('230000000');
  await page.keyboard.press('KeyC');
  await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready');
  const morph=await snapshot('230000000');
  assert.ok(morph.canvases.some(c=>c.owner==='ms-morph'&&c.privateStage&&c.rgbaBytes>0));
  await page.keyboard.press('KeyC');await page.waitForFunction(()=>document.querySelector('ms-avatar')?.getAttribute('data-render-state')==='ready');
  await page.waitForFunction(()=>!document.querySelector('ms-effect'));
  await travel(page,2);const second=await snapshot('200000000');
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');window.savedBudget=v.getRenderResourceService().config.maxDecodedBytes;v.getRenderResourceService().configure({maxDecodedBytes:1});v._preparation.schedule();});
  await page.waitForFunction(()=>mobDiag().preparation.state==='error'&&mobDiag().presentation.state==='error');
  const failed=await page.evaluate(()=>mobDiag());assert.match(failed.preparation.error,/RESOURCE_LIMIT/);
  assert.equal(failed.preparation.retained,0);
  await page.evaluate(()=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:window.savedBudget}));
  await page.getByRole('button',{name:'Retry',exact:true}).click();const retried=await snapshot('200000000');
  assert.ok(retried.diagnostics.presentation.attempt>second.diagnostics.presentation.attempt);
  await travel(page,3);const canvasMaximum=await snapshot('230020100');
  await travel(page,4);const returned=await snapshot('230000000');
  assert.deepEqual(returned.activeIdentities,first.activeIdentities,'inactive map snapshots retain no image leases');
  assert.deepEqual(pageErrors,[]);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('budget-pwa.json',directory),JSON.stringify({bundleId:canonical.bundleId,browser:await page.context().browser().version(),
    scope:'Canonical publication bytes; fixture entry/Portal ring only; test-only local resource limit injection',first,morph,second,failed,retried,canvasMaximum,returned,pageErrors},null,2)+'\n');
});
