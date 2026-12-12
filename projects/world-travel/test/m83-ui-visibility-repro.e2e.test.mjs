/** One live number, two captures: observe owner writes, then visibility-only control. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup} from './mob-pwa-shared.mjs';

test('DR-10 distinguish overwritten UI visibility from stacking',{timeout:90000},async t=>{
  const dir=new URL('../dist/m83-evidence/ui-visibility-repro/',import.meta.url);await mkdir(dir,{recursive:true});
  const evidence={bundleId:canonical.bundleId,status:'running',scope:'Visibility owner instrumentation and display-only control; no z-index, stage opacity, business clock or number mutation'};
  t.after(async()=>{await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');});
  try {
    const {page,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},keepHistory:false,viewport:{width:1280,height:720}});
    evidence.pageErrors=pageErrors;evidence.browser=await page.context().browser().version();
    await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready');
    evidence.initial=await page.evaluate(()=>{
      const viewport=document.querySelector('ms-viewport-frame'),loading=viewport._loading,node=document.querySelector('ms-damage-number'),canvas=node.shadowRoot.querySelector('canvas');
      const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'hidden');
      window.uiDiagnostic={viewport,loading,node,canvas,writes:[],shows:[],phase:'manual'};
      window.uiSnapshot=()=>{
        const s=getComputedStyle(loading),stage=getComputedStyle(viewport._stage),r=canvas.getBoundingClientRect();
        return {at:performance.now(),phase:uiDiagnostic.phase,eventId:node._data.presentation.eventId,connected:node.isConnected,
          age:Number(node.getAttribute('elapsed-ms')),numberZ:getComputedStyle(node).zIndex,
          numberRect:{x:r.x,y:r.y,width:r.width,height:r.height},hidden:loading.hidden,hiddenAttribute:loading.hasAttribute('hidden'),
          display:s.display,visibility:s.visibility,opacity:s.opacity,zIndex:s.zIndex,background:s.backgroundColor,
          inlineDisplay:loading.style.getPropertyValue('display'),displayPriority:loading.style.getPropertyPriority('display'),
          stageOpacity:stage.opacity,stageTransform:stage.transform,stageZ:stage.zIndex,
          preparation:viewport._preparation.state};
      };
      Object.defineProperty(loading,'hidden',{configurable:true,get(){return descriptor.get.call(this);},set(value){
        const old=descriptor.get.call(this);descriptor.set.call(this,value);
        if(uiDiagnostic.writes.length<100)uiDiagnostic.writes.push({at:performance.now(),phase:uiDiagnostic.phase,old,value,
          display:getComputedStyle(this).display,stack:new Error().stack.split('\n').slice(1,6)});
      }});
      const show=viewport._preparation.show;
      viewport._preparation.show=function(...args){
        const before=uiSnapshot();const result=show.apply(this,args);
        if(uiDiagnostic.shows.length<100)uiDiagnostic.shows.push({state:args[0],before,after:uiSnapshot()});return result;
      };
      const baseline=uiSnapshot();loading.style.background='#123456';loading.hidden=false;
      const r=canvas.getBoundingClientRect();
      return {baseline,manual:uiSnapshot(),glyphs:node._data.glyphs.map(g=>g.resource.key),
        clip:{x:Math.floor(r.x)-30,y:Math.floor(r.y)-50,width:Math.ceil(r.width)+60,height:Math.ceil(r.height)+100},
        viewport:viewport.diagnostics(),dpr:devicePixelRatio};
    });
    assert.equal(evidence.initial.manual.hidden,false);assert.equal(evidence.initial.manual.display,'flex');
    assert.equal(evidence.initial.viewport.scaleX,1);assert.equal(evidence.initial.dpr,1);
    // Observe the real owner's next ready write; do not invoke show() manually.
    await page.waitForFunction(()=>uiDiagnostic.shows.some(s=>s.state==='ready'&&s.after.hidden),null,{timeout:2000});
    const capture=async name=>{
      const before=await page.evaluate(()=>uiSnapshot());
      const png=await page.screenshot({clip:evidence.initial.clip});
      const after=await page.evaluate(()=>({snapshot:uiSnapshot(),writes:uiDiagnostic.writes,shows:uiDiagnostic.shows}));
      evidence[name]={before,after};await writeFile(new URL(`${name}.png`,dir),png);
      for(const state of [before,after.snapshot]){
        assert.ok(state.connected&&state.age<1000,'invalid capture: original number must still be alive');
        assert.equal(state.eventId,evidence.initial.manual.eventId);
        const r=state.numberRect,c=evidence.initial.clip;
        assert.ok(r.x>=c.x&&r.y>=c.y&&r.x+r.width<=c.x+c.width&&r.y+r.height<=c.y+c.height,'number must remain inside the captured region');
      }
      const colors=await page.evaluate(async bytes=>{
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'}));
        const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);img.close();
        const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let covered=0;
        for(let i=0;i<pixels.length;i+=4)if([18,52,86,255].every((v,j)=>pixels[i+j]===v))covered++;
        return {covered,total:pixels.length/4};
      },png.toString('base64'));
      evidence[name].colors=colors;return evidence[name];
    };
    const overwritten=await capture('overwritten');
    assert.equal(overwritten.before.hidden,true);assert.equal(overwritten.before.display,'none');
    assert.ok(overwritten.colors.covered<overwritten.colors.total,'hidden UI must not cover the number region');
    evidence.controlSet=await page.evaluate(()=>{
      uiDiagnostic.phase='display-only-control';
      // Keep the owner and its hidden writes running. Override only display,
      // preserving DOM order, position, z-index and the visible game stage.
      uiDiagnostic.loading.style.setProperty('display','flex','important');
      return uiSnapshot();
    });
    const control=await capture('display-control');
    assert.equal(control.before.hidden,true);assert.equal(control.before.display,'flex');
    assert.equal(control.after.snapshot.display,'flex');
    assert.equal(control.before.stageOpacity,'1');assert.equal(control.after.snapshot.stageOpacity,'1');
    assert.equal(control.before.zIndex,overwritten.before.zIndex);
    assert.equal(control.before.stageTransform,overwritten.before.stageTransform);
    assert.equal(control.colors.covered,control.colors.total,'visible UI must cover the still-visible stage without raising its z-index');
    assert.deepEqual(pageErrors,[]);
    evidence.status='diagnosed-owner-visibility-overwrite';
  } catch(error){evidence.status='inconclusive-failed';evidence.error=error.message;throw error;}
});
