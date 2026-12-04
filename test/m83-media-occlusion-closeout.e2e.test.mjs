import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup} from './mob-pwa-shared.mjs';
import {buildContactFixtureExecutable,findContactFixtureWorker} from './m83-contact-fixture-build.mjs';

async function waitState(worker,kind){await worker.evaluate(async kind=>{
  const until=performance.now()+5000;
  while(true){const t=__m83ContactFixture.ticks.at(-1),m=t?.afterTick?.movement;
    if(kind==='unprotected'&&t?.before.protectionMs===0) return;
    if(kind==='climb'&&m?.mode==='climb') return;
    if(kind==='free'&&m&&!m.grounded&&m.mode!=='climb') return;
    if(performance.now()>until)throw Error(`state window absent: ${kind}`);
    await new Promise(r=>setTimeout(r,20));
  }
},kind);}
async function hit(worker,page,sourcePlacementId,amount,actionFilter=null){
  await waitState(worker,'unprotected');
  const cursor=await worker.evaluate(()=>__m83ContactFixture.ticks.filter(t=>t.outcome).length);
  await worker.evaluate(({sourcePlacementId,actionFilter})=>__m83ContactFixture.arm('stand',{sourcePlacementId,actionFilter}),{sourcePlacementId,actionFilter});
  if(actionFilter==='snatch')await page.keyboard.press('KeyV');
  await worker.evaluate(async cursor=>{const until=performance.now()+4000;while(__m83ContactFixture.ticks.filter(t=>t.outcome).length<=cursor){
    if(performance.now()>until)throw Error('no controlled contact');await new Promise(r=>setTimeout(r,20));}},cursor);
  const result=await worker.evaluate(()=>__m83ContactFixture.ticks.findLast(t=>t.outcome));
  assert.equal(result.outcome.amount,amount);assert.equal(result.outcome.sourcePlacementId,sourcePlacementId);
  await page.waitForFunction(id=>{const n=[...document.querySelectorAll('ms-damage-number')].find(n=>n._data?.presentation?.eventId===id),c=n?.shadowRoot?.querySelector('canvas');
    return c?.width&&c.height&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);},result.outcome.eventId,{timeout:3000});
  if(amount===0)assert.deepEqual(result.before.movement,result.afterContact.movement);
  return result;
}

