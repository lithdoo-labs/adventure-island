import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {setup,canonical} from './mob-pwa-shared.mjs';

const dir='.work/issue66';await mkdir(dir,{recursive:true});
const sourceBacks=(await readFile('content/[FSDB]adventure/[group]map.Back/map.222000000.jsonl','utf8')).split('\n').filter(Boolean).map(JSON.parse);
test('issue66 current background occlusion with old-order positive control',{timeout:180000},async t=>{
 const {page,bundleId}=await setup(t,{originalRoute:true,viewport:{width:800,height:600},transformPayload:p=>{
  p.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='bootstrap').body=p.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='map222000000').body;
  const g=JSON.parse(p.gameEntryText);g.initial.input={mapStateCache:{maxInactiveMaps:3,inactiveTtlMs:300000}};p.gameEntryText=JSON.stringify(g);
 }});
 const report={publishedBundleId:canonical.bundleId,fixtureBundleId:bundleId,fixtureDifferences:['bootstrap map222000000','initial mapStateCache'],cases:[]};
 await page.evaluate(()=>{
   window.backNo=n=>[...document.querySelectorAll('ms-map-back')].find(b=>b._data?.image?.resource?.key===`back/folkvillige/back/${n}`);
 });
 async function capture(name){
  await page.waitForFunction(()=>{
    const s=document.querySelector('ms-scene-view'),key=s.getAttribute('camera-x')+','+s.getAttribute('camera-y');
    if(window.camera66?.key!==key)window.camera66={key,changed:performance.now()};
    return performance.now()-camera66.changed>=350&&mobDiag().preparation.state==='ready';
  },null,{timeout:10000});
  const info=await page.evaluate(()=>({product:document.documentElement.dataset.loomrealmProduct,preparation:mobDiag().preparation.state,
   camera:{x:+document.querySelector('ms-scene-view').getAttribute('camera-x'),y:+document.querySelector('ms-scene-view').getAttribute('camera-y')},
   player:{x:+document.querySelector('ms-avatar').closest('ms-world-item').getAttribute('world-x'),y:+document.querySelector('ms-avatar').closest('ms-world-item').getAttribute('world-y')},
   viewport:document.querySelector('ms-viewport-frame').diagnostics(),dpr:devicePixelRatio,
   ranks:[2,3,4,5,6].map(n=>({no:n,rank:+backNo(n).getAttribute('stack-rank'),computed:+getComputedStyle(backNo(n)).zIndex,resource:backNo(n)._data.image.resource.key})),
   obj66:[...document.querySelectorAll('ms-map-batch')].some(b=>b._data.placements?.some(p=>p.placementId==='obj:map222000000:66'))}));
  assert.equal(info.product,'ready');assert.equal(info.preparation,'ready');assert.equal(info.obj66,true);
  // Independent source placement + fixed OpenMS reference equation. Compare
  // absolute anchors, including cloud phase, rather than only layer ordering.
  const reference=await page.evaluate(rows=>[...document.querySelectorAll('ms-map-back')].map(h=>{
   const row=rows[h._data.provenance.sourceOrder],frame=h._currentFrame(),l=h._validated.layout;
   const scene=document.querySelector('ms-scene-view'),camera={x:+scene.getAttribute('camera-x'),y:+scene.getAttribute('camera-y')};
   const vp={width:l.viewportWidth,height:l.viewportHeight},cx=Math.trunc(camera.x)+Math.trunc(vp.width/2),cy=Math.trunc(camera.y)+Math.trunc(vp.height/2);
   const autoX=row.type===4||row.type===6,autoY=row.type===5||row.type===7,speed=autoX?row.rx:autoY?row.ry:0;
   const elapsed=h._scrollLastTs===null?0:Math.max(0,h._scrollLastTs-h._presentationStart),step=Math.sign(speed)*100,duration=speed===0?0:Math.trunc(20000/Math.abs(speed));
   const scroll=duration===0?0:-step+Math.trunc(elapsed*step/duration);
   const px=row.x+(autoX?scroll:autoY?Math.trunc(cx*(row.rx+100)/100):cx+Math.trunc(cx*row.rx/100));
   const py=row.y+(autoY?scroll:autoX?Math.trunc(cy*(row.ry+100)/100):cy+Math.trunc(cy*row.ry/100));
   const expected={x:px-frame.draw.origin[0]-camera.x,y:py-frame.draw.origin[1]-camera.y};
   const actual={x:h._horizontalAnchor()??h._box.viewX-camera.x,y:h._verticalAnchor()??h._box.viewY-camera.y};
   return {no:row.no,type:row.type,camera,viewport:vp,presentationStart:h._presentationStart,elapsedMs:elapsed,expected,actual};
  }),sourceBacks);
  for(const r of reference){if([4,5,6,7].includes(r.type))assert.ok(r.presentationStart>0,'static scrolling Back owns a local adoption clock');assert.ok(Math.abs(r.actual.x-r.expected.x)<1e-8,JSON.stringify(r));assert.ok(Math.abs(r.actual.y-r.expected.y)<1e-8,JSON.stringify(r));}
  for(const n of [4,5,6])assert.ok(info.ranks[0].computed<info.ranks.find(r=>r.no===n).computed);
  await page.screenshot({path:`${dir}/${name}-current.png`});
  // Keep a full-scene screenshot above; isolate static backgrounds for pixel
  // comparisons so animated foreground objects/NPCs cannot produce false diffs.
  await page.evaluate(()=>{window.style66??=document.head.appendChild(document.createElement('style'));window.maskRule66='ms-scene-view > :not(ms-map-back){opacity:0!important}';const lake=backNo(2);window.lakeSelector66=`ms-scene-view > ms-map-back:nth-of-type(${[...lake.parentElement.children].filter(n=>n.localName==='ms-map-back').indexOf(lake)+1})`;style66.textContent=maskRule66;});
  const normal=await page.screenshot({path:`${dir}/${name}-background-current.png`});
  await page.evaluate(()=>style66.textContent=maskRule66+lakeSelector66+'{opacity:0!important}');
  const hidden=await page.screenshot();
  await page.evaluate(()=>{const rank=Math.max(...[...document.querySelectorAll('ms-map-back')].map(b=>+getComputedStyle(b).zIndex))+1;style66.textContent=maskRule66+lakeSelector66+`{z-index:${rank}!important}`;});
  await page.waitForTimeout(50);
  const wrong=await page.screenshot({path:`${dir}/${name}-old-order-control.png`});
  await page.evaluate(()=>style66.textContent=maskRule66);
  const pixels=await page.evaluate(async({normal,hidden,wrong})=>{
    const decode=async b64=>{const image=await createImageBitmap(await(await fetch('data:image/png;base64,'+b64)).blob());const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);return {w:c.width,h:c.height,p:x.getImageData(0,0,c.width,c.height).data};};
    const a=await decode(normal),b=await decode(hidden),c=await decode(wrong);
    const layers=[2,4,5,6].map(no=>{const h=backNo(no),canvas=h.shadowRoot.querySelector('canvas'),r=canvas.getBoundingClientRect();return {no,r:{x:r.x,y:r.y,w:r.width,h:r.height},w:canvas.width,h:canvas.height,p:canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data};});
    const opaque=(l,x,y)=>{const xx=Math.floor((x-l.r.x)*l.w/l.r.w),yy=Math.floor((y-l.r.y)*l.h/l.r.h);if(xx<2||yy<2||xx>=l.w-2||yy>=l.h-2)return false;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(l.p[((yy+dy)*l.w+xx+dx)*4+3]!==255)return false;return true;};
    const diff=(p,q,i)=>Math.abs(p[i]-q[i])+Math.abs(p[i+1]-q[i+1])+Math.abs(p[i+2]-q[i+2]);
    let overlaps=0,oldOrderChanges=0,currentMatchesHidden=0;
    for(let y=2;y<a.h-2;y+=3)for(let x=2;x<a.w-2;x+=3){
      if(!opaque(layers[0],x/devicePixelRatio,y/devicePixelRatio)||!layers.slice(1).some(l=>opaque(l,x/devicePixelRatio,y/devicePixelRatio)))continue;
      overlaps++;const i=(y*a.w+x)*4;if(diff(a.p,c.p,i)>25){oldOrderChanges++;if(diff(a.p,b.p,i)<=3)currentMatchesHidden++;}
    }
    return {overlaps,oldOrderChanges,currentMatchesHidden,matchRatio:oldOrderChanges?currentMatchesHidden/oldOrderChanges:null};
  },{normal:normal.toString('base64'),hidden:hidden.toString('base64'),wrong:wrong.toString('base64')});
  assert.ok(pixels.oldOrderChanges>100,JSON.stringify(pixels));
  assert.ok(pixels.matchRatio>.99,JSON.stringify(pixels));
  await page.evaluate(()=>style66.textContent='');
  report.cases.push({name,...info,pixels,reference});console.log(name,JSON.stringify({camera:info.camera,pixels,referenceAnchors:reference.length}));
 }
 await capture('native-start');
 await page.keyboard.down('ArrowLeft');await page.waitForTimeout(2100);await page.keyboard.up('ArrowLeft');await capture('native-left');
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(4300);await page.keyboard.up('ArrowRight');await capture('native-right');
 await page.setViewportSize({width:1078,height:720});await page.waitForTimeout(400);await capture('wide-right');
 await writeFile(`${dir}/verification.json`,JSON.stringify(report,null,2)+'\n');
});
