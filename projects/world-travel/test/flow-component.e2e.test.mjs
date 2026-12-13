import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {buildMapProjection} from '../../../src/presentation/projection/map-adapter/build.node.mjs';
import {layoutObjFlowView} from '../../../src/presentation/projection/map-adapter/obj-flow.mjs';
import {projectViewportRelayoutUpdates} from '../systems/adventure-map/presentation/field/viewport-view-projection.mjs';
import {startFieldServer,preparePresentation,openFieldPage,launchChromium,waitFor,SCRIPT_PATH,INSTALLATION_ID,BEARER} from '../../../src/presentation/components/ms-field/test/harness.mjs';

test('synthetic flow=3 retains both-axis phase, depth, decoded frames and retires cleanly',{timeout:60000},async t=>{
 const p=await buildMapProjection({gameRoot:process.cwd(),mapId:'230010001',viewport:{width:800,height:600}});
 const n=structuredClone(p.projection.root.children.find(n=>n.data.source?.policy));
 n.attrs['stack-rank']='1';n.data.source={...n.data.source,flow:3,rx:-20,ry:10,cx:0,cy:0};
 const old=n.data.layout,l=layoutObjFlowView({bounds:{x:old.worldLeft,y:old.worldTop},placement:n.data.source,frameWidth:old.frameWidth,frameHeight:old.frameHeight,
  anchorOffsetX:old.anchorOffsetX,anchorOffsetY:old.anchorOffsetY,viewport:{width:800,height:600},cameraX:-600,cameraY:400});
 n.data.layout=l.layout;n.attrs['world-x']=String(l.worldX);n.attrs['world-y']=String(l.worldY);
 const tree={...p.projection.root,attrs:{'camera-x':'-600','camera-y':'400',visible:'true'},children:[n]};
 const index=new Map(),scriptBytes=await readFile('../../src/presentation/components/ms-field/browser/ms-field.browser.js');
 for(const f of n.data.frames){const r=f.image.resource;index.set(r.namespace+'\0'+r.key,{bytes:await readFile('content/[FSDB]adventure/[resource]Map/'+r.key+'.png'),mime:'image/png',contentVersion:r.contentVersion});}
 index.set('resource.Presentation\0ms-field/ms-field.browser.js',{bytes:scriptBytes,mime:'text/javascript',contentVersion:'sha256:'+createHash('sha256').update(scriptBytes).digest('hex')});
 const server=await startFieldServer({index,scriptBytes});t.after(()=>server.close());
 const prepared=await preparePresentation({origin:server.origin,index,configPath:resolve('../../src/presentation/components/ms-field/presentation.json'),scriptPath:SCRIPT_PATH});
 const chromium=await launchChromium();t.after(()=>chromium.close());const page=await openFieldPage(t,{chromium,origin:server.origin,prepared,installationId:INSTALLATION_ID,bearer:BEARER,viewport:{width:800,height:600}});
 await page.evaluate(tree=>__open(tree),tree);await waitFor(page,()=>document.querySelector('ms-map-object')?.diagnostics().state==='ready','flow3 ready');
 const before=await page.evaluate(()=>{window.flow3=document.querySelector('ms-map-object');return {reads:flow3.diagnostics().resourceReads,start:flow3._presentationStart,elapsed:flow3._flowElapsedMs};});
 const patches=projectViewportRelayoutUpdates([n],{width:1000,height:700},{cameraX:-450,cameraY:320});
 await page.evaluate(({patches,key})=>__update([{op:'update',key,attrs:{set:{'camera-x':'-450','camera-y':'320'}}},...patches.map(p=>({op:'update',...p}))]),{patches,key:tree.key});
 await page.waitForTimeout(150);
 const after=await page.evaluate(()=>({state:flow3.diagnostics().state,reads:flow3.diagnostics().resourceReads,start:flow3._presentationStart,elapsed:flow3._flowElapsedMs,
  x:+flow3.getAttribute('world-x'),y:+flow3.getAttribute('world-y'),layout:flow3._validated.layout,rank:+getComputedStyle(flow3).zIndex}));
 assert.equal(after.state,'ready');assert.equal(after.reads,before.reads);assert.equal(after.start,before.start);assert.ok(after.elapsed>before.elapsed);
 assert.equal(after.x,-450);assert.equal(after.y,320);assert.equal(after.layout.canvasWidth,1000);assert.equal(after.layout.canvasHeight,700);assert.equal(after.rank,1);
 await page.evaluate(()=>__replace([]));await waitFor(page,()=>!flow3.isConnected&&flow3._frameBitmaps.length===0&&flow3._canvas.width===0&&flow3._animFrame===null,'flow3 retired');
 assert.deepEqual(page.__pageErrors,[]);await mkdir('.work/issue70-78',{recursive:true});await writeFile('.work/issue70-78/flow3-lifecycle.json',JSON.stringify({before,after,retired:true},null,2)+'\n');
});
