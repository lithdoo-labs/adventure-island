import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { startFieldServer } from '../../../src/presentation/components/ms-field/test/harness.mjs';
import { createNpcRuntime,advanceNpcRuntime } from '../systems/adventure-map/npc/npc-runtime-state.mjs';
import { createNpcVisualAllocator } from '../systems/adventure-map/npc/npc-visual-identity.mjs';
import { buildNpcProjection } from '../systems/adventure-map/npc/npc-projection.mjs';
import { buildNpcRenderNodes } from '../systems/adventure-map/npc/npc-render-tree.mjs';
const {chromium}=createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json',import.meta.url))('playwright');
const proof=JSON.parse(await readFile('design/references/M8.7-DR02-ISOLATED-CONTENT-VERIFICATION.json','utf8'));
const planBytes=await readFile(proof.plans.path);assert.equal(createHash('sha256').update(planBytes).digest('hex'),proof.plans.sha256);
const plans=JSON.parse(planBytes),images={};
const resources=[...new Map(plans.flatMap(p=>p.resourceManifest.map(r=>[r.namespace+'/'+r.key,r]))).values()];
for(const r of resources){
  const source=r.namespace==='resource.Npc'?`[resource]Npc/${r.key}.png`:`[resource]NpcUi/${r.key.replace('npc-ui/quest-marker/','npcUi/UIWindow/QuestIcon/').replace('npc-ui/mapletv/media/','npcUi/MapleTV/TVmedia/').replace('npc-ui/mapletv/off/','npcUi/MapleTV/TVoff/')}.png`;
  const bytes=await readFile('.work/m87-dr01/first-v4/[FSDB]adventure/'+source);
  assert.equal('sha256:'+createHash('sha256').update(bytes).digest('hex'),r.contentVersion);
  images[r.namespace+'/'+r.key]={body:bytes.toString('base64'),contentVersion:r.contentVersion};
}
const allocator=createNpcVisualAllocator();let epoch=0;
function fixture(templateId,{flipX=null,semantic='available',ticks=9}={}) {
  const plan=plans.find(p=>p.placements.some(x=>!x.hidden&&x.templateId===templateId));assert.ok(plan,templateId);
  const placement=plan.placements.find(p=>!p.hidden&&p.templateId===templateId),scene=allocator.createScene(++epoch),reservation=scene.prepareBindings(plan.placements.filter(p=>!p.hidden).map(p=>p.placementId));scene.commitBindings(reservation);
  let state=createNpcRuntime(plan);state=advanceNpcRuntime(plan,state,{ticks,batch:{mapId:plan.mapId,expectedPlanStamp:plan.compatibilityStamp,expectedContextRevision:0,revision:1,
    changes:[{placementId:placement.placementId,markerCandidates:semantic==='none'?[]:[semantic]}]}});
  const projection=buildNpcProjection({plan,state,bindings:reservation.bindings,sceneEpoch:epoch,sequence:0});
  const nodes=buildNpcRenderNodes(projection,Object.fromEntries(projection.descriptors.map((d,i)=>[d.placementId,i+10])));
  const selected=nodes.find(n=>n.children[0].data.templateId===templateId);
  const result=structuredClone(nodes).map(n=>({...n,attrs:{...n.attrs,'world-x':n.key===selected.key?'500':'5000','world-y':n.key===selected.key?'690':'5000'}}));
  if(flipX!==null)result.find(n=>n.key===selected.key).children[0].data.bodyClip.flipX=flipX;
  return {mapId:plan.mapId,sceneEpoch:epoch,nodes:result,selectedKey:selected.key,bodyKey:selected.children[0].key,resources:plan.resourceManifest.length};
}
async function setup(t,{fontFailure=false,holdFont=false}={}) {
  const server=await startFieldServer({index:new Map(),scriptBytes:new Uint8Array()});t.after(()=>server.close());
  const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1000,height:900},deviceScaleFactor:1});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));await page.goto(server.origin);
  await page.evaluate(({fontFailure,holdFont})=>{
    window.nativeFontFace=FontFace;window.fontCalls=[];
    if(fontFailure||holdFont){window.fontFailure=fontFailure;let release;window.fontGate=new Promise(r=>release=r);window.releaseFont=release;
      window.FontFace=class extends nativeFontFace{constructor(family,source){super(family,source);this.originalSource=source;}
        async load(){fontCalls.push(this.originalSource);if(holdFont)await fontGate;if(window.fontFailure)throw Error('controlled missing local face');return super.load();}};}
  },{fontFailure,holdFont});
  for(const name of ['ms-viewport','ms-avatar','ms-skill-visual','ms-mob','ms-npc','ms-field'])await page.addScriptTag({content:await readFile(`components/${name}/browser/${name}.browser.js`,'utf8')});
  const admissionCode=await readFile('../../src/presentation/components/ms-npc/src/admission.mjs','utf8');
  await page.evaluate(async({images,admissionCode})=>{
    const admissionUrl=URL.createObjectURL(new Blob([admissionCode],{type:'text/javascript'}));window.admission=await import(admissionUrl);URL.revokeObjectURL(admissionUrl);
    const {WebProjector}=await import('/packages/renderer/dist/internal/web-projector.js');
    Object.assign(window,{images,reads:[],failKeys:new Set(),failures:[],gates:new Map()});
    window.hold=key=>{let release;const promise=new Promise(r=>release=r);gates.set(key,{promise,release});};
    window.release=key=>{gates.get(key)?.release();gates.delete(key);};
    const client={resource:async(_db,ns,key)=>{const id=ns+'/'+key;reads.push(id);await gates.get(id)?.promise;
      if(failKeys.has(id))throw Error('controlled NPC resource failure');const row=images[id];if(!row)throw Error('outside adopted NPC closure: '+id);
      return {bytes:Uint8Array.from(atob(row.body),c=>c.charCodeAt(0)),mime:'image/png',contentVersion:row.contentVersion};}};
    window.client=client;
    window.projector=new WebProjector({document,resourceClient:client,reportFailure:e=>failures.push(e.message)});
    window.resetProjector=()=>{window.projector=new WebProjector({document,resourceClient:client,reportFailure:e=>failures.push(e.message)});};
    const probeViewportAttrs={'min-width':'1000','max-width':'1000','min-height':'900','max-height':'900'};
    window.render=(fixture,extras=[])=>{window.current=fixture;const root={key:'viewport',tag:'ms-viewport-frame',attrs:probeViewportAttrs,data:{},children:[{key:'scene:'+fixture.mapId+':'+fixture.sceneEpoch,
      tag:'ms-scene-view',attrs:{'camera-x':'0','camera-y':'0',visible:'true'},data:{mapId:fixture.mapId,pixelSnap:'round'},children:[...fixture.nodes,...extras]}]};
      projector.reevaluate({read:()=>({sessionId:'m87-render',subsystems:[{subsystemKey:'game',generation:1,eligible:true,domains:[{domainId:'map',zIndex:0,roots:[root]}]}]})},()=>{});};
    window.selected=()=>[...document.querySelectorAll('ms-npc')].find(e=>e._data?.presentation.bodyKey===current.bodyKey);
    window.diag=()=>document.querySelector('ms-viewport-frame').diagnostics({includeResources:true});
    window.retry=()=>document.querySelector('ms-viewport-frame').shadowRoot.querySelector('button').click();
    window.teardown=()=>projector.teardown();
    window.renderTarget=fixture=>{
      window.targetProjector=new WebProjector({document,resourceClient:client,reportFailure:e=>failures.push(e.message)});
      // A real source/target pair belongs to one projector resource capability.
      targetProjector.resources=projector.resources;
      const root={key:'target-viewport',tag:'ms-viewport-frame',attrs:probeViewportAttrs,data:{},children:[{key:'target-scene:'+fixture.sceneEpoch,tag:'ms-scene-view',
        attrs:{'camera-x':'0','camera-y':'0',visible:'true'},data:{mapId:fixture.mapId,pixelSnap:'round'},children:fixture.nodes}]};
      targetProjector.reevaluate({read:()=>({sessionId:'m87-target',subsystems:[{subsystemKey:'target',generation:1,eligible:true,domains:[{domainId:'target-map',zIndex:1,roots:[root]}]}]})},()=>{});
    };
    window.comparePixels=async()=>{
      const e=selected(),d=e._data,s=e._state,result=[];
      for(const layer of ['body','media','banner','marker']){
        const canvas=e._layers[layer];if(canvas.hidden){result.push({layer,hidden:true,width:canvas.width});continue;}
        const frame=layer==='body'?d.bodyClip.frames[s.bodyFrame]:layer==='media'?d.screenPlan.media.frames[s.mediaFrame]:layer==='banner'?d.screenPlan.banner:d.markerClips[s.markerSemantic].frames[s.markerFrame];
        const row=images[frame.resource.namespace+'/'+frame.resource.key],bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(row.body),c=>c.charCodeAt(0))],{type:'image/png'}));
        const expected=document.createElement('canvas');expected.width=canvas.width;expected.height=canvas.height;const ctx=expected.getContext('2d');ctx.imageSmoothingEnabled=false;
        let offset=[0,0];if(layer==='media')offset=d.screenPlan.mediaOffset;if(layer==='banner')offset=d.screenPlan.bannerOffset;
        if(layer==='marker'){const c=d.markerClips[s.markerSemantic];offset=[-(c.bounds.left+c.bounds.right)/2,d.bodyClip.bounds.top-8-c.bounds.bottom];}
        ctx.translate(offset[0]-parseFloat(canvas.style.left),offset[1]-parseFloat(canvas.style.top));if(layer==='body'&&d.bodyClip.flipX)ctx.scale(-1,1);
        ctx.drawImage(bitmap,-frame.origin[0],-frame.origin[1]);bitmap.close();
        const actual=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data,wanted=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        result.push({layer,hidden:false,width:canvas.width,height:canvas.height,equal:actual.every((v,i)=>v===wanted[i]),nonzero:actual.some((v,i)=>i%4===3&&v),
          left:canvas.style.left,top:canvas.style.top,frame:frame.resource.key,partialAlpha:actual.some((v,i)=>i%4===3&&v>0&&v<255)});
      }
      const name=e._layers.name,rgba=name.width?name.getContext('2d').getImageData(0,0,name.width,name.height).data:[];
      return {layers:result,name:{hidden:name.hidden,width:name.width,height:name.height,yellow:[...rgba].some((v,i)=>i%4===0&&v>200&&rgba[i+1]>200&&rgba[i+2]<10),
        face:e._fontOwner.diagnostics().face},paints:e._paints};
    };
  },{images,admissionCode});return page;
}
const ready=async p=>{await p.waitForFunction(()=>['ready','error'].includes(diag().preparation.state),{},{timeout:10000});
  const status=await p.evaluate(()=>({state:diag().preparation.state,error:diag().preparation.error,nodes:[...document.querySelectorAll('ms-npc')].filter(e=>e._error).map(e=>({template:e._data?.templateId,error:e._error}))}));
  assert.equal(status.state,'ready',JSON.stringify(status));};
