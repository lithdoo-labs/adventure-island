import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {canonical,setup} from './mob-pwa-shared.mjs';
import {buildContactFixtureExecutable,findContactFixtureWorker} from './m83-contact-fixture-build.mjs';

const root=new URL('../',import.meta.url);
const archive=new URL('design/architecture/evidence/m8.3-dr10-fixture-2026-12-05/',root);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function assertImpulse(ticks,hit) {
  const before=hit.before.movement,after=hit.afterContact.movement;
  assert.equal(after.worldX,before.worldX);assert.equal(after.worldY,before.worldY);
  assert.equal(after.tickIndex,before.tickIndex,'contact must not integrate movement a second time');
  assert.equal(after.simulationTimeMs,before.simulationTimeMs);
  assert.equal(after.grounded,false);assert.equal(after.contact,null);
  assert.equal(after.velocityY,-270);assert.equal(Math.abs(after.velocityX),270);
  assert.equal(after.facing,before.facing);
  const next=ticks.find(t=>t.tick===hit.tick+1);assert.ok(next,'next executed movement tick required');
  assert.equal(next.before.movement.tickIndex,after.tickIndex+1);
  assert.equal(next.before.movement.simulationTimeMs,after.simulationTimeMs+20);
  assert.notEqual(next.before.movement.worldX,after.worldX);assert.ok(next.before.movement.worldY<after.worldY);
  return {tick:hit.tick,nextTick:next.tick,velocityX:after.velocityX,velocityY:after.velocityY,
    dx:next.before.movement.worldX-after.worldX,dy:next.before.movement.worldY-after.worldY};
}

