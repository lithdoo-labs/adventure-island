/** Diagnostic only: one live contact, one screenshot, no full acceptance chain. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup} from './mob-pwa-shared.mjs';

test('DR-10 diagnose foreground sampling with capture-time age and alpha',{timeout:90000},async t=>{
  const dir=new URL('../dist/m83-evidence/foreground-repro/',import.meta.url);await mkdir(dir,{recursive:true});
  const evidence={bundleId:canonical.bundleId,scope:'One naturally produced number; natural fade, no injected outcome, clock freeze or opacity override',status:'running'};
  t.after(async()=>{await writeFile(new URL('result.json',dir),JSON.stringify(evidence,null,2)+'\n');});
  try {
    const {page,pageErrors}=await setup(t,{ids:['200030000'],entryPosition:{x:-822,y:83},keepHistory:false,viewport:{width:1280,height:720}});
    evidence.pageErrors=pageErrors;evidence.browser=await page.context().browser().version();
    await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready');
    const initial=await page.evaluate(()=>{
      const node=document.querySelector('ms-damage-number'),canvas=node.shadowRoot.querySelector('canvas');
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let oldRgb;
      for(let i=0;i<data.length;i+=4)if(data[i+3]===255&&data[i]>100&&data[i+2]>100){oldRgb=[...data.slice(i,i+3)];break;}
      const scene=node.parentElement,maxWorldRank=Math.max(...[...scene.children].filter(n=>n.localName!=='ms-damage-number').map(n=>Number(n.getAttribute('stack-rank'))));
      const probe=document.createElement('div');probe.id='foreground-diagnostic-probe';
      probe.style.cssText=`position:absolute;left:${Number(node.getAttribute('world-x'))-150}px;top:${Number(node.getAttribute('world-y'))-150}px;width:300px;height:300px;background:rgb(0,255,0);z-index:${maxWorldRank};pointer-events:none`;
      scene.append(probe);
      window.fgDiagnostic={node,canvas,frames:[]};
      window.fgSnapshot=()=>{const r=canvas.getBoundingClientRect();return {at:performance.now(),connected:node.isConnected,
        age:Number(node.getAttribute('elapsed-ms')),opacity:Number(getComputedStyle(canvas).opacity),
        rect:{x:r.x,y:r.y,width:r.width,height:r.height},numberZ:Number(getComputedStyle(node).zIndex),probeZ:Number(getComputedStyle(probe).zIndex)};};
      const sample=()=>{fgDiagnostic.frames.push(fgSnapshot());if(node.isConnected&&fgDiagnostic.frames.length<150)requestAnimationFrame(sample);};sample();
      const r=canvas.getBoundingClientRect();
      return {event:node._data.presentation,glyphs:node._data.glyphs.map(g=>g.resource.key),oldRgb,native:canvas.toDataURL(),
        snapshot:fgSnapshot(),clip:{x:Math.floor(r.x)-30,y:Math.floor(r.y)-50,width:Math.ceil(r.width)+60,height:Math.ceil(r.height)+100},
        viewport:document.querySelector('ms-viewport-frame').diagnostics(),dpr:devicePixelRatio};
    });
    const {native,...details}=initial;evidence.initial=details;
    await writeFile(new URL('native-number.png',dir),Buffer.from(native.split(',')[1],'base64'));
    assert.equal(initial.viewport.scaleX,1);assert.equal(initial.dpr,1);
    assert.ok(initial.snapshot.numberZ>initial.snapshot.probeZ);
    // Deliberately observe the natural fade phase: raw Canvas RGB is unchanged,
    // while screenshot RGB must include the component's existing CSS opacity.
    await page.waitForFunction(()=>fgDiagnostic.node.isConnected&&Number(fgDiagnostic.node.getAttribute('elapsed-ms'))>=600,null,{timeout:3000});
    evidence.before=await page.evaluate(()=>fgSnapshot());
    const png=await page.screenshot({clip:initial.clip});
    evidence.after=await page.evaluate(()=>({snapshot:fgSnapshot(),frames:fgDiagnostic.frames}));
    await writeFile(new URL('screen.png',dir),png);
    evidence.analysis=await page.evaluate(async({native,screen,clip,oldRgb,before,after})=>{
      const decode=async src=>{const img=await createImageBitmap(await (await fetch(src)).blob());const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);img.close();return {width:c.width,height:c.height,data:c.getContext('2d').getImageData(0,0,c.width,c.height).data};};
      const source=await decode(native),actual=await decode(screen),samples=[];
      // Uniform opaque 3x3 interiors avoid edge antialiasing. Match a spatial
      // pattern, not just the existence of some purple/gray pixels anywhere.
      for(let y=1;y<source.height-1;y++)for(let x=1;x<source.width-1;x++){
        const i=(y*source.width+x)*4,rgb=[...source.data.slice(i,i+3)];
        if(source.data[i+3]!==255)continue;
        if([-1,0,1].every(dy=>[-1,0,1].every(dx=>{const j=((y+dy)*source.width+x+dx)*4;return source.data[j+3]===255&&rgb.every((v,k)=>Math.abs(v-source.data[j+k])<=2);})))samples.push({x,y,rgb});
      }
      let oldRgbMatches=0,greenPixels=0;
      for(let i=0;i<actual.data.length;i+=4){if(oldRgb.every((v,j)=>Math.abs(v-actual.data[i+j])<=3))oldRgbMatches++;if(actual.data[i]===0&&actual.data[i+1]===255&&actual.data[i+2]===0)greenPixels++;}
      const candidates=[before,...after.frames.filter(f=>f.at>=before.at-20),after.snapshot].filter(f=>f.connected&&f.age<1000);
      let best={matched:0,total:samples.length,score:0};
      for(const frame of candidates)for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
        let matched=0;
        for(const s of samples){const x=Math.floor(frame.rect.x-clip.x+s.x)+dx,y=Math.floor(frame.rect.y-clip.y+s.y)+dy;
          if(x<0||y<0||x>=actual.width||y>=actual.height)continue;
          const i=(y*actual.width+x)*4;
          const expected=s.rgb.map((v,j)=>Math.round(v*frame.opacity+(j===1?255:0)*(1-frame.opacity)));
          if(expected.every((v,j)=>Math.abs(v-actual.data[i+j])<=5))matched++;
        }
        const score=matched/samples.length;if(score>best.score)best={matched,total:samples.length,score,age:frame.age,opacity:frame.opacity,rect:frame.rect,dx,dy};
      }
      return {oldRgbMatches,greenPixels,best,formula:'sourceRGB * CSS opacity + green * (1 - CSS opacity)',candidateCount:candidates.length};
    },{native,screen:`data:image/png;base64,${png.toString('base64')}`,clip:initial.clip,oldRgb:initial.oldRgb,before:evidence.before,after:evidence.after});
    assert.ok(evidence.analysis.best.total>=10,'enough stable glyph interior samples');
    assert.ok(evidence.analysis.best.score>=0.8,'actual spatial glyph pattern must match opacity-composited pixels above the foreground probe');
    assert.equal(evidence.analysis.oldRgbMatches,0,'reproduce the old raw-RGB assertion failure during natural fade');
    assert.deepEqual(pageErrors,[]);
    evidence.status='diagnosed-sampling-assumption';
  } catch(error){evidence.status='inconclusive-failed';evidence.error=error.message;throw error;}
});
