import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {canonical,setup} from './mob-pwa-shared.mjs';
import {buildContactFixtureExecutable,findContactFixtureWorker} from './m83-contact-fixture-build.mjs';
import {contactContent} from './contact-content-harness.mjs';
import {loadSkillPresentationPlan} from '../systems/adventure-map/presentation/combat/skill-presentation.mjs';

test('DR-10 real C smoke overlaps a live contact number in a content-derived window',{timeout:90000},async t=>{
  const evidence={status:'running',canonicalBundleId:canonical.bundleId};
  const dir=new URL('../dist/m83-evidence/real-skill-overlap/',import.meta.url);await mkdir(dir,{recursive:true});let worker;
  try{
    const plan=await loadSkillPresentationPlan(contactContent,null,{includeDamageGlyphs:true});
    const smoke=plan.transformEffects.Transform.clip,miss=plan.damageGlyphs.find(g=>g.symbol==='Miss');
    const png=async ref=>{const bytes=await readFile(new URL(`../content/[FSDB]adventure/[resource]${ref.namespace.replace('resource.','')}/${ref.key}.png`,import.meta.url));
      assert.equal(`sha256:${createHash('sha256').update(bytes).digest('hex')}`,ref.contentVersion);return bytes.toString('base64');};
    const content={glyph:await png(miss.resource),frames:await Promise.all(smoke.frames.slice(1,3).map(async(f,i)=>({index:i+1,origin:f.origin,width:f.width,height:f.height,png:await png(f.resource)})))};
    evidence.sourceWindow={previousVPlaceholderMs:plan.effects['5121005'].clip.frames[0].durationMs,
      selectedSkill:'C / Transform',effectWindowMs:[100,300],numberWindowMs:[100,400],ordinaryAnchorOffsetY:-69,
      frames:content.frames.map(({png,...f})=>f)};
    const {page,bundleId,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},viewport:{width:1280,height:720},keepHistory:false,
      transformPayload:async payload=>{evidence.fixture=await buildContactFixtureExecutable(payload,{resultWords:[0],candidateMode:'all'});}});
    evidence.fixtureBundleId=bundleId;worker=await findContactFixtureWorker(page);
    // Native image decoding supports the actual PNG filters; no product paint state is changed.
    evidence.pixelWindow=await page.evaluate(async content=>{
      const decode=async src=>{const b=await createImageBitmap(new Blob([Uint8Array.from(atob(src),c=>c.charCodeAt(0))],{type:'image/png'}));
        const c=document.createElement('canvas');c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0);b.close();return {w:c.width,h:c.height,d:c.getContext('2d').getImageData(0,0,c.width,c.height).data};};
      const g=await decode(content.glyph),solid=[];
      for(let y=1;y<g.h-1;y++)for(let x=1;x<g.w-1;x++){const i=(y*g.w+x)*4;if(g.d[i+3]!==255)continue;
        let ok=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const j=((y+dy)*g.w+x+dx)*4;if(g.d[j+3]!==255||[0,1,2].some(k=>g.d[j+k]!==g.d[i+k]))ok=false;}
        if(ok)solid.push({x,y});}
      const windows=[];for(const f of content.frames){const e=await decode(f.png);for(const age of [120,160,200,240,280,320,360]){
        let overlap=0;for(const p of solid){const worldX=-49+p.x,worldY=-69-38-age*.03+p.y;
          const x=Math.floor(worldX+f.width-f.origin[0]),y=Math.floor(worldY+f.origin[1]);
          if(x>=0&&y>=0&&x<e.w&&y<e.h&&e.d[(y*e.w+(e.w-1-x))*4+3]>=128)overlap++;}
        windows.push({effectFrame:f.index,numberAge:age,overlap});}}
      return {solidPoints:solid.length,windows};
    },content);
    assert.ok(evidence.pixelWindow.windows.some(w=>w.overlap>=10),'content geometry must establish a valid overlap before triggering contact');
    await page.evaluate(()=>{
      window.overlapCapture={frames:[],active:true};
      window.captureOverlap=()=>{
        const n=document.querySelector('ms-damage-number'),c=n?.shadowRoot?.querySelector('canvas');if(!c?.width||!c.height)return null;
        const r=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,points=[];
        for(let y=1;y<c.height-1;y++)for(let x=1;x<c.width-1;x++){const i=(y*c.width+x)*4;if(d[i+3]!==255)continue;let ok=true;
          for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const j=((y+dy)*c.width+x+dx)*4;if(d[j+3]!==255||[0,1,2].some(k=>d[j+k]!==d[i+k]))ok=false;}
          if(ok)points.push({x,y,rgb:[...d.slice(i,i+3)]});}
        const effects=[];
        for(const e of document.querySelectorAll('ms-effect')){const ec=e.shadowRoot?.querySelector('canvas'),clip=e._data?.clip,fi=Number(e.getAttribute('frame-index'));
          if(!ec?.width||!ec.height||!clip?.frames[fi]?.resource.key.startsWith('BasicEff/Transform/'))continue;
          const er=ec.getBoundingClientRect(),ed=ec.getContext('2d').getImageData(0,0,ec.width,ec.height).data;
          const overlap=points.filter(p=>{const x=Math.floor((r.x+p.x-er.x)*ec.width/er.width),y=Math.floor((r.y+p.y-er.y)*ec.height/er.height);
            if(x<0||y<0||x>=ec.width||y>=ec.height)return false;const i=(y*ec.width+x)*4;
            return ed[i+3]>=128&&p.rgb.some((v,j)=>Math.abs(v-ed[i+j])>=20);});
          effects.push({frame:fi,elapsed:Number(e.getAttribute('elapsed-ms')),resource:clip.frames[fi].resource.key,
            state:e.getAttribute('data-render-state'),rect:{x:er.x,y:er.y,width:er.width,height:er.height},points:overlap,
            effectZ:Number(getComputedStyle(e).zIndex),numberZ:Number(getComputedStyle(n).zIndex)});
        }
        const frame={at:performance.now(),eventId:n._data.presentation.eventId,age:Number(n.getAttribute('elapsed-ms')),connected:n.isConnected,
          opacity:Number(getComputedStyle(c).opacity),rect:{x:r.x,y:r.y,width:r.width,height:r.height},effects};
        overlapCapture.frames.push(frame);return frame;
      };
      const tick=()=>{captureOverlap();if(overlapCapture.active)requestAnimationFrame(tick);};tick();
    });
    await worker.evaluate(()=>__m83ContactFixture.arm('stand'));
    await worker.evaluate(async()=>{const until=performance.now()+3000;while(!__m83ContactFixture.command.completed){if(performance.now()>until)throw Error('contact not observed');await new Promise(r=>setTimeout(r,10));}});
    await page.keyboard.press('KeyC');
    await page.waitForFunction(()=>{const f=overlapCapture.frames.at(-1);return f?.connected&&f.opacity===1&&f.age<=340&&f.effects.some(e=>e.state==='ready'&&e.points.length>=10&&[1,2].includes(e.frame));},null,{timeout:2500});
    evidence.before=await page.evaluate(()=>captureOverlap());
    const r=evidence.before.rect,clip={x:Math.floor(r.x)-5,y:Math.floor(r.y)-10,width:Math.ceil(r.width)+10,height:Math.ceil(r.height)+20};
    const screenshot=await page.screenshot({clip});await writeFile(new URL('overlap.png',dir),screenshot);
    evidence.after=await page.evaluate(()=>{const after=captureOverlap();overlapCapture.active=false;return after;});
    evidence.analysis=await page.evaluate(async({src,clip,before,after})=>{
      const b=await createImageBitmap(new Blob([Uint8Array.from(atob(src),c=>c.charCodeAt(0))],{type:'image/png'}));
      const c=document.createElement('canvas');c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0);b.close();
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let best=null;
      const frames=overlapCapture.frames.filter(f=>f.at>=before.at-20&&f.at<=after.at&&f.connected&&f.opacity===1&&f.age<400&&f.eventId===before.eventId);
      for(const f of frames)for(const e of f.effects.filter(e=>e.points.length>=10&&e.state==='ready'))for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
        let matched=0;for(const p of e.points){const x=Math.floor(f.rect.x-clip.x+p.x)+dx,y=Math.floor(f.rect.y-clip.y+p.y)+dy;
          if(x<0||y<0||x>=c.width||y>=c.height)continue;const i=(y*c.width+x)*4;if(p.rgb.every((v,j)=>Math.abs(v-d[i+j])<=5))matched++;}
        const score=matched/e.points.length;if(!best||score>best.score)best={score,matched,total:e.points.length,numberAge:f.age,effectFrame:e.frame,
          effectElapsed:e.elapsed,resource:e.resource,numberZ:e.numberZ,effectZ:e.effectZ};}
      return {best,frames};
    },{src:screenshot.toString('base64'),clip,before:evidence.before,after:evidence.after});
    assert.ok(evidence.after.connected&&evidence.after.age<400&&evidence.after.opacity===1,'capture stayed inside opaque live number window');
    assert.ok(evidence.analysis.best?.total>=10);assert.ok(evidence.analysis.best.numberZ>evidence.analysis.best.effectZ);
    assert.ok(evidence.analysis.best.score>=0.8,'actual smoke-overlap pixels must show the number');
    evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow}));
    const hits=evidence.trace.ticks.filter(t=>t.outcome);assert.equal(hits.length,1);assert.equal(hits[0].outcome.amount,0);
    assert.equal(hits[0].outcome.eventId,evidence.before.eventId);assert.equal(hits[0].outcome.numberAnchor.worldY-hits[0].before.movement.worldY,-69);
    assert.deepEqual(pageErrors,[]);evidence.pageErrors=pageErrors;evidence.status='passed';
  }catch(error){evidence.status='failed';evidence.error=error.stack;throw error;}
  finally{if(worker&&!evidence.trace)evidence.trace=await worker.evaluate(()=>({ticks:__m83ContactFixture.ticks,overflow:__m83ContactFixture.overflow})).catch(()=>null);
    await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');}
});
