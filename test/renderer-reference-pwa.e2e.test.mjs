import assert from 'node:assert/strict';
import test from 'node:test';
import {writeFile,mkdir} from 'node:fs/promises';
import {setup} from './mob-pwa-shared.mjs';

// Desktop integration acceptance for #75; physical handheld acceptance is separate.
// Only the bootstrap map/spawn and startup cache differ from the published package.
test('renderer reference regression: real incoming hits and movement stay responsive for 150 seconds', {timeout:240000}, async t=>{
  const {page,bundleId,plans}=await setup(t,{
    originalRoute:true,viewport:{width:640,height:347},
    transformPayload:payload=>{
      const entry=payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='map200082300');
      const plan=JSON.parse(Buffer.from(entry.body,'base64'));
      const support=plan.footholdCollisionPlan.segments.find(s=>s.id===197);
      assert.ok(support&&support.x1<=200&&support.x2>=200&&support.y1===-1875);
      plan.fieldState.player={...plan.fieldState.player,worldX:200,worldY:-1875,layer:support.layer,zM:support.platform};
      payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='bootstrap').body=Buffer.from(JSON.stringify(plan)).toString('base64');
      const game=JSON.parse(payload.gameEntryText);game.initial.input={mapStateCache:{maxInactiveMaps:3,inactiveTtlMs:300000}};
      payload.gameEntryText=JSON.stringify(game);
    },
    beforeNavigate:async page=>page.addInitScript(()=>{
      window.hitSoak={frames:[],hits:[],seen:new Set(),last:0};
      const frame=now=>{if(hitSoak.last)hitSoak.frames.push(now-hitSoak.last);hitSoak.last=now;requestAnimationFrame(frame);};
      requestAnimationFrame(frame);
      new MutationObserver(()=>{
        for(const n of document.querySelectorAll('ms-damage-number')){
          const d=n._data,id=d?.presentation?.eventId;
          if(id!==undefined&&d.glyphs?.some(g=>g.resource.key.includes('NoViolet'))&&!hitSoak.seen.has(id)){
            hitSoak.seen.add(id);hitSoak.hits.push({id,at:performance.now()});
          }
        }
      }).observe(document,{childList:true,subtree:true});
    })
  });
  assert.equal(plans[0].mobPlan.placements.length,18);
  const windows=[];
  const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
  const metrics=async()=>{const {metrics}=await cdp.send('Performance.getMetrics');return Object.fromEntries(metrics.map(m=>[m.name,m.value]));};
  let previous=await metrics();
  await page.evaluate(()=>{hitSoak.frames=[];hitSoak.started=performance.now();});
  const started=performance.now();
  for(let i=0;i<30;i++){
    if(i>0&&i%6===0){await page.keyboard.down(i%12===0?'ArrowLeft':'ArrowRight');}
    await page.waitForTimeout(i>0&&i%6===0?350:5000);
    if(i>0&&i%6===0){await page.keyboard.up(i%12===0?'ArrowLeft':'ArrowRight');await page.waitForTimeout(4650);}
    const sent=performance.now();
    const sample=await page.evaluate(()=>{
      const frames=hitSoak.frames.splice(0).sort((a,b)=>a-b),body=document.querySelector('ms-avatar');
      return {at:performance.now()-hitSoak.started,frames:frames.length,p50Ms:frames[Math.floor(frames.length*.5)]??null,
        p95Ms:frames[Math.floor(frames.length*.95)]??null,hits:hitSoak.hits.length,
        preparation:mobDiag().preparation.state,product:document.documentElement.dataset.loomrealmProduct,
        player:{x:+body.closest('ms-world-item').getAttribute('world-x'),y:+body.closest('ms-world-item').getAttribute('world-y')}};
    });
    sample.roundTripMs=performance.now()-sent;
    const current=await metrics();sample.mainBusyRatio=(current.TaskDuration-previous.TaskDuration)/(current.Timestamp-previous.Timestamp);previous=current;
    windows.push(sample);t.diagnostic(JSON.stringify(sample));
    assert.equal(sample.preparation,'ready');assert.equal(sample.product,'ready');
    assert.ok(sample.frames>30,'page must keep presenting frames');
    assert.ok(sample.p50Ms<80,'desktop must not remain at the reported approximately 8fps');
    assert.ok(sample.roundTripMs<1000,'desktop evaluation must not accumulate seconds of backlog');
  }
  const hits=await page.evaluate(()=>hitSoak.hits);
  assert.ok(hits.length>=10,`need repeated real incoming hits, got ${hits.length}`);
  assert.ok(hits.at(-1).at-hits[0].at>=60000,'hits must span at least a minute');
  assert.ok(new Set(windows.map(w=>w.player.x)).size>1,'trusted movement/contact must change player position');
  const report={scope:'desktop Chromium; physical handheld DEVICE UNVERIFIED',bundleId,mapId:'200082300',mobs:18,
    elapsedMs:performance.now()-started,hits,windows};
  await mkdir('.work/issue158',{recursive:true});
  await writeFile('.work/issue158/contact-soak.json',JSON.stringify(report,null,2)+'\n');
});