const evidence='.work/m87-dr04';await mkdir(evidence,{recursive:true});

test('real classic Field renders ordinary/flip/float/stone/default/hidden-name and all four local TVs with source pixels',async t=>{
  const page=await setup(t),results=[];
  const ordinary=plans.flatMap(p=>p.placements).find(p=>!p.hidden&&p.flipX).templateId;
  const hiddenName=Object.entries((await import('../../../src/presentation/components/ms-npc/src/permissions.mjs')).NPC_RENDER_CATALOG.templates).find(([,t])=>t.namePlan.hideName)[0];
  for(const [tid,flipX] of [[ordinary,false],[ordinary,true],['2012003',null],['9040004',null],[hiddenName,null],['9250023',null],['9250024',null],['9250046',null],['9270004',null]]){
    const f=fixture(tid,{flipX});await page.evaluate(f=>render(f),f);await ready(page);
    const pixels=await page.evaluate(()=>comparePixels());assert.ok(pixels.layers.filter(l=>!l.hidden).every(l=>l.equal),tid);
    assert.ok(pixels.layers.some(l=>l.layer==='body'&&l.nonzero),tid);assert.equal(await page.locator('ms-npc').count(),f.nodes.length);
    if(tid.startsWith('925')||tid==='9270004'){assert.equal(pixels.name.hidden,true);assert.equal(pixels.layers.filter(l=>!l.hidden).length,4);}
    if(tid===hiddenName)assert.equal(pixels.name.hidden,true);
    if(!pixels.name.hidden){assert.ok(pixels.name.yellow);assert.ok(['Microsoft YaHei','PingFang SC','Noto Sans CJK SC'].includes(pixels.name.face));}
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('ms-npc')].every(e=>e.children.length===0&&e.shadowRoot.querySelectorAll('canvas').length===5&&getComputedStyle(e).pointerEvents==='none')));
    results.push({templateId:tid,flipX,pixels,resources:await page.evaluate(()=>diag().resources),mapTask:await page.evaluate(()=>diag().preparation.npcTask)});
    if(['2012003','9040004','9250023'].includes(tid))await page.screenshot({path:`${evidence}/${tid}.png`});
  }
  assert.ok(results.some(r=>r.pixels.layers.some(l=>l.partialAlpha)),'source PNG partial alpha is retained');
  assert.equal(await page.evaluate(()=>failures.length),0);await page.evaluate(()=>teardown());
  await writeFile(`${evidence}/pixels.json`,JSON.stringify(results,null,2));
});

