import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup} from './mob-pwa-shared.mjs';
import {buildContactFixtureExecutable,findContactFixtureWorker} from './m83-contact-fixture-build.mjs';

test('DR-10 fixture readiness: Worker tick trace, controlled X window and real number paint', {timeout:90000},async t=>{
  const dir=new URL('../dist/m83-evidence/contact-fixture-smoke/',import.meta.url);
  const evidence={scope:'fixture qualification only; not full batch 2 acceptance',canonicalBundleId:canonical.bundleId,status:'running'};
  let worker;
  try {
    const {page,bundleId,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},
      viewport:{width:1280,height:720},keepHistory:false,
      transformPayload:async payload=>{evidence.fixture=await buildContactFixtureExecutable(payload);}});
    evidence.fixtureBundleId=bundleId;evidence.browser=await page.context().browser().version();
    assert.notEqual(bundleId,canonical.bundleId,'modified fixture must have a distinct bundle identity');
    worker=await findContactFixtureWorker(page);
    const before=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks.length,
      outcomes:__m83ContactFixture.ticks.filter(t=>t.outcome).length}));
    assert.ok(before.ticks>0);assert.equal(before.outcomes,0,'disarmed candidate input cannot cause early protection');
    await page.keyboard.press('KeyC');
    await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready',null,{timeout:5000});
    await worker.evaluate(()=>__m83ContactFixture.arm('demolition',{emptyFirst:true}));
    await page.keyboard.press('KeyX');
    await worker.evaluate(async()=>{
      const deadline=performance.now()+8000;
      while(!__m83ContactFixture.command.completed){
        if(performance.now()>deadline)throw Error('fixture did not reach empty-then-nonempty X window');
        await new Promise(r=>setTimeout(r,20));
      }
    });
    await page.waitForFunction(()=>{
      const node=document.querySelector('ms-damage-number'),c=node?.shadowRoot?.querySelector('canvas');
      return c && c.width>0 && c.height>0 && c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);
    },null,{timeout:3000});
    evidence.number=await page.evaluate(()=>{const n=document.querySelector('ms-damage-number');return {
      eventId:n._data.presentation.eventId,ageMs:Number(n.getAttribute('elapsed-ms')),glyphs:n._data.glyphs.length,painted:true};});
    const trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow}));
    evidence.trace=trace;
    assert.equal(trace.overflow,false);
    assert.ok(trace.ticks.every((v,i,a)=>i===0||v.tick===a[i-1].tick+1),'all executed contact ticks retained');
    const empty=trace.ticks.filter(v=>v.command?.action==='demolition'&&v.reason==='empty-player-body'&&v.candidates.length===1);
    assert.ok(empty.length>0,'at least one real empty frame under geometric positive control');
    for(const tick of empty){
      assert.equal(tick.ready,true);assert.equal(tick.before.protectionMs,0);assert.ok(tick.referenceIntersection);
      assert.equal(tick.outcome,null);assert.equal(tick.before.randomCursor,tick.afterContact.randomCursor);
      assert.equal(tick.before.eventSequence,tick.afterContact.eventSequence);
      assert.deepEqual(tick.before.movement,tick.afterContact.movement);
      const source=tick.originalCandidates.find(c=>c.instanceId===tick.candidates[0].instanceId);
      assert.deepEqual(source.frame,tick.candidates[0].frame,'fixture preserves original content geometry');
      assert.notDeepEqual(source.motion,tick.candidates[0].motion,'original position must survive separately in trace');
    }
    const accepted=trace.ticks.filter(v=>v.outcome);assert.equal(accepted.length,1);
    const hit=accepted[0];assert.equal(hit.outcome.amount,200);assert.equal(hit.before.protectionMs,0);
    assert.ok(hit.frame.mainRect);assert.equal(hit.frame.action,'demolition');
    assert.equal(hit.before.presentation.cast.serial,empty[0].before.presentation.cast.serial);
    assert.deepEqual(hit.before.presentation,hit.afterContact.presentation,'observer and contact do not mutate the skill');
    assert.equal(hit.afterTick.presentation.cast.elapsedMs,hit.before.presentation.cast.elapsedMs+20);
    assert.equal(hit.afterTick.presentation.cast.serial,hit.before.presentation.cast.serial);
    assert.equal(hit.afterContact.randomCursor,hit.before.randomCursor+1);
    assert.equal(evidence.number.eventId,hit.outcome.eventId);assert.equal(evidence.number.glyphs,3);
    assert.deepEqual(pageErrors,[]);evidence.pageErrors=pageErrors;
    evidence.summary={ticks:trace.ticks.length,emptyTicks:empty.length,acceptedTick:hit.tick,amount:hit.outcome.amount,
      preFrame:hit.frame.frameIndex,castSerial:hit.before.presentation.cast.serial};
    evidence.status='passed';
  } catch(error) {evidence.status='failed';evidence.error=error.stack;throw error;}
  finally {
    if(worker&&!evidence.trace)evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow})).catch(()=>null);
    await mkdir(dir,{recursive:true});await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');
  }
});
