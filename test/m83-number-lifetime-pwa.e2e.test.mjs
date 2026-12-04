/** Remaining batch-1 checks only. Foreground/UI pixel results are reused. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup} from './mob-pwa-shared.mjs';
import {setTestViewportOverlay} from './m83-ui-fixture.mjs';

test('DR-10 UI fixture stability, live moving anchor and natural number retirement',{timeout:90000},async t=>{
  const dir=new URL('../dist/m83-evidence/number-lifetime/',import.meta.url);await mkdir(dir,{recursive:true});
  const evidence={bundleId:canonical.bundleId,status:'running',scope:'One natural event, normal Right input, no screenshots or injected number/outcome; reuse foreground and UI stacking evidence'};
  t.after(async()=>{await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');});
  try {
    const {page,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},keepHistory:false,viewport:{width:1280,height:720}});
    evidence.pageErrors=pageErrors;evidence.browser=await page.context().browser().version();
    await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready');
    evidence.initial=await page.evaluate(()=>{
      const node=document.querySelector('ms-damage-number'),scene=node.parentElement,viewport=document.querySelector('ms-viewport-frame');
      window.lifetimeProbe={node,scene,viewport,eventId:node._data.presentation.eventId,frames:[]};
      window.sampleNumberLifetime=()=>{
        const player=document.querySelector('ms-avatar')?.parentElement;
        return {eventId:node._data.presentation.eventId,age:Number(node.getAttribute('elapsed-ms')),connected:node.isConnected,
          anchor:{x:node.getAttribute('world-x'),y:node.getAttribute('world-y')},playerX:Number(player?.getAttribute('world-x')),
          sceneRetained:scene===document.querySelector('ms-scene-view'),preparation:viewport.diagnostics().preparation.state,
          sceneEpoch:viewport.diagnostics().presentation.binding.sceneEpoch};
      };
      const sample=()=>{const value=sampleNumberLifetime(),previous=lifetimeProbe.frames.at(-1);
        if(!previous||JSON.stringify(value)!==JSON.stringify(previous))lifetimeProbe.frames.push(value);
        if(!node.isConnected)lifetimeProbe.observer.disconnect();};
      lifetimeProbe.observer=new MutationObserver(sample);
      lifetimeProbe.observer.observe(viewport,{subtree:true,childList:true,attributes:true,attributeFilter:['world-x','world-y','elapsed-ms']});sample();
      return {snapshot:sampleNumberLifetime(),glyphs:node._data.glyphs.map(g=>g.resource.key),viewport:viewport.diagnostics(),dpr:devicePixelRatio};
    });
    assert.equal(evidence.initial.viewport.scaleX,1);assert.equal(evidence.initial.dpr,1);
    assert.ok(evidence.initial.snapshot.connected&&evidence.initial.snapshot.age<1000);
    evidence.overlayShown=await page.evaluate(setTestViewportOverlay,true);
    assert.equal(evidence.overlayShown.display,'flex');assert.equal(evidence.overlayShown.visibility,'visible');assert.equal(evidence.overlayShown.stageOpacity,'1');
    // Two real frames give the ready owner an opportunity to refresh hidden.
    evidence.overlayStable=await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const v=lifetimeProbe.viewport,s=getComputedStyle(v._loading);
      return {hidden:v._loading.hidden,display:s.display,visibility:s.visibility,priority:v._loading.style.getPropertyPriority('display'),stageOpacity:getComputedStyle(v._stage).opacity,number:sampleNumberLifetime()};
    });
    assert.equal(evidence.overlayStable.hidden,true);assert.equal(evidence.overlayStable.display,'flex');
    assert.equal(evidence.overlayStable.priority,'important');assert.equal(evidence.overlayStable.stageOpacity,'1');assert.ok(evidence.overlayStable.number.connected);
    evidence.overlayRestored=await page.evaluate(setTestViewportOverlay,false);
    assert.equal(evidence.overlayRestored.hidden,true);assert.equal(evidence.overlayRestored.display,'none');assert.equal(evidence.overlayRestored.priority,'');
    evidence.moveStart=await page.evaluate(()=>sampleNumberLifetime());
    await page.keyboard.down('ArrowRight');
    try {
      await page.waitForFunction(x=>lifetimeProbe.node.isConnected&&Math.abs(sampleNumberLifetime().playerX-x)>1,evidence.moveStart.playerX,{timeout:3000});
      evidence.moved=await page.evaluate(()=>sampleNumberLifetime());
      assert.equal(evidence.moved.eventId,evidence.initial.snapshot.eventId);
      assert.deepEqual(evidence.moved.anchor,evidence.initial.snapshot.anchor);
      await page.waitForFunction(()=>!lifetimeProbe.node.isConnected,null,{timeout:5000});
      evidence.retirement=await page.evaluate(()=>({snapshot:sampleNumberLifetime(),frames:lifetimeProbe.frames,
        canvasHidden:lifetimeProbe.node.shadowRoot.querySelector('canvas').hidden,leaseReleased:lifetimeProbe.node._lease===null,
        sameEventPresent:[...document.querySelectorAll('ms-damage-number')].some(n=>n._data.presentation.eventId===lifetimeProbe.eventId),
        avatarPresent:!!document.querySelector('ms-avatar')}));
    } finally {await page.keyboard.up('ArrowRight');await page.evaluate(setTestViewportOverlay,false);}
    const r=evidence.retirement,alive=r.frames.filter(f=>f.connected);
    assert.equal(r.snapshot.connected,false);assert.equal(r.sameEventPresent,false);
    assert.equal(r.canvasHidden,true);assert.equal(r.leaseReleased,true);assert.equal(r.avatarPresent,true);
    assert.ok(r.frames.every(f=>f.sceneRetained&&f.sceneEpoch===evidence.initial.snapshot.sceneEpoch&&f.preparation==='ready'));
    assert.ok(alive.length>=2&&alive.at(-1).age>alive[0].age);
    assert.ok(alive.every((f,i)=>f.age<1000&&f.age>=20&&(!i||f.age>=alive[i-1].age)));
    assert.ok(alive.every(f=>f.eventId===evidence.initial.snapshot.eventId&&f.anchor.x===evidence.initial.snapshot.anchor.x&&f.anchor.y===evidence.initial.snapshot.anchor.y));
    assert.deepEqual(pageErrors,[]);
    evidence.status='passed';
    evidence.boundary='Natural business retirement observed before browser teardown; exact 1000ms rule reused from DR-03/06 rather than inferred from wall time.';
  } catch(error){evidence.status='failed';evidence.error=error.message;throw error;}
});
