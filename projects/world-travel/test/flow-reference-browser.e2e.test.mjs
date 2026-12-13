import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import test from 'node:test';
import {build} from 'esbuild';
import {buildMapProjection} from '../../../src/presentation/projection/map-adapter/build.node.mjs';
const {chromium}=createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json',import.meta.url))('playwright');
const dir='.work/issue70-78';await mkdir(dir,{recursive:true});

test('Obj flow Canvas matches independent world-grid pixels for actual frames and synthetic flow=3',{timeout:60000},async t=>{
 const bundle=await build({stdin:{contents:`export {paintMapObjectFrame} from '../../src/presentation/components/ms-field/src/elements.mjs';export {layoutObjFlowView} from '../../src/presentation/projection/map-adapter/obj-flow.mjs';`,resolveDir:process.cwd()},bundle:true,format:'iife',globalName:'FlowTest',write:false});
 const nodes=[];for(const mapId of ['230010001','230010200']){
  const p=await buildMapProjection({gameRoot:process.cwd(),mapId,viewport:{width:200,height:140}});
  for(const n of p.projection.root.children.filter(n=>n.data.source?.policy)){
   const row=p.facts.groups.obj.rows[n.data.provenance.sourceOrder];
   nodes.push({node:n,row,pngs:await Promise.all(n.data.frames.map(async f=>(await readFile('content/[FSDB]adventure/[resource]Map/'+f.image.resource.key+'.png')).toString('base64')))});
  }
 }
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage();await page.addScriptTag({content:bundle.outputFiles[0].text});
 const result=await page.evaluate(async nodes=>{
  let cases=0,visible=0;const failures=[];
  for(const {node,row,pngs}of nodes){
   const bitmaps=await Promise.all(pngs.map(async s=>createImageBitmap(await(await fetch('data:image/png;base64,'+s)).blob())));
   const variants=[node.data.source,{...node.data.source,flow:3,rx:10,ry:-20,cx:48,cy:39},
    {...node.data.source,flow:3,rx:-10,ry:20,cx:0,cy:0},{...node.data.source,flow:3,rx:0,ry:20,cx:48,cy:39}];
   for(const source of variants)for(const flip of [false,true])for(const ratio of [1,1.25,1.5])for(const time of [0,1000,5000]){
    const frames=node.data.frames;
    const left=Math.min(...frames.map(f=>flip?f.draw.origin[0]-f.image.source.w:-f.draw.origin[0]));
    const top=Math.min(...frames.map(f=>-f.draw.origin[1]));
    const width=Math.max(...frames.map(f=>(flip?f.draw.origin[0]-f.image.source.w:-f.draw.origin[0])+f.image.source.w))-left;
    const height=Math.max(...frames.map(f=>-f.draw.origin[1]+f.image.source.h))-top;
    // Keep authored anchors visible while exercising a negative camera and movement.
    const camera={x:row.x-80,y:row.y+75},viewport={width:200,height:140};
    const l=FlowTest.layoutObjFlowView({bounds:{x:row.x+left,y:row.y+top},placement:source,frameWidth:width,frameHeight:height,anchorOffsetX:-left,anchorOffsetY:-top,cameraX:camera.x,cameraY:camera.y,viewport}).layout;
    for(let fi=0;fi<frames.length;fi++){
     const f=frames[fi],bitmap=bitmaps[fi],a=document.createElement('canvas'),b=document.createElement('canvas');
     a.width=b.width=Math.round(l.canvasWidth*ratio);a.height=b.height=Math.round(l.canvasHeight*ratio);
     const actual=a.getContext('2d'),expected=b.getContext('2d');for(const c of [actual,expected]){c.setTransform(ratio,0,0,ratio,0,0);c.imageSmoothingEnabled=false;}
     const draw={...f.draw,flip,opacity:128};FlowTest.paintMapObjectFrame(actual,bitmap,f.image,draw,l,0,camera,time);
     const rate=source.flow===2?source.ry:source.rx,phase=rate===0?0:-Math.sign(rate)*100+Math.trunc(time*Math.sign(rate)*100/Math.trunc(20000/Math.abs(rate)));
     const stepX=source.cx||source.repeatBounds.right-source.repeatBounds.left,stepY=source.cy||source.repeatBounds.bottom-source.repeatBounds.top;
     expected.globalAlpha=128/255;
     for(let j=-30;j<=30;j++)for(let i=source.flow===3?-30:0;i<=(source.flow===3?30:0);i++){
      const x=(source.flow===3?row.x-camera.x+phase+i*stepX:-left)+(flip?draw.origin[0]-f.image.source.w:-draw.origin[0]);
      const y=row.y-camera.y+phase+j*stepY-draw.origin[1];
      if(x+f.image.source.w<=0||x>=l.canvasWidth||y+f.image.source.h<=0||y>=l.canvasHeight)continue;
      visible++;if(flip){expected.save();expected.translate(x+bitmap.width,y);expected.scale(-1,1);expected.drawImage(bitmap,0,0);expected.restore();}else expected.drawImage(bitmap,x,y);
     }
     const aa=actual.getImageData(0,0,a.width,a.height).data,bb=expected.getImageData(0,0,b.width,b.height).data;
     let differences=0;for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])differences++;
     cases++;if(differences)failures.push({key:node.key,flow:source.flow,fi,flip,ratio,time,differences});
    }
   }
   bitmaps.forEach(b=>b.close());
  }
  return {cases,visible,failures};
 },nodes);
 assert.deepEqual(result.failures,[]);assert.ok(result.visible>0);await writeFile(dir+'/obj-pixels.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
});
