import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {setup,ready,canonical} from './mob-pwa-shared.mjs';
const dir='.work/issue70-78';await mkdir(dir,{recursive:true});
test('published vertical flow survives camera, resize and A-B-A PWA lifecycle',{timeout:180000},async t=>{
 const ids=['230010001','230010200'];
 const {page,bundleId}=await setup(t,{originalRoute:true,viewport:{width:800,height:600},transformPayload:p=>{
  const plans=ids.map(id=>{
   const entry=p.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='map'+id),f=JSON.parse(Buffer.from(entry.body,'base64'));
   const options=f.footholdCollisionPlan.segments.filter(s=>s.x1<s.x2&&s.y1===s.y2).map(s=>({s,x:(s.x1+s.x2)/2,y:s.y1}));
   const score=c=>Math.min(...f.mobPlan.placements.map(m=>Math.hypot(c.x-m.worldX,c.y-m.worldY)),10000);
   options.sort((a,b)=>score(b)-score(a));const {s,x,y}=options[0];assert.ok(s);
   f.fieldState.player={...f.fieldState.player,worldX:x,worldY:y,layer:s.layer,zM:s.platform};
   f.portalLogicalIndex={formatVersion:1,mapId:id,entries:[{sourceOrder:0,name:'fixture',type:1,x,y:y+10,targetMap:Number(ids[(ids.indexOf(id)+1)%2]),targetName:'fixture',enabled:true}]};
   entry.body=Buffer.from(JSON.stringify(f)).toString('base64');return f;
  });
  p.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='bootstrap').body=Buffer.from(JSON.stringify(plans[0])).toString('base64');
  const g=JSON.parse(p.gameEntryText);g.initial.input={mapStateCache:{maxInactiveMaps:3,inactiveTtlMs:300000}};p.gameEntryText=JSON.stringify(g);
 }});
 const report={publishedBundleId:canonical.bundleId,fixtureBundleId:bundleId,
  fixtureDifferences:['bootstrap','initial mapStateCache','two player entry positions','two logical portal rings'],arrivals:[]};
 async function travel(count){
  await page.keyboard.press('ArrowUp');
  try{await page.waitForFunction(n=>mobEvidence.arrivalCount===n,count,{timeout:30000});}
  catch(error){await writeFile(dir+'/travel-failure.json',JSON.stringify(await page.evaluate(()=>({arrivals:mobEvidence.arrivalCount,diagnostics:mobDiag(),player:document.querySelector('ms-avatar')?.closest('ms-world-item')?.outerHTML})),null,2));throw error;}
 }
 async function inspect(mapId,count){
  await ready(page);await page.waitForFunction(n=>[...document.querySelectorAll('ms-map-object')].filter(n=>n._data?.source?.policy).length===n,count);
  const result=await page.evaluate(()=>{
   window.flowHosts=[...document.querySelectorAll('ms-map-object')].filter(n=>n._data?.source?.policy);
   window.flowBefore=flowHosts.map(n=>({n,reads:n.diagnostics().resourceReads,start:n._presentationStart,elapsed:n._flowElapsedMs,bitmaps:n._frameBitmaps.slice(),canvas:n._canvas}));
   return flowHosts.map(n=>({key:n._data.placementId,source:n._data.source,layout:n._data.layout,frames:n._data.frames.map(f=>f.frame),diagnostics:n.diagnostics()}));
  });
  assert.equal(result.length,count);for(const f of result){assert.equal(f.diagnostics.state,'ready');assert.equal(f.source.flow,2);assert.equal(f.frames.length,6);assert.ok(f.layout.canvasHeight<=2048);}
  await page.setViewportSize({width:1078,height:720});await page.waitForTimeout(350);
  const after=await page.evaluate(()=>flowBefore.map(b=>({state:b.n.diagnostics().state,reads:b.n.diagnostics().resourceReads,oldReads:b.reads,
   sameClock:b.n._presentationStart===b.start,advanced:b.n._flowElapsedMs>b.elapsed,sameCanvas:b.n._canvas===b.canvas,sameBitmaps:b.n._frameBitmaps.every((v,i)=>v===b.bitmaps[i]),
   elapsed:b.n._flowElapsedMs,canvas:{w:b.n._canvas.width,h:b.n._canvas.height},layout:b.n._validated.layout})));
  for(const a of after){assert.equal(a.state,'ready');assert.equal(a.reads,a.oldReads);assert.ok(a.sameClock&&a.advanced&&a.sameCanvas&&a.sameBitmaps);}
  await page.screenshot({path:`${dir}/pwa-${mapId}-${report.arrivals.length}.png`});
  report.arrivals.push({mapId,result,after});
 }
 await inspect(ids[0],2);await travel(2);await inspect(ids[1],3);
 const detached=await page.evaluate(()=>{window.departedFlow=flowHosts.slice();return departedFlow.length;});assert.equal(detached,3);
 await travel(3);await inspect(ids[0],2);await page.waitForTimeout(50);
 const release=await page.evaluate(()=>departedFlow.map(n=>({connected:n.isConnected,bitmaps:n._frameBitmaps.length,canvasPixels:n._canvas.width*n._canvas.height,raf:n._animFrame})));
 for(const r of release){assert.equal(r.connected,false);assert.equal(r.bitmaps,0);assert.equal(r.canvasPixels,0);assert.equal(r.raf,null);}
 report.release=release;await writeFile(dir+'/pwa.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({arrivals:report.arrivals.map(a=>[a.mapId,a.result.length]),released:release.length,bundleId:canonical.bundleId}));
});