test('potential markers are ready up front; hot visual-state changes preserve all owners and perform zero reads/decodes',async t=>{
  const page=await setup(t),f=fixture('2071000');await page.evaluate(f=>render(f),f);await ready(page);
  await page.evaluate(()=>{window.oldNodes=[...document.querySelectorAll('ms-world-item,ms-npc')];window.before={reads:reads.length,decodes:diag().resources.decodes};});
  for(const [i,semantic] of ['in-progress','ready','none','available'].entries()){
    await page.evaluate(({semantic,i})=>{const node=current.nodes.find(n=>n.key===current.selectedKey),body=node.children[0],s=JSON.parse(body.attrs['visual-state']);
      s.sequence=i+1;s.markerSemantic=semantic;s.markerPhaseMs=0;s.markerFrame=semantic==='none'?null:0;body.attrs['visual-state']=JSON.stringify(s);render(current);},{semantic,i});await ready(page);
    const pixels=await page.evaluate(()=>comparePixels());assert.ok(pixels.layers.filter(l=>!l.hidden).every(l=>l.equal));
  }
  assert.equal(await page.evaluate(()=>oldNodes.every((n,i)=>n===document.querySelectorAll('ms-world-item,ms-npc')[i])),true);
  assert.equal(await page.evaluate(()=>reads.length===before.reads&&diag().resources.decodes===before.decodes),true);
  const stateBefore=await page.evaluate(()=>JSON.stringify(selected()._state));
  await page.mouse.click(500,500);for(const key of ['ArrowUp','c','x','v'])await page.keyboard.press(key);
  assert.equal(await page.evaluate(()=>JSON.stringify(selected()._state)),stateBefore);
  const before=await page.evaluate(()=>before);await page.evaluate(()=>teardown());
  await writeFile(`${evidence}/hot-switch.json`,JSON.stringify(before,null,2));
});

