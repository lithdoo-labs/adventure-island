import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,ready} from './mob-pwa-shared.mjs';
import {matchForegroundCapture} from './m83-foreground-sampling.mjs';
import {setTestViewportOverlay} from './m83-ui-fixture.mjs';
const batch1=process.env.M83_DR10_BATCH1==='1';

async function checkBatch1(page,first,evidence) {
  const dir=new URL('../dist/m83-evidence/dr10-batch1-corrected/',import.meta.url);
  await mkdir(dir,{recursive:true});
  const probe=await page.evaluate(()=>{
    const node=document.querySelector('ms-damage-number'),canvas=node.shadowRoot.querySelector('canvas');
    const scene=node.parentElement,maxWorldRank=Math.max(...[...scene.children].filter(n=>n.localName!=='ms-damage-number').map(n=>Number(n.getAttribute('stack-rank'))));
    const foreground=document.createElement('div');foreground.id='batch1-foreground-probe';
    foreground.style.cssText=`position:absolute;left:${Number(node.getAttribute('world-x'))-150}px;top:${Number(node.getAttribute('world-y'))-150}px;width:300px;height:300px;background:rgb(0,255,0);z-index:${maxWorldRank};pointer-events:none`;
    scene.append(foreground);
    window.batchCapture={node,canvas,frames:[]};
    window.batchSnapshot=()=>{
      const r=canvas.getBoundingClientRect(),player=document.querySelector('ms-avatar')?.parentElement;
      return {at:performance.now(),eventId:node._data.presentation.eventId,connected:node.isConnected,age:Number(node.getAttribute('elapsed-ms')),
        anchor:{x:node.getAttribute('world-x'),y:node.getAttribute('world-y')},playerX:Number(player?.getAttribute('world-x')),
        opacity:Number(getComputedStyle(canvas).opacity),rect:{x:r.x,y:r.y,width:r.width,height:r.height},
        numberZ:Number(getComputedStyle(node).zIndex),probeZ:Number(getComputedStyle(foreground).zIndex)};
    };
    const sample=()=>{batchCapture.frames.push(batchSnapshot());if(node.isConnected&&batchCapture.frames.length<200)requestAnimationFrame(sample);};sample();
    const r=canvas.getBoundingClientRect();
    return {native:canvas.toDataURL(),snapshot:batchSnapshot(),
      clip:{x:Math.floor(r.x)-30,y:Math.floor(r.y)-50,width:Math.ceil(r.width)+60,height:Math.ceil(r.height)+100},
      viewport:document.querySelector('ms-viewport-frame').diagnostics(),dpr:devicePixelRatio};
  });
  const {native,...details}=probe;evidence.probe=details;
  await writeFile(new URL('native-number.png',dir),Buffer.from(native.split(',')[1],'base64'));
  assert.equal(probe.snapshot.eventId,first.data.presentation.eventId);
  assert.ok(probe.snapshot.numberZ>probe.snapshot.probeZ);
  assert.equal(probe.viewport.scaleX,1);assert.equal(probe.dpr,1);
  evidence.movementStart=await page.evaluate(()=>batchSnapshot());
  await page.keyboard.down('ArrowRight');
  const capture=async name=>{
    const before=await page.evaluate(()=>batchSnapshot());
    assert.ok(before.connected&&before.age<1000,'invalid capture window: number already retired');
    const png=await page.screenshot({clip:probe.clip});
    const after=await page.evaluate(()=>({snapshot:batchSnapshot(),frames:batchCapture.frames}));
    await writeFile(new URL(`${name}.png`,dir),png);
    evidence[name]={before,after};
    assert.ok(after.snapshot.connected&&after.snapshot.age<1000,'invalid capture window: number retired during screenshot');
    assert.equal(after.snapshot.eventId,first.data.presentation.eventId);
    for(const frame of [before,after.snapshot])assert.ok(frame.rect.x>=probe.clip.x&&frame.rect.y>=probe.clip.y
      &&frame.rect.x+frame.rect.width<=probe.clip.x+probe.clip.width&&frame.rect.y+frame.rect.height<=probe.clip.y+probe.clip.height,
    'invalid capture window: number left the screenshot region');
    return `data:image/png;base64,${png.toString('base64')}`;
  };
  try {
    const foreground=await capture('foreground');
    evidence.foreground.analysis=await page.evaluate(matchForegroundCapture,{native,screen:foreground,clip:probe.clip,...evidence.foreground});
    const result=evidence.foreground.analysis;
    assert.ok(result.best.total>=10&&result.candidateCount>0,'valid capture geometry and sufficient glyph samples');
    assert.ok(result.greenPixels>0,'foreground probe must be visible in the screenshot');
    assert.ok(result.best.score>=0.8,'opacity-composited contact glyph must paint above the maximum-world-rank probe');
    evidence.uiControl=await page.evaluate(setTestViewportOverlay,true);
    assert.equal(evidence.uiControl.display,'flex');assert.equal(evidence.uiControl.visibility,'visible');
    assert.equal(evidence.uiControl.stageOpacity,'1');
    const ui=await capture('ui');
    evidence.ui.covered=await page.evaluate(async src=>{
      const bytes=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0)),img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);img.close();
      return c.getContext('2d').getImageData(0,0,c.width,c.height).data.every((v,i)=>v===[18,52,86,255][i%4]);
    },ui);
    evidence.uiControlAfter=await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame'),s=getComputedStyle(v._loading);return {display:s.display,visibility:s.visibility,stageOpacity:getComputedStyle(v._stage).opacity};});
    assert.equal(evidence.uiControlAfter.display,'flex');assert.equal(evidence.uiControlAfter.visibility,'visible');assert.equal(evidence.uiControlAfter.stageOpacity,'1');
    assert.equal(evidence.ui.covered,true,'viewport overlay covers the still-live contact number region');
    await page.evaluate(setTestViewportOverlay,false);
    await page.evaluate(()=>document.querySelector('#batch1-foreground-probe')?.remove());
    await page.waitForFunction(()=>!batchCapture.node.isConnected,null,{timeout:5000});
    evidence.lifetime=await page.evaluate(()=>({record:contactEvidence.numbers.find(n=>n.id===batchCapture.node._data.presentation.eventId),
      frames:batchCapture.frames,connected:batchCapture.node.isConnected,leaseReleased:batchCapture.node._lease===null,canvasHidden:batchCapture.canvas.hidden}));
    const lifetime=evidence.lifetime;
    assert.equal(lifetime.connected,false);assert.equal(lifetime.leaseReleased,true);assert.equal(lifetime.canvasHidden,true);
    assert.ok(lifetime.record.retired&&!lifetime.record.moved);
    const moving=lifetime.frames.filter(f=>f.connected&&f.at>=evidence.movementStart.at);
    assert.ok(moving.some(f=>Math.abs(f.playerX-evidence.movementStart.playerX)>1),'player must move while this number is alive and Right is held');
    assert.ok(moving.every(f=>f.anchor.x===first.x&&f.anchor.y===first.y),'frozen world anchor must survive actual player movement');
    assert.ok(lifetime.record.ages.length>1&&lifetime.record.ages.every(a=>a>=20&&a<1000));
    evidence.note='Natural retirement and lease release observed; exact 1000ms boundary reused from DR-03/06. Foreground and UI are controlled visual occluders, not injected damage events.';
  } finally {
    await page.keyboard.up('ArrowRight');
    await page.evaluate(setTestViewportOverlay,false);
    await page.evaluate(()=>document.querySelector('#batch1-foreground-probe')?.remove());
  }
}