test('DR-10 representative media/mobs and actual skill-number overlap',{timeout:150000},async()=>{
  const evidence={status:'running',canonicalBundleId:canonical.bundleId,profiles:[],completed:[]};
  const dir=new URL('../dist/m83-evidence/media-occlusion-closeout/',import.meta.url);await mkdir(dir,{recursive:true});
  try{
    for(const profile of [
      {id:'230030100',words:[0,200,0,200],kind:'water'},
      {id:'230040410',words:[200],kind:'air'},
      {id:'200030000',words:[0,200,200],kind:'rope-skill',entryPosition:{x:-579,y:83}},
    ]){
      const cleanup=[],record={mapId:profile.id,kind:profile.kind,hits:[]};evidence.profiles.push(record);let worker;
      try{
        const {page,bundleId,plans,pageErrors}=await setup({after:fn=>cleanup.push(fn)},{ids:[profile.id],entryPosition:profile.entryPosition,
          viewport:{width:1280,height:720},keepHistory:false,transformPayload:async payload=>{record.fixture=await buildContactFixtureExecutable(payload,{resultWords:profile.words,candidateMode:'all'});}});
        record.fixtureBundleId=bundleId;record.environment=plans[0].mapEnvironment;worker=await findContactFixtureWorker(page);
        const placement=kind=>plans[0].mobPlan.placements.find(p=>p.kind===kind&&plans[0].mobPlan.templates.find(t=>t.templateId===p.templateId)?.contact.eligible);
        if(profile.kind==='water'){
          const ground=placement('ground'),free=placement('free');assert.ok(ground&&free);record.placements={ground,free};
          for(const amount of [0,200]){
            const result=await hit(worker,page,ground.placementId,amount);record.hits.push(result);
            assert.equal(result.before.movement.medium,'water');assert.equal(result.afterContact.movement.medium,'water');
            if(amount){assert.equal(result.afterContact.movement.mode,'swim');assert.equal(result.afterContact.movement.grounded,false);}
          }
          await waitState(worker,'unprotected');await page.keyboard.down('KeyZ');await waitState(worker,'free');
          for(const amount of [0,200]){
            const result=await hit(worker,page,free.placementId,amount);record.hits.push(result);
            assert.equal(result.before.movement.medium,'water');assert.equal(result.before.movement.grounded,false);
            assert.equal(result.afterContact.movement.medium,'water');assert.equal(result.afterContact.movement.mode,'swim');
          }
          await page.keyboard.up('KeyZ');evidence.completed.push('water ground/free mobs; player water MISS/damage');
        }else if(profile.kind==='air'){
          const free=placement('free');assert.ok(free);record.placements={free};const result=await hit(worker,page,free.placementId,200);record.hits.push(result);
          assert.equal(result.before.movement.medium,'land');assert.equal(result.candidates[0].frame.action,'fly');
          evidence.completed.push('air-free mob actual runtime contact');
        }else{
          const ground=placement('ground');record.placements={ground};
          await page.keyboard.down('ArrowUp');await page.keyboard.down('KeyZ');await waitState(worker,'climb');
          await page.keyboard.up('KeyZ');await page.keyboard.up('ArrowUp');
          for(const amount of [0,200]){
            const result=await hit(worker,page,ground.placementId,amount);record.hits.push(result);
            assert.equal(result.before.movement.mode,'climb');assert.ok(result.before.movement.ropeContact);
            if(amount){assert.equal(result.afterContact.movement.ropeContact,null);assert.notEqual(result.afterContact.movement.mode,'climb');}
          }
          evidence.completed.push('ground mob; normal-input rope MISS retained and damage detached');
          await waitState(worker,'unprotected');await page.keyboard.press('KeyC');
          await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready',null,{timeout:5000});
          const result=await hit(worker,page,ground.placementId,200,'snatch');record.hits.push(result);
          // Sample actual overlapping skill art at fully opaque glyph interior pixels; no synthetic occluder.
          const probe=await page.evaluate(()=>{
            const n=document.querySelector('ms-damage-number'),c=n.shadowRoot.querySelector('canvas');
            const points=[],d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            for(let y=1;y<c.height-1;y++)for(let x=1;x<c.width-1;x++){
              const i=(y*c.width+x)*4;if(d[i+3]!==255)continue;
              let solid=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const j=((y+dy)*c.width+x+dx)*4;if(d[j+3]!==255||[0,1,2].some(k=>d[j+k]!==d[i+k]))solid=false;}
              if(solid)points.push({x,y,rgb:[...d.slice(i,i+3)]});
            }
            window.skillOverlap={n,c,points,frames:[]};
            const sample=()=>{const r=c.getBoundingClientRect(),age=Number(n.getAttribute('elapsed-ms')),effects=[];
              for(const e of document.querySelectorAll('ms-effect')){const ec=e.shadowRoot?.querySelector('canvas');if(!ec?.width||!ec.height)continue;
                const er=ec.getBoundingClientRect(),ed=ec.getContext('2d').getImageData(0,0,ec.width,ec.height).data;
                const overlap=points.filter(p=>{const px=r.x+p.x,py=r.y+p.y;if(px<er.x||py<er.y||px>=er.right||py>=er.bottom)return false;
                  const x=Math.floor((px-er.x)*ec.width/er.width),y=Math.floor((py-er.y)*ec.height/er.height);return ed[(y*ec.width+x)*4+3]>0;});
                if(overlap.length)effects.push({key:e._data?.presentation,points:overlap,numberZ:Number(getComputedStyle(n).zIndex),effectZ:Number(getComputedStyle(e).zIndex)});
              }
              skillOverlap.frames.push({age,connected:n.isConnected,opacity:Number(getComputedStyle(c).opacity),rect:{x:r.x,y:r.y},effects});
              if(n.isConnected&&age<400)requestAnimationFrame(sample);
            };sample();const r=c.getBoundingClientRect();
            return {clip:{x:Math.max(0,Math.floor(r.x)-10),y:Math.max(0,Math.floor(r.y)-30),width:Math.ceil(r.width)+20,height:Math.ceil(r.height)+60}};
          });
          const screenshot=await page.screenshot({clip:probe.clip});await writeFile(new URL('skill-overlap.png',dir),screenshot);
          const analysis=await page.evaluate(async({src,clip})=>{
            const img=await createImageBitmap(new Blob([Uint8Array.from(atob(src),c=>c.charCodeAt(0))],{type:'image/png'}));
            const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);img.close();
            const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let best={score:0,total:0};
            for(const frame of skillOverlap.frames.filter(f=>f.connected&&f.age<400&&f.opacity===1))for(const effect of frame.effects)for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
              let matches=0;for(const p of effect.points){const x=Math.floor(frame.rect.x-clip.x+p.x)+dx,y=Math.floor(frame.rect.y-clip.y+p.y)+dy;
                if(x<0||y<0||x>=c.width||y>=c.height)continue;const i=(y*c.width+x)*4;if(p.rgb.every((v,j)=>Math.abs(v-d[i+j])<=5))matches++;}
              const score=matches/effect.points.length;if(score>best.score)best={score,total:effect.points.length,matches,age:frame.age,numberZ:effect.numberZ,effectZ:effect.effectZ};
            }return {best,frames:skillOverlap.frames};
          },{src:screenshot.toString('base64'),clip:probe.clip});
          record.skillOverlap=analysis;assert.ok(analysis.best.total>=10,'actual nontransparent skill pixels must overlap sufficient glyph interiors');
          assert.ok(analysis.best.numberZ>analysis.best.effectZ);assert.ok(analysis.best.score>=0.8,'number must paint over the actual skill overlap');
          evidence.completed.push('actual V artwork overlap pixels under real damage number');
        }
        record.pageErrors=pageErrors;assert.deepEqual(pageErrors,[]);record.status='passed';
      }finally{
        if(worker)record.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow})).catch(()=>null);
        for(const fn of cleanup)await fn();
      }
    }
    evidence.status='passed';
  }catch(error){evidence.status='failed';evidence.error=error.stack;throw error;}
  finally{await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');}
});