test('missing explicit fonts fail scene readiness; Retry keeps phases and empty maps never request fonts',async t=>{
  const page=await setup(t,{fontFailure:true}),f=fixture('2071000');await page.evaluate(f=>render(f),f);
  await page.waitForFunction(()=>diag().preparation.state==='error');assert.match(await page.evaluate(()=>diag().preparation.error),/NPC_FONT_UNAVAILABLE/);
  const phase=await page.evaluate(()=>selected()._state.bodyPhaseMs);assert.ok(phase>0);
  assert.equal(await page.evaluate(()=>diag().resources.refs),0);
  await page.evaluate(()=>{window.fontFailure=false;retry();});await ready(page);
  assert.equal(await page.evaluate(()=>selected()._state.bodyPhaseMs),phase);
  const empty=plans.find(p=>p.placements.length===0),calls=await page.evaluate(()=>fontCalls.length);
  await page.evaluate(f=>render(f),{mapId:empty.mapId,sceneEpoch:++epoch,nodes:[]});await ready(page);
  assert.equal(await page.evaluate(()=>fontCalls.length),calls);assert.equal(await page.evaluate(()=>diag().preparation.npcTask.images),0);
  await page.evaluate(()=>teardown());
  assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('M87NpcFont')).length),0);
});

test('delayed resources render only the newest visual state; stale sequence fails and Retry cannot reset the chosen phase',async t=>{
  const page=await setup(t),f=fixture('2071000'),body=f.nodes.find(n=>n.key===f.selectedKey).children[0],frame=body.data.bodyClip.frames[0];
  const key=frame.resource.namespace+'/'+frame.resource.key;
  await page.evaluate(({f,key})=>{hold(key);render(f);},{f,key});await page.waitForFunction(()=>reads.length>0);
  await page.evaluate(()=>{const b=current.nodes.find(n=>n.key===current.selectedKey).children[0],s=JSON.parse(b.attrs['visual-state']);
    s.sequence=5;s.markerSemantic='ready';s.markerPhaseMs=300;s.markerFrame=2;b.attrs['visual-state']=JSON.stringify(s);render(current);});
  await page.evaluate(key=>release(key),key);await ready(page);assert.equal(await page.evaluate(()=>selected()._state.sequence),5);
  const pixels=await page.evaluate(()=>comparePixels());assert.ok(pixels.layers.filter(l=>!l.hidden).every(l=>l.equal));
  await page.evaluate(()=>{const b=current.nodes.find(n=>n.key===current.selectedKey).children[0],s=JSON.parse(b.attrs['visual-state']);s.sequence=4;b.attrs['visual-state']=JSON.stringify(s);render(current);});
  await page.waitForFunction(()=>diag().preparation.state==='error');assert.equal(await page.evaluate(()=>diag().resources.refs),0);
  await page.evaluate(()=>teardown());
});

