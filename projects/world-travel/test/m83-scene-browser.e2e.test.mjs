import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {startFieldServer} from '../../../src/presentation/components/ms-field/test/harness.mjs';
import {buildCanonicalAdventureAvatarContent} from '../scripts/pwa/read-adventure-fsdb.mjs';
import {projectAvatarFromPlan} from '../../../src/presentation/components/ms-avatar/src/plan-projection.mjs';
import {glyphPlan,glyphResources,numberOutcome} from './m83-number-fixture.mjs';
import {createDamageNumberProjection} from '../systems/adventure-map/presentation/combat/damage-number-projection.mjs';
const {chromium}=createRequire(new URL('../../../frameworks/loom-realm/apps/pwa/package.json',import.meta.url))('playwright');
test('DR-07 actual WebProjector handshake, cold/Retry/zero size, warm feedback and renderer rebuild', {timeout:90000},async t=>{
  const built=await buildCanonicalAdventureAvatarContent(),avatar=projectAvatarFromPlan(built.plan,{expressionPlans:built.feedbackPlans});
  const resources=[...glyphResources,...built.entries.filter(e=>e.kind==='resource').map(e=>({namespace:e.namespace,key:e.key,bytes:e.bytes.toString('base64'),contentVersion:Object.values(avatar.data.sprites.pages).find(p=>p.resource.namespace===e.namespace&&p.resource.key===e.key).resource.contentVersion}))];
  const number=createDamageNumberProjection(glyphPlan).project([{outcome:numberOutcome(200),ageMs:20}]).nodes[0];
  const server=await startFieldServer({index:new Map(),scriptBytes:new Uint8Array()});t.after(()=>server.close());
  const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:800,height:600}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(server.origin);
  for(const name of ['ms-field','ms-skill-visual','ms-viewport'])await page.addScriptTag({content:await readFile(new URL(`../../../src/presentation/components/${name}/browser/${name}.browser.js`,import.meta.url),'utf8')});
  const business=await Promise.all(['../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs','systems/adventure-map/presentation/scene-presentation-gate.mjs'].map(p=>readFile(new URL(`../${p}`,import.meta.url),'utf8')));
  await page.addScriptTag({content:`(()=>{${business.map(s=>s.replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n')}\nwindow.createScenePresentationGate=createScenePresentationGate;window.sceneEventFromOwnerPublication=sceneEventFromOwnerPublication;})();`});
  await page.evaluate(async({avatar,resources,glyphPlan,number})=>{
    const {WebProjector}=await import('/packages/renderer/dist/internal/web-projector.js');
    const png=document.createElement('canvas');png.width=png.height=2;png.getContext('2d').fillRect(0,0,2,2);const fixtureBytes=new Uint8Array(await(await new Promise(r=>png.toBlob(r))).arrayBuffer());
    window.events=[];window.failures=[];window.reads=0;window.releases=[];window.failResource=false;
    const resourceClient={resource:async(db,ns,key,version)=>{reads++;if(key==='delayed')await new Promise(r=>releases.push(r));if(key==='failure'&&failResource)throw Error('fixture resource failure');const r=resources.find(r=>r.namespace===ns&&r.key===key);return {bytes:r?Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0)):fixtureBytes,mime:'image/png',contentVersion:version};}};
    window.makeProjector=()=>new WebProjector({document,resourceClient,reportFailure:e=>failures.push(e.message)});
    window.projector=makeProjector();window.gate=createScenePresentationGate();let b=gate.prepare('scene',0);gate.commit(b);window.binding=b;
    window.avatar=avatar;window.number=number;window.extras=[];window.eligible=true;
    window.effect=(key,resourceKey)=>({key,tag:'ms-effect',attrs:{'world-x':'100','world-y':'100','stack-rank':'3',visible:'true',facing:'left','frame-index':'0','elapsed-ms':'0'},data:{clip:{sourceFacing:'left',playback:{mode:'hold'},frames:[{width:2,height:2,origin:[0,0],durationMs:100,resource:{namespace:'resource.Skill',key:resourceKey,contentVersion:`sha256:${'a'.repeat(64)}`}}]}},children:[]});
    window.render=()=>projector.reevaluate({read:()=>({sessionId:'scene-test',subsystems:[{subsystemKey:'game',generation:1,eligible:true,domains:[
      {domainId:'resources',zIndex:0,roots:[{key:'resources',tag:'ms-skill-resources',attrs:{},data:{resources:glyphPlan.map(({width,height,resource})=>({width,height,resource}))},children:[]}]},
      {domainId:'map',zIndex:1,roots:[{key:'viewport:frame',tag:'ms-viewport-frame',attrs:{},data:{presentation:binding},children:[{key:'scene',tag:'ms-scene-view',attrs:{'camera-x':'0','camera-y':'0',visible:'true'},data:{mapId:'1',pixelSnap:'round'},children:[{key:'body',tag:'ms-world-item',attrs:{'world-x':'200','world-y':'220','stack-rank':'1',visible:'true'},data:{actorVisualId:'player',anchor:'feet'},children:[window.avatar]},...extras]}]}]}]}].filter(()=>window.eligible)})},raw=>{
        if(raw.options?.channel!=='adventure.scene')return;
        const e=sceneEventFromOwnerPublication({channel:raw.options.channel,type:raw.name,payload:{data:raw.data,domainId:raw.domainId,targetKey:raw.targetKey},source:{subsystemKey:raw.subsystemKey}},'game');
        events.push(e);queueMicrotask(()=>gate.receive(e,next=>{binding=next;queueMicrotask(render);}));
      });
    render();window.ready=()=>gate.ready&&document.querySelector('ms-viewport-frame')?.diagnostics().preparation.state==='ready';
    window.status=()=>({gate:gate.diagnostics(),viewport:document.querySelector('ms-viewport-frame')?.diagnostics(),events});
  },{avatar,resources,glyphPlan,number});
  await page.waitForFunction(()=>ready(),null,{timeout:15000});
  const initial=await page.evaluate(()=>({gate:gate.diagnostics(),reads,events:[...events]}));assert.equal(initial.events[0].name,'scene.presentation.request');
  assert.equal(initial.events.filter(e=>e.name==='scene.presentation')[0].data.state,'loading');
  await page.evaluate(()=>{window.avatar={...avatar,attrs:{...avatar.attrs,expression:'hit',action:'alert'}};extras=[{...number,attrs:{...number.attrs,'stack-rank':'2'}}];render();});
  await page.waitForFunction(()=>document.querySelector('ms-damage-number')?.getAttribute('data-render-state')==='ready'&&document.querySelector('ms-avatar')?.getAttribute('data-action')==='alert');
  await page.evaluate(()=>{extras=[];render();});await page.waitForFunction(()=>ready());
  assert.equal(await page.evaluate(()=>reads),initial.reads);assert.equal(await page.evaluate(()=>events.length),initial.events.length);
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');v.style.width='0px';v.style.height='0px';});
  await page.waitForFunction(()=>!gate.ready&&document.querySelector('ms-viewport-frame').diagnostics().state==='pending');
  await page.evaluate(()=>{const v=document.querySelector('ms-viewport-frame');v.style.width='100%';v.style.height='100%';});await page.waitForFunction(()=>ready());
  const zeroAttempt=await page.evaluate(()=>gate.diagnostics().attempt);assert.ok(zeroAttempt>initial.gate.attempt);
  await page.evaluate(()=>{extras=[effect('cold','delayed')];render();});await page.waitForFunction(()=>!gate.ready&&releases.length>0);
  const cold=await page.evaluate(()=>gate.diagnostics());assert.ok(cold.attempt>zeroAttempt);
  // Remove cold work, then fail a different resource before the old promise returns.
  await page.evaluate(()=>{failResource=true;extras=[effect('broken','failure')];render();});
  await page.waitForFunction(()=>gate.diagnostics().state==='error');
  await page.evaluate(()=>{for(const r of releases.splice(0))r();});
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame').diagnostics().preparation.state==='error');assert.equal(await page.evaluate(()=>gate.ready),false);
  await page.evaluate(()=>{failResource=false;document.querySelector('ms-viewport-frame').shadowRoot.querySelector('button').click();});await page.waitForFunction(()=>ready());
  const retry=await page.evaluate(()=>gate.diagnostics());assert.ok(retry.attempt>cold.attempt);
  await page.evaluate(()=>{extras=[];render();});await page.waitForFunction(()=>ready());
  // Same-capability host reconnect increments the external counter and must handshake.
  const prior=await page.evaluate(()=>gate.diagnostics());
  await page.evaluate(()=>{window.sameHost=document.querySelector('ms-viewport-frame');sameHost.remove();});await page.waitForFunction(()=>!gate.ready);
  await page.evaluate(()=>document.body.append(sameHost));await page.waitForFunction(()=>ready());
  const same=await page.evaluate(()=>gate.diagnostics());assert.ok(same.connection>prior.connection);assert.notEqual(same.binding.bindingId,prior.binding.bindingId);
  await page.evaluate(()=>{window.previousHost=document.querySelector('ms-viewport-frame');eligible=false;render();});
  await page.waitForFunction(()=>!document.querySelector('ms-viewport-frame'));
  await page.evaluate(()=>{eligible=true;render();});await page.waitForFunction(()=>ready());
  const replacement=await page.evaluate(()=>({...gate.diagnostics(),differentHost:previousHost!==document.querySelector('ms-viewport-frame')}));
  assert.equal(replacement.differentHost,true);assert.ok(replacement.connection>same.connection);
  // Full WebProjector recreation creates a genuinely new resource capability.
  await page.evaluate(()=>{window.oldReady=events.filter(e=>e.data.state==='ready').at(-1);window.oldHost=document.querySelector('ms-viewport-frame');projector.teardown();projector=makeProjector();render();});
  await page.waitForFunction(()=>ready());const rebuilt=await page.evaluate(()=>gate.diagnostics());
  assert.equal(rebuilt.connection,1);assert.notEqual(rebuilt.binding.bindingId,same.binding.bindingId);
  assert.equal(await page.evaluate(()=>gate.receive(oldReady,()=>{throw Error('stale ready must not republish');})),false);
  const cleanup=await page.evaluate(()=>({oldSession:oldHost._session,registry:document.querySelector('ms-viewport-frame').diagnostics().presentation.registry}));assert.equal(cleanup.oldSession,null);assert.equal(cleanup.registry.active,1);
  const permutations=await page.evaluate(async()=>{
    const results=[];
    for(const order of ['cdx','cxd','dcx','dxc','xcd','xdc']) {
      const host=document.createElement('ms-viewport-frame'),events=[],context={resources:{resource:async()=>{throw Error('unexpected read');}},emitCustomEvent:(name,data)=>events.push({name,data})};
      for(let i=0;i<order.length;i++) {
        if(order[i]==='c')host.receiveRenderContext(context);
        if(order[i]==='d')host.receiveRenderData({presentation:{sceneRootKey:'fixture',sceneEpoch:0,bindingId:`perm:${order}`}});
        if(order[i]==='x')document.body.append(host);
        await Promise.resolve();if(i<2&&events.some(e=>e.name.startsWith('scene.presentation')))throw Error('premature binding notification');
      }
      if(events.filter(e=>e.name==='scene.presentation.request').length!==1)throw Error('missing binding request');
      host.remove();results.push(order);
    }
    return results;
  });assert.equal(permutations.length,6);
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>failures),[]);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('scene-browser.json',directory),JSON.stringify({initial,zeroAttempt,cold,retry,same,replacement,rebuilt,cleanup,permutations,warmExtraReads:0,warmExtraEvents:0,pageErrors:errors,events:await page.evaluate(()=>events)},null,2)+'\n');
  await page.evaluate(()=>{gate.close();projector.teardown();});
});