test(batch1?'DR-10 corrected batch 1: live foreground, viewport UI, moving anchor and retirement':'DR-08 published contact creates real numbers, survives C and loading, and clears on travel', {timeout:120000},async t=>{
  // Only entry/portal placement differs; real stationary Mob, terrain, scripts and RNG are canonical.
  const evidence={bundleId:canonical.bundleId,status:'running',scope:'DR-10 batch 1, ordinary live contact number only'};
  if(batch1)t.after(async()=>{const dir=new URL('../dist/m83-evidence/dr10-batch1-corrected/',import.meta.url);await mkdir(dir,{recursive:true});await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');});
  const {page,pageErrors}=await setup(t,{ids:['200030000','200000000'],entryPosition:{x:-822,y:83},keepHistory:false,...(batch1?{viewport:{width:1280,height:720}}:{})});
  if(batch1){evidence.pageErrors=pageErrors;evidence.browser=await page.context().browser().version();}
  await page.evaluate(()=>{
    window.contactEvidence={numbers:[],bodies:[]};
    const sample=()=>{
      for(const n of document.querySelectorAll('ms-damage-number')) {
        const id=n._data?.presentation?.eventId;if(!id)continue;
        let record=contactEvidence.numbers.find(r=>r.id===id);
        const player=document.querySelector('ms-avatar')?.parentElement,playerX=player?.getAttribute('world-x');
        if(!record){record={id,epoch:n._data.presentation.sceneEpoch,x:n.getAttribute('world-x'),y:n.getAttribute('world-y'),playerX,ages:[]};contactEvidence.numbers.push(record);}
        if(record.playerX!==playerX)record.playerMoved=true;
        const age=Number(n.getAttribute('elapsed-ms'));if(record.ages.at(-1)!==age)record.ages.push(age);
        if(record.x!==n.getAttribute('world-x')||record.y!==n.getAttribute('world-y'))record.moved=true;
      }
      for(const record of contactEvidence.numbers)if(![...document.querySelectorAll('ms-damage-number')].some(n=>n._data?.presentation?.eventId===record.id))record.retired=true;
    };
    new MutationObserver(sample).observe(document,{subtree:true,childList:true,attributes:true});sample();
  });
  await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready');
  const first=await page.evaluate(()=>{
    const n=document.querySelector('ms-damage-number'),canvas=n.shadowRoot.querySelector('canvas');
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return {data:n._data,age:Number(n.getAttribute('elapsed-ms')),x:n.getAttribute('world-x'),y:n.getAttribute('world-y'),
      painted:pixels.some((value,index)=>index%4===3&&value>0),expression:document.querySelector('ms-avatar')?.getAttribute('expression'),
      binding:document.querySelector('ms-viewport-frame').diagnostics().presentation.binding};
  });
  assert.ok(first.painted);assert.ok(first.age>=20&&first.age<1000);assert.ok(Number(first.y)<83);
  if(batch1) {
    evidence.first=first;
    try {await checkBatch1(page,first,evidence);assert.deepEqual(pageErrors,[]);evidence.status='passed';}
    catch(error){evidence.status='failed';evidence.error=error.message;throw error;}
    return;
  }
  await page.keyboard.press('KeyC');
  await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready');
  const morph=await page.evaluate(()=>({binding:document.querySelector('ms-viewport-frame').diagnostics().presentation.binding,
    numbers:[...document.querySelectorAll('ms-damage-number')].map(n=>({id:n._data.presentation.eventId,x:n.getAttribute('world-x'),y:n.getAttribute('world-y')}))}));
  assert.equal(morph.binding.bindingId,first.binding.bindingId);
  const retained=morph.numbers.find(n=>n.id===first.data.presentation.eventId);
  if(retained){assert.equal(retained.x,first.x);assert.equal(retained.y,first.y);}
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');v.style.width='0px';v.style.height='0px';});
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame').diagnostics().presentation.state==='loading');
  await page.waitForFunction(()=>!document.querySelector('ms-damage-number'));
  const loadingCount=await page.evaluate(()=>contactEvidence.numbers.length);
  // Wait on a real business-owned Morph animation clock, not an assumed wall-time readiness delay.
  const elapsed=await page.locator('ms-morph').getAttribute('elapsed-ms');
  await page.waitForFunction(value=>Number(document.querySelector('ms-morph')?.getAttribute('elapsed-ms'))>value+160,Number(elapsed));
  assert.equal(await page.evaluate(()=>contactEvidence.numbers.length),loadingCount);
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');v.style.width='100%';v.style.height='100%';});await ready(page);
  // Keep X/V and C on the same live path. Damage never cancels their cast lifecycle.
  for(const [key,action] of [['KeyX','demolition'],['KeyV','snatch']]) {
    await page.keyboard.press(key);await page.waitForFunction(a=>document.querySelector('ms-morph')?.getAttribute('action')===a,action);
    await page.waitForFunction(a=>document.querySelector('ms-morph')?.getAttribute('action')!==a,action,{timeout:15000});
  }
  await page.keyboard.press('KeyC');await page.waitForFunction(()=>document.querySelector('ms-avatar')?.getAttribute('data-render-state')==='ready');
  // Walk back to the fixture portal using ordinary controls after any knockback.
  for(let i=0;i<80;i++) {
    const position=await page.evaluate(()=>{const h=document.querySelector('ms-avatar')?.parentElement;return {x:Number(h?.getAttribute('world-x')),y:Number(h?.getAttribute('world-y'))};});
    if(Math.abs(position.x+822)<16&&Math.abs(position.y-83)<22)break;
    const key=position.x < -822 ? 'ArrowRight':'ArrowLeft';await page.keyboard.down(key);
    await page.waitForTimeout(40);await page.keyboard.up(key);
  }
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().presentation.binding.sceneEpoch===1);
  await ready(page);
  assert.equal(await page.locator('ms-damage-number').count(),0);
  const second=await page.evaluate(()=>({presentation:document.querySelector('ms-viewport-frame').diagnostics().presentation,
    map:document.querySelector('ms-scene-view')._data?.mapId}));
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame')?.diagnostics().presentation.binding.sceneEpoch===2);await ready(page);
  const recorded=await page.evaluate(()=>({...contactEvidence,returned:document.querySelector('ms-viewport-frame').diagnostics().presentation}));
  assert.ok(recorded.numbers.length>=1);assert.ok(recorded.numbers.every(n=>!n.moved));
  assert.equal(recorded.returned.registry.active,1);assert.deepEqual(pageErrors,[]);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('contact-pwa.json',directory),JSON.stringify({bundleId:canonical.bundleId,first,morph,loadingCount,second,...recorded,pageErrors},null,2)+'\n');
});