test('world foreground occludes body, name and marker as one actor overlay group',async t=>{
  const page=await setup(t),f=fixture('2071000');await page.evaluate(f=>render(f),f);await ready(page);
  const points=await page.evaluate(()=>{
    const result=[];for(const key of ['body','name','marker']){
      const c=selected()._layers[key],pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data,r=c.getBoundingClientRect();
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]===255){const n=(i-3)/4;result.push({layer:key,x:Math.floor(r.x+n%c.width),y:Math.floor(r.y+Math.floor(n/c.width))});break;}
    }return result;
  });assert.equal(points.length,3);
  await page.evaluate(async()=>{
    const c=document.createElement('canvas');c.width=1000;c.height=900;const ctx=c.getContext('2d');ctx.fillStyle='#00aa55';ctx.fillRect(0,0,1000,900);
    const body=c.toDataURL('image/png').split(',')[1],bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0));
    const digest=await crypto.subtle.digest('SHA-256',bytes),version='sha256:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    images['resource.Map/obj/m87-foreground']={body,contentVersion:version};
    const foreground={key:'foreground',tag:'ms-map-batch',attrs:{'stack-rank':'100000',visible:'true'},children:[],
      data:{batchId:'foreground',bounds:{x:0,y:0,w:1000,h:900},depthInterval:{min:1,max:1},sprites:{pages:{p:{resource:{namespace:'resource.Map',key:'obj/m87-foreground',contentVersion:version},width:1000,height:900}},
        items:{s:{page:'p',source:{x:0,y:0,w:1000,h:900},origin:[0,0]}}},placements:[{placementId:'obj:cover',kind:'obj',sprite:'s',x:0,y:0,flip:false,opacity:255,
        order:{depth:1,tieOrder:0},provenance:{mapId:current.mapId,group:'obj',sourceOrder:0}}]}};
    render(current,[foreground]);
  });await ready(page);
  const capture=await page.screenshot({path:`${evidence}/foreground.png`});
  const colors=await page.evaluate(async({body,points})=>{const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(body),c=>c.charCodeAt(0))],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
    return points.map(p=>({layer:p.layer,color:[...ctx.getImageData(p.x,p.y,1,1).data]}));},{body:capture.toString('base64'),points});
  assert.ok(colors.every(p=>JSON.stringify(p.color)==='[0,170,85,255]'),JSON.stringify(colors));
  await writeFile(`${evidence}/foreground.json`,JSON.stringify({points,colors},null,2));await page.evaluate(()=>teardown());
});