test('DR-10 skill closeout: reuse archived X, live V hit and natural completion', {timeout:90000},async t=>{
  const evidence={status:'running',canonicalBundleId:canonical.bundleId,completed:[]};
  let worker;
  try {
    const manifest=JSON.parse(await readFile(new URL('manifest.json',archive)));
    // Historical evidence is pinned to its archived source, not to today's configurable helper.
    for(const source of manifest.sources)assert.equal(hash(await readFile(new URL(source.snapshot,archive))),source.sha256,`reused fixture snapshot: ${source.path}`);
    const bytes=await readFile(new URL('result.json',archive));
    assert.equal(hash(bytes),manifest.files.find(f=>f.path==='result.json').sha256);
    const old=JSON.parse(bytes);assert.equal(old.status,'passed');assert.equal(old.canonicalBundleId,canonical.bundleId);
    const oldHit=old.trace.ticks.find(t=>t.outcome);
    evidence.reusedX={path:'design/architecture/evidence/m8.3-dr10-fixture-2026-12-05/result.json',sha256:hash(bytes),
      summary:old.summary,number:old.number,impulse:assertImpulse(old.trace.ticks,oldHit)};
    assert.deepEqual(oldHit.before.presentation,oldHit.afterContact.presentation);
    evidence.completed.push('B2-01: archived X empty frames; no browser replay','B2-02: archived X hit/paint plus next-tick impulse assertions');

    const {page,bundleId,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},
      viewport:{width:1280,height:720},keepHistory:false,
      transformPayload:async payload=>{evidence.fixture=await buildContactFixtureExecutable(payload);}});
    assert.equal(evidence.fixture.canonicalExecutableVersion,old.fixture.canonicalExecutableVersion,'same production executable baseline as archived X');
    assert.equal(evidence.fixture.config.candidateMode,'action');assert.equal(evidence.fixture.config.maxAcceptedEvents,1);
    assert.ok(evidence.fixture.config.resultWords.every(word=>word===200));
    evidence.reusedX.fixtureBundleId=old.fixtureBundleId;
    evidence.fixtureBundleId=bundleId;evidence.browser=await page.context().browser().version();
    worker=await findContactFixtureWorker(page);
    await page.keyboard.press('KeyC');
    await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready',null,{timeout:5000});
    const baseline=await worker.evaluate(()=>__m83ContactFixture.ticks.at(-1));
    assert.equal(baseline.before.protectionMs,0);assert.equal(baseline.before.eventSequence,0);
    evidence.vBaseline={tick:baseline.tick,protectionMs:baseline.before.protectionMs,eventSequence:baseline.before.eventSequence};
    await worker.evaluate(()=>__m83ContactFixture.arm('snatch'));
    await page.keyboard.press('KeyV');
    await page.waitForFunction(()=>{
      const n=document.querySelector('ms-damage-number'),c=n?.shadowRoot?.querySelector('canvas');
      return c && c.width>0 && c.height>0 && c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);
    },null,{timeout:4000});
    evidence.number=await page.evaluate(()=>{const n=document.querySelector('ms-damage-number');return {
      eventId:n._data.presentation.eventId,ageMs:Number(n.getAttribute('elapsed-ms')),glyphs:n._data.glyphs.length,painted:true};});
    // Observe normal ticks until cast naturally completes and protection has naturally aged out.
    await worker.evaluate(async()=>{
      const deadline=performance.now()+8000;
      while(true){
        const f=__m83ContactFixture,last=f.ticks.at(-1);
        if(f.command.completed && last.afterTick && last.afterTick.presentation.cast===null && last.before.protectionMs===0)break;
        if(performance.now()>deadline)throw Error('V did not naturally finish and age protection within the bounded window');
        await new Promise(r=>setTimeout(r,20));
      }
    });
    evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow}));
    const {ticks,overflow}=evidence.trace;assert.equal(overflow,false);
    assert.ok(ticks.every((tick,i)=>i===0||tick.tick===ticks[i-1].tick+1));
    const hits=ticks.filter(t=>t.outcome);assert.equal(hits.length,1);
    const hit=hits[0];assert.equal(hit.frame.action,'snatch');assert.ok(hit.frame.mainRect);
    assert.equal(hit.ready,true);assert.equal(hit.before.protectionMs,0);assert.ok(hit.referenceIntersection);
    assert.equal(hit.outcome.amount,200);assert.equal(hit.afterContact.eventSequence,hit.before.eventSequence+1);
    assert.equal(hit.afterContact.randomCursor,hit.before.randomCursor+1);
    assert.equal(hit.outcome.eventId,evidence.number.eventId);assert.equal(evidence.number.glyphs,3);
    assert.deepEqual(hit.before.presentation,hit.afterContact.presentation,'contact preserves skill and effects');
    evidence.impulse=assertImpulse(ticks,hit);
    const serial=hit.before.presentation.cast.serial,deadline=hit.before.presentation.reuse['5121005'];
    const castTicks=ticks.filter(t=>t.before.presentation.cast?.serial===serial);
    assert.ok(castTicks.length>1);
    let finish;
    for(const tick of castTicks){
      const pre=tick.before.presentation,post=tick.afterTick.presentation;
      assert.deepEqual(tick.afterContact.presentation,pre);
      assert.equal(pre.cast.facing,hit.before.presentation.cast.facing);
      assert.equal(post.reuse['5121005'],deadline);
      assert.equal(post.morphRemainingMs,pre.morphRemainingMs-20);
      if(pre.cast.elapsedMs+20<pre.cast.durationMs){
        assert.equal(post.cast.serial,serial);assert.equal(post.cast.elapsedMs,pre.cast.elapsedMs+20);
      }else {assert.equal(post.cast,null);finish=tick;}
      for(const effect of post.effects){
        const previous=pre.effects.find(e=>e.key===effect.key);
        assert.ok(previous,'no new effect identity mid-cast');assert.equal(effect.elapsedMs,previous.elapsedMs+20);
      }
    }
    assert.ok(finish,'natural duration boundary observed');
    assert.ok(finish.afterTick.presentation.effects.length>0,'V effect tail survives natural body finish');
    const following=ticks.find(t=>t.tick===finish.tick+1);assert.ok(following);
    assert.equal(following.before.presentation.cast,null);assert.notEqual(following.frame.action,'snatch');
    assert.equal(following.before.presentation.reuse['5121005'],deadline);
    evidence.summary={acceptedTick:hit.tick,frame:hit.frame.frameIndex,amount:hit.outcome.amount,serial,
      castTicks:castTicks.length,durationMs:hit.before.presentation.cast.durationMs,finishTick:finish.tick,
      finishPreElapsedMs:finish.before.presentation.cast.elapsedMs,tailEffects:finish.afterTick.presentation.effects.length,
      afterAction:following.frame.action,protectionAtEnd:ticks.at(-1).before.protectionMs};
    assert.deepEqual(pageErrors,[]);evidence.pageErrors=pageErrors;
    evidence.completed.push('B2-03: live V contact, paint, impulse, uninterrupted cast and natural finish with tail');
    evidence.status='passed';
  }catch(error){evidence.status='failed';evidence.error=error.stack;throw error;}
  finally{
    if(worker&&!evidence.trace)evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow})).catch(()=>null);
    const dir=new URL('../dist/m83-evidence/skill-contact-closeout/',import.meta.url);
    await mkdir(dir,{recursive:true});await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');
  }
});
