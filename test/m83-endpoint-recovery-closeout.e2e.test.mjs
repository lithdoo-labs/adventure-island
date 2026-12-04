import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,ready} from './mob-pwa-shared.mjs';
import {buildContactFixtureExecutable,findContactFixtureWorker} from './m83-contact-fixture-build.mjs';

test('DR-10 remaining core: MISS/1/200 pixels, continuous protection and error/Retry', {timeout:90000},async t=>{
  const evidence={status:'running',canonicalBundleId:canonical.bundleId,completed:[]};let worker;
  try{
    const {page,bundleId,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},viewport:{width:1280,height:720},keepHistory:false,
      transformPayload:async payload=>{
        evidence.fixture=await buildContactFixtureExecutable(payload,{resultWords:[0,1,200,200],
          candidateMode:'morph',maxAcceptedEvents:4,jitterSeed:7});
      }});
    evidence.fixtureBundleId=bundleId;evidence.browser=await page.context().browser().version();
    worker=await findContactFixtureWorker(page);
    evidence.workerConfig=await worker.evaluate(()=>__m83ContactFixture.config);
    assert.deepEqual(evidence.workerConfig,evidence.fixture.config,'actual Worker receives the typed test configuration');
    await page.evaluate(()=>{
      window.endpointPaints={};window.endpointCaptureActive=true;
      const sample=()=>{for(const n of document.querySelectorAll('ms-damage-number')){
        const id=n._data?.presentation?.eventId,c=n.shadowRoot?.querySelector('canvas');
        if(!id||endpointPaints[id]||!c?.width||!c.height)continue;
        if(c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))endpointPaints[id]={
          id,age:Number(n.getAttribute('elapsed-ms')),resources:n._data.glyphs.map(g=>g.resource.key),painted:true};
      }if(endpointCaptureActive)requestAnimationFrame(sample);};sample();
    });
    await page.keyboard.press('KeyC');
    await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready',null,{timeout:5000});
    await worker.evaluate(()=>__m83ContactFixture.arm('stand'));
    await page.waitForFunction(()=>Object.keys(endpointPaints).length>=3,null,{timeout:7000});
    let trace=await worker.evaluate(()=>__m83ContactFixture.ticks);
    let hits=trace.filter(t=>t.outcome);assert.deepEqual(hits.map(t=>t.outcome.amount),[0,1,200]);
    assert.equal(hits[1].tick-hits[0].tick,75);assert.equal(hits[2].tick-hits[1].tick,75);
    assert.deepEqual(hits[0].before.movement,hits[0].afterContact.movement,'MISS cannot detach or apply an impulse');
    assert.equal(hits[0].outcome.impulseRequest,null);assert.equal(hits[0].afterContact.protectionMs,1480);
    for(const hit of hits.slice(1)){
      assert.equal(hit.afterContact.movement.grounded,false);assert.equal(hit.outcome.impulseRequest.velocityY,-270);
      assert.equal(Math.abs(hit.outcome.impulseRequest.velocityX),270);
      assert.equal(hit.afterContact.movement.tickIndex,hit.before.movement.tickIndex);
      assert.equal(hit.afterContact.movement.worldX,hit.before.movement.worldX);
      assert.equal(hit.afterContact.movement.worldY,hit.before.movement.worldY);
    }
    for(const tick of trace.filter(t=>t.tick>hits[0].tick&&t.tick<hits[2].tick&&!t.outcome)){
      assert.equal(tick.ready,true);assert.equal(tick.candidates.length,1);
      assert.equal(tick.reason,'protected');assert.equal(tick.before.randomCursor,tick.afterContact.randomCursor);
    }
    evidence.completed.push('G-01 controlled MISS/1/200 owner-to-pixel chain','G-02 non-skill Morph contact','G-04 continuous candidates: exactly 75 ticks between outcomes');
    const beforeError=await page.evaluate(()=>mobDiag().presentation);
    await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');window.endpointSavedBudget=v.getRenderResourceService().config.maxDecodedBytes;
      v.getRenderResourceService().configure({maxDecodedBytes:1});v._preparation.schedule();});
    await page.waitForFunction(()=>mobDiag().preparation.state==='error'&&mobDiag().presentation.state==='error',null,{timeout:5000});
    evidence.errorState=await page.evaluate(()=>mobDiag().preparation);
    assert.match(evidence.errorState.error,/RESOURCE_LIMIT/);
    await worker.evaluate(async()=>{const deadline=performance.now()+4000;while(true){
      const last=__m83ContactFixture.ticks.at(-1);
      if(!last.ready&&last.before.protectionMs===0)break;
      if(performance.now()>deadline)throw Error('error gate did not age protection to zero');
      await new Promise(r=>setTimeout(r,20));
    }});
    const blocked=await worker.evaluate(()=>__m83ContactFixture.ticks.at(-1));
    assert.equal(blocked.before.eventSequence,3);assert.equal(blocked.before.randomCursor,3);
    assert.equal(blocked.reason,'admission-closed');assert.equal(blocked.candidates.length,1);assert.equal(blocked.outcome,null);
    evidence.blockedAt={tick:blocked.tick,protection:blocked.before.protectionMs,eventSequence:blocked.before.eventSequence};
    await page.evaluate(()=>document.querySelector('ms-viewport-frame').getRenderResourceService().configure({maxDecodedBytes:endpointSavedBudget}));
    await page.getByRole('button',{name:'Retry',exact:true}).click();await ready(page);
    await page.waitForFunction(()=>Object.keys(endpointPaints).length===4,null,{timeout:4000});
    await worker.evaluate(async()=>{const deadline=performance.now()+1000;while(!__m83ContactFixture.command.completed){
      if(performance.now()>deadline)throw Error('fourth outcome absent');await new Promise(r=>setTimeout(r,20));}});
    evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow}));
    trace=evidence.trace.ticks;hits=trace.filter(t=>t.outcome);assert.equal(evidence.trace.overflow,false);
    assert.ok(trace.every((t,i)=>i===0||t.tick===trace[i-1].tick+1),'complete executed-tick trace');
    assert.deepEqual(hits.map(t=>t.outcome.amount),[0,1,200,200]);
    assert.deepEqual(hits.map(t=>t.outcome.eventId),['0:1','0:2','0:3','0:4']);
    assert.ok(hits[3].tick>blocked.tick);assert.equal(hits[3].before.eventSequence,3);assert.equal(hits[3].afterContact.eventSequence,4);
    assert.ok(trace.filter(t=>!t.ready&&t.tick>hits[2].tick).every(t=>t.outcome===null&&t.afterContact.eventSequence===3));
    evidence.retried=await page.evaluate(()=>mobDiag().presentation);
    assert.ok(evidence.retried.attempt>beforeError.attempt);
    assert.equal(evidence.retried.binding.sceneEpoch,beforeError.binding.sceneEpoch);
    evidence.paints=await page.evaluate(()=>{endpointCaptureActive=false;return endpointPaints;});
    assert.match(evidence.paints['0:1'].resources[0],/Miss$/);
    assert.equal(evidence.paints['0:2'].resources.length,1);assert.match(evidence.paints['0:2'].resources[0],/\/1$/);
    assert.deepEqual(evidence.paints['0:3'].resources.map(r=>r.split('/').at(-1)),['2','0','0']);
    assert.deepEqual(pageErrors,[]);evidence.pageErrors=pageErrors;
    evidence.summary={ticks:trace.length,events:hits.map(t=>({tick:t.tick,eventId:t.outcome.eventId,amount:t.outcome.amount})),
      firstIntervals:[hits[1].tick-hits[0].tick,hits[2].tick-hits[1].tick],closedGateTicks:trace.filter(t=>!t.ready&&t.tick>hits[2].tick).length,
      retryAttempt:evidence.retried.attempt};
    evidence.completed.push('G-04 resource error with active candidates and protection expired blocks commit; Retry admits one fresh event');
    evidence.status='passed';
  }catch(error){evidence.status='failed';evidence.error=error.stack;throw error;}
  finally{
    if(worker&&!evidence.trace)evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow})).catch(()=>null);
    const dir=new URL('../dist/m83-evidence/endpoint-recovery-closeout/',import.meta.url);await mkdir(dir,{recursive:true});
    await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');
  }
});