test('declared target failure releases only target references, preserves source, and retries without another NPC domain or skill cache',async t=>{
  const page=await setup(t),source=fixture('2071000'),target=fixture('2010000'),sourcePlan=plans.find(p=>p.mapId===source.mapId),targetPlan=plans.find(p=>p.mapId===target.mapId);
  const sourceIds=new Set(sourcePlan.resourceManifest.map(r=>r.namespace+'/'+r.key));
  const bad=targetPlan.resourceManifest.find(r=>!sourceIds.has(r.namespace+'/'+r.key));assert.ok(bad);
  const key=bad.namespace+'/'+bad.key;await page.evaluate(f=>render(f),source);await ready(page);
  await page.evaluate(({target,key})=>{
    window.sourceFrame=document.querySelector('ms-viewport-frame');window.sourceBody=selected();window.sourceBefore={refs:diag().resources.refs,phase:sourceBody._state.bodyPhaseMs,paints:sourceBody._paints};
    window.cancelTarget=admission.declareNpcTarget(projector.resources,sourceFrame._preparation,{mapId:target.mapId,sceneEpoch:target.sceneEpoch,planStamp:target.nodes[0].children[0].data.planStamp});
    failKeys.add(key);renderTarget(target);window.targetFrame=[...document.querySelectorAll('ms-viewport-frame')].find(f=>f!==sourceFrame);
  },{target,key});
  await page.waitForFunction(()=>targetFrame.diagnostics().preparation.state==='error');
  await page.waitForFunction(()=>sourceFrame.diagnostics({includeResources:true}).resources.refs===sourceBefore.refs);
  assert.equal(await page.evaluate(()=>sourceFrame.diagnostics().preparation.state==='ready'&&sourceBody.isConnected&&sourceBody._state.bodyPhaseMs===sourceBefore.phase&&sourceBody._paints===sourceBefore.paints),true);
  await page.evaluate(key=>{failKeys.delete(key);targetFrame.shadowRoot.querySelector('button').click();},key);
  await page.waitForFunction(()=>targetFrame.diagnostics().preparation.state==='ready');
  assert.equal(await page.evaluate(()=>admission.npcAdmissionDiagnostics(projector.resources).domains),2);
  assert.equal(await page.evaluate(()=>Object.keys(diag().resources.decodesByNamespace).every(ns=>['resource.Npc','resource.NpcUi'].includes(ns))),true);
  await page.evaluate(()=>{targetProjector.teardown();cancelTarget();teardown();});
  assert.equal(await page.evaluate(()=>admission.npcAdmissionDiagnostics(projector.resources).domains),0);
  assert.equal(await page.evaluate(()=>sourceFrame.getRenderResourceService().diagnostics().refs),0);
  assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('M87NpcFont')).length),0);
});

test('close while font is delayed ignores late work and high-DPR oversized TV rejects then recovers on Retry',async t=>{
  const page=await setup(t,{holdFont:true}),f=fixture('2071000');await page.evaluate(f=>render(f),f);
  await page.waitForFunction(()=>fontCalls.length>0);await page.evaluate(()=>{window.oldFrame=document.querySelector('ms-viewport-frame');window.retired=selected();teardown();releaseFont();});
  await page.waitForFunction(()=>oldFrame.getRenderResourceService().diagnostics().refs===0);
  assert.equal(await page.evaluate(()=>retired._bitmaps===null&&retired._layers.body.width===0),true);
  assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('M87NpcFont')).length),0);
  const tv=fixture('9250024');await page.evaluate(f=>{resetProjector();Object.defineProperty(window,'devicePixelRatio',{value:4,configurable:true});render(f);},tv);
  await page.waitForFunction(()=>['ready','error'].includes(diag().preparation.state));assert.equal(await page.evaluate(()=>diag().preparation.state),'error');
  assert.match(await page.evaluate(()=>diag().preparation.error),/RESOURCE_LIMIT NPC Canvas/);
  await page.evaluate(()=>{Object.defineProperty(window,'devicePixelRatio',{value:1,configurable:true});retry();});await ready(page);
  const pixels=await page.evaluate(()=>comparePixels());assert.ok(pixels.layers.filter(l=>!l.hidden).every(l=>l.equal));await page.evaluate(()=>teardown());
});

test('formal viewport target task cancels on resource-client replacement and ignores its late PNG result',async t=>{
  const page=await setup(t),source=fixture('2071000'),target=fixture('2010000');
  const a=plans.find(p=>p.mapId===source.mapId),b=plans.find(p=>p.mapId===target.mapId);
  const sourceKeys=new Set(a.resourceManifest.map(r=>r.namespace+'/'+r.key));
  const image=b.resourceManifest.find(r=>!sourceKeys.has(r.namespace+'/'+r.key)),key=image.namespace+'/'+image.key;
  await page.evaluate(f=>render(f),source);await ready(page);
  await page.evaluate(({source,target,key})=>{
    window.oldFrame=document.querySelector('ms-viewport-frame');window.oldService=oldFrame.getRenderResourceService();
    window.oldRefs=oldService.diagnostics().refs;window.ownerEvents=[];
    hold(key);oldFrame.receiveRenderData({npcSource:{planStamp:source.nodes[0].children[0].data.planStamp,sceneEpoch:source.sceneEpoch},
      npcPreparation:{token:'replacement-test',planStamp:target.nodes[0].children[0].data.planStamp,sceneEpoch:target.sceneEpoch}});
    window.oldTarget=oldFrame._npcTarget;
  },{source,target,key});
  await page.waitForFunction(key=>reads.includes(key),key);
  await page.evaluate(()=>{
    oldFrame.receiveRenderContext({...oldFrame._context,resources:Object.create(oldFrame._context.resources),
      emitCustomEvent:(name,data,options)=>ownerEvents.push({name,data,options})});
  });
  assert.equal(await page.evaluate(()=>oldFrame._npcTarget===null&&oldFrame._npcRequest===null),true);
  assert.equal(await page.evaluate(()=>ownerEvents.filter(e=>e.name==='npc.preparation'&&e.data.token==='replacement-test'&&e.data.state==='error').length),1);
  await page.evaluate(key=>release(key),key);
  await page.waitForFunction(()=>oldService.diagnostics().refs<=oldRefs);
  assert.equal(await page.evaluate(()=>ownerEvents.some(e=>e.name==='npc.preparation'&&e.data.state==='ready')),false);
  await page.evaluate(()=>teardown());
});
