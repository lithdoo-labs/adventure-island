/** Real browser, shipped bundle, real PNG decode and keyboard. No simulation clock override. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createClientServer,clientRoot} from './serve.mjs';
import {createGameServer} from '../test-hub/serve.mjs';
const game=fileURLToPath(new URL('../../',import.meta.url)),out=join(game,'.work/lrss-combat-browser');await mkdir(out,{recursive:true});
const content=JSON.parse(await readFile(join(clientRoot,'client-content.json'))),build=JSON.parse(await readFile(join(clientRoot,'build-report.json')));
const {chromium}=createRequire(join(game,'loom-realm/apps/pwa/package.json'))('playwright');
const server=createGameServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:1100,height:1000}}),errors=[],expectedAborts=[];
let cancellationScope=new Set();
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('requestfailed',r=>{
 const path=new URL(r.url()).pathname.slice('/play/'.length),failure=r.failure()?.errorText;
 if(failure==='net::ERR_ABORTED'&&cancellationScope.has(path))expectedAborts.push({url:r.url(),reason:'failed preparation releases sibling reads'});
 else errors.push(r.url()+': '+failure);
});page.setDefaultTimeout(20000);
const report={formatVersion:1,browser:browser.version(),contentSha256:build.contentSha256,clientSha256:build.clientSha256,
  status:'running',steps:[],navigation:'Real keyboard only; no relocation, state injection, or clock override.',
  limitations:['two ground maps; no Water','authored ropes in browser; ladder flag/end behavior covered by core fixtures','default browser game entry; classic LoomRealm entry retained']};
const diagnostics=()=>page.evaluate(()=>window.__lrss.diagnostics());
const ready=()=>page.waitForFunction(()=>window.__lrss?.diagnostics().ready,null,{timeout:60000});
async function screenshot(name){await page.screenshot({path:join(out,name+'.png')});}
async function step(name,fn){const row={name};report.steps.push(row);try{row.evidence=await fn();row.status='passed';}catch(e){row.status='failed';row.error=e.stack;throw e;}
  finally{await writeFile(join(out,'run.json'),JSON.stringify(report,null,2)+'\n');console.log(name,row.status);}}
async function click(id){await page.locator('#'+id).click();await ready();}
async function moveX(x){
  await page.locator('#stage').focus();
  const before=(await diagnostics()).state.avatar.movement;if(Math.abs(before.worldX-x)<=3)return;
  const right=before.worldX<x,key=right?'ArrowRight':'ArrowLeft';await page.keyboard.down(key);
  try{await page.waitForFunction(({x,right})=>{const m=window.__lrss.diagnostics().state.avatar.movement;return right?m.worldX>=x-2:m.worldX<=x+2;},{x,right});}
  finally{await page.keyboard.up(key);}
  await page.waitForFunction(()=>Math.abs(window.__lrss.diagnostics().state.avatar.movement.velocityX)<1);
}
async function approachVillagePortal(){
  await moveX(-610);await page.keyboard.press('Space');await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.movement.grounded);
  await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.grounded);
  assert.ok((await diagnostics()).state.avatar.movement.worldY<290,'jump onto the source stepping ledge');
  await page.keyboard.down('ArrowRight');await page.keyboard.press('Space');
  try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.worldX>=-510);}
  finally{await page.keyboard.up('ArrowRight');}
  await page.waitForFunction(()=>{const m=window.__lrss.diagnostics().state.avatar.movement;return m.grounded&&Math.abs(m.velocityX)<1;});
  assert.equal((await diagnostics()).state.avatar.movement.worldY,248);
  await screenshot('06-well-rim');
}
async function catchWellRope(){
  await page.locator('#stage').focus();await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowUp');
  try{await page.waitForFunction(()=>{const m=window.__lrss.diagnostics().state.avatar.movement;return m.mode==='climb'||m.grounded;});}
  finally{await page.keyboard.up('ArrowLeft');await page.keyboard.up('ArrowUp');}
  if((await diagnostics()).state.avatar.movement.mode!=='climb'){
    await moveX(-51);await page.keyboard.down('ArrowUp');await page.keyboard.press('Space');
    try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.mode==='climb');}
    finally{await page.keyboard.up('ArrowUp');}
  }
  assert.equal((await diagnostics()).state.avatar.movement.worldX,-51);
}
async function pixels(){return page.evaluate(()=>[...document.querySelectorAll('.actor')].map(c=>({id:c.dataset.actor,body:c.dataset.body,
  width:c.width,height:c.height,alpha:c.getContext('2d').getImageData(0,0,c.width,c.height).data.filter((n,i)=>i%4===3&&n>0).length})));}
const url='http://127.0.0.1:'+server.address().port+'/';
try{
 await page.goto(url);await ready();assert.ok(page.url().endsWith('/play/'),'normal entry routes to LRSS');
 const initial=await diagnostics(),avatarId=initial.avatarId,firstLife=initial.state.map.mobs[0].id;
 assert.equal(await page.locator('#fixture,#home').count(),0);
 assert.ok(!(await readFile(join(game,'apps/lrss/client.mjs'),'utf8')).includes('.relocate('),'client must not have any relocation path');
 await step('真实地图、普通 Avatar 和 Mob 完成图片绘制',async()=>{
   assert.equal(initial.state.mapId,'222000000');assert.equal(initial.state.avatar.bodyId,'avatar:default');
   assert.ok(initial.presentation.mapStates.every(s=>s.state==='ready'));const p=await pixels();assert.equal(p.length,4);assert.ok(p.every(c=>c.alpha>100));
   assert.ok(initial.resources.decodesByNamespace['resource.Map']>0);assert.ok(initial.resources.decodesByNamespace['resource.Avatar']>0);
   await screenshot('01-avatar');return {pixels:p,resources:initial.resources,mapNodes:initial.presentation.mapStates.length};
 });
 await step('真实键盘行走、跳跃、落地和下蹲',async()=>{
   const x=(await diagnostics()).state.avatar.movement.worldX;await page.keyboard.down('ArrowLeft');
   await page.waitForFunction(x=>window.__lrss.diagnostics().state.avatar.movement.worldX<x-25,x);await page.keyboard.up('ArrowLeft');
   await page.keyboard.press('Space');await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.movement.grounded);
   const air=(await diagnostics()).state.avatar;assert.equal(air.action.name,'jump');await screenshot('02-jump');
   await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.grounded);
   await page.keyboard.down('ArrowDown');await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.action.name==='prone');
   const prone=await pixels();assert.ok(prone[0].alpha>100);await screenshot('03-prone');await page.keyboard.up('ArrowDown');
   await page.locator('summary').click();await moveX(-45);return {air,prone};
 });
 await step('损坏的 Morph PNG 不切换身体；重试真实解码后成功',async()=>{
   const resource=content.catalog[content.groups.morph[0]],route='**/'+resource.url;
   cancellationScope=new Set(content.groups.morph.map(id=>content.catalog[id].url));
   await page.route(route,r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('invalid png')}));
   await page.keyboard.press('Digit1');await page.waitForFunction(()=>window.__lrss.diagnostics().error&&!window.__lrss.diagnostics().busy);
   const failed=await diagnostics();assert.equal(failed.state.avatar.bodyId,'avatar:default');assert.equal(failed.presentation.mapId,'222000000');
   await page.unroute(route);await page.locator('#retry').click();await ready();assert.equal((await diagnostics()).state.avatar.bodyId,'morph:1001');
   cancellationScope.clear();
   await screenshot('04-transform');const p=await pixels();assert.ok(p[0].alpha>100);return {failure:failed.error,pixels:p};
 });
 await step('270ms 节点、技能表现、普通反击、退场与新生命',async()=>{
   for(let i=0;i<3;i++){
     for(let attempt=0;attempt<8;attempt++){
       if((await diagnostics()).business.hits.reduce((sum,[,v])=>sum+v,0)>=i+1)break;
       await moveX(-45);await page.keyboard.down('ArrowRight');await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.facing==='right');await page.keyboard.up('ArrowRight');
       await page.waitForFunction(()=>!document.getElementById('attack').disabled);await page.keyboard.press('KeyX');
       await page.waitForFunction(n=>{const d=window.__lrss.diagnostics();return d.business.hits.reduce((sum,[,v])=>sum+v,0)>=n||(!d.busy&&!d.state.avatar.execution);},i+1);
       if(i===0&&attempt===0)await screenshot('05-skill');
       await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.execution);
     }
     assert.ok((await diagnostics()).business.hits.reduce((sum,[,v])=>sum+v,0)>=i+1,'real player input must eventually land each hit');
   }
   await page.waitForFunction(()=>!window.__lrss.diagnostics().state.map.mobs.some(m=>m.templateId==='2230108'));
   const retired=await diagnostics(),player=retired.facts.filter(f=>f.kind==='player-hit');assert.equal(player.length,3);assert.ok(player.every(f=>f.nodeMs===270));
   assert.ok(retired.facts.some(f=>f.kind==='mob-ordinary-hit'&&f.nodeMs===400));assert.equal(player.at(-1).effect,'retire');
   await click('spawn');const next=await diagnostics();assert.notEqual(next.state.map.mobs.find(m=>m.templateId==='2230108').id,firstLife);
   await page.keyboard.press('Digit2');await ready();await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.bodyId==='avatar:default');
   return {facts:retired.facts,newLife:next.state.map.mobs[0].id,avatarId:next.avatarId};
 });
 await step('真实移动和两次跳跃到井沿；跨图失败重试；攀绳返回保持身份',async()=>{
   await approachVillagePortal();const before=await diagnostics();
   const ids=content.presentation.maps['222000001'].resources.filter(id=>!content.presentation.maps['222000000'].resources.includes(id));assert.ok(ids.length);
   cancellationScope=new Set(ids.map(id=>content.catalog[id].url));
   const route='**/'+content.catalog[ids[1]].url;let faultReads=0;await page.route(route,r=>{faultReads++;console.log('map fault injected',r.request().url());return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('corrupt map png')});});
   await page.keyboard.press('ArrowUp');await page.waitForFunction(()=>window.__lrss.diagnostics().error&&!window.__lrss.diagnostics().busy);
   assert.ok(faultReads>0,'fault must exercise an actual resource read');const failed=await diagnostics();assert.equal(failed.state.mapId,'222000000');assert.equal(failed.presentation.mapId,'222000000');assert.equal(failed.avatarId,avatarId);
   assert.equal(failed.presentation.scenes,1);await screenshot('06-map-retry');await page.unroute(route);await page.locator('#retry').click();await ready();
   const arrived=await diagnostics();assert.equal(arrived.state.mapId,'222000001');assert.equal(arrived.avatarId,avatarId);assert.equal(arrived.presentation.scenes,1);
   cancellationScope.clear();
   await screenshot('07-well');await catchWellRope();
   await page.keyboard.down('ArrowUp');await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.action.elapsedMs>=200);await page.keyboard.up('ArrowUp');
   const held=(await diagnostics()).state.avatar;assert.equal(held.action.name,'rope');assert.equal(held.movement.layer,4);
   await screenshot('08-rope-held');await page.waitForTimeout(200);
   const idle=(await diagnostics()).state.avatar;assert.deepEqual(idle.action,held.action);assert.equal(idle.movement.worldY,held.movement.worldY);
   assert.ok((await pixels()).find(p=>p.id===avatarId).alpha>100);
   await page.keyboard.press('Digit1');await page.waitForFunction(()=>!window.__lrss.diagnostics().busy&&window.__lrss.diagnostics().error);
   const rejected=(await diagnostics()).state.avatar;assert.equal(rejected.bodyId,'avatar:default');assert.equal(rejected.movement.mode,'climb');
   await page.keyboard.down('ArrowUp');
   try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.worldY<=-460,null,{timeout:20000});}
   finally{await page.keyboard.up('ArrowUp');}
   await screenshot('09-rope-top');await page.keyboard.press('ArrowUp');await page.waitForFunction(()=>window.__lrss.diagnostics().state?.mapId==='222000000');await ready();
   const returned=await diagnostics();assert.equal(returned.avatarId,avatarId);assert.equal(returned.state.map.mobs[0].id,before.state.map.mobs[0].id);
   assert.equal(returned.presentation.scenes,1);assert.equal(returned.state.avatar.continuity,2);assert.equal(returned.state.avatar.movement.ropeContact,null);
   await screenshot('10-return');return {failure:failed.error,departure:before.state.avatar,arrived:arrived.state.avatar,held,returned:returned.state.map,continuity:returned.state.avatar.continuity};
 });
 await step('第二次真实往返验证下爬、方向跳离、重新抓绳和顶端悬停',async()=>{
   await page.keyboard.press('ArrowUp');await page.waitForFunction(()=>window.__lrss.diagnostics().state.mapId==='222000001');await ready();
   await catchWellRope();await page.keyboard.down('ArrowUp');
   try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.worldY<=-100);}
   finally{await page.keyboard.up('ArrowUp');}
   const before=(await diagnostics()).state.avatar;await page.keyboard.down('ArrowDown');
   try{await page.waitForFunction(y=>window.__lrss.diagnostics().state.avatar.movement.worldY>=y+30,before.movement.worldY);}
   finally{await page.keyboard.up('ArrowDown');}
   const down=(await diagnostics()).state.avatar;assert.equal(down.action.name,'rope');await screenshot('12-rope-down');
   await page.keyboard.down('ArrowRight');await page.keyboard.press('Space');
   try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.mode!=='climb');}
   finally{await page.keyboard.up('ArrowRight');}
   const jumped=(await diagnostics()).state.avatar;assert.equal(jumped.movement.ropeContact,null);assert.equal(jumped.action.name,'jump');await screenshot('13-jump-off');
   await catchWellRope();await page.keyboard.down('ArrowUp');
   try{await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.worldY===-499);}
   finally{await page.keyboard.up('ArrowUp');}
   const top=(await diagnostics()).state.avatar;await page.waitForTimeout(200);assert.deepEqual((await diagnostics()).state.avatar.action,top.action);
   assert.equal(top.movement.mode,'climb');
   const viewport=await page.evaluate(()=>{const frame=document.getElementById('frame').getBoundingClientRect(),actor=document.querySelector('.actor').getBoundingClientRect();
     return {stageTop:frame.top,stageBottom:frame.bottom,windowHeight:innerHeight,actorBottom:actor.bottom,actorTop:actor.top};});
   assert.ok(viewport.stageTop>=0&&viewport.stageBottom<=viewport.windowHeight+1,'expanded instructions must not scroll the scene out of the viewport');
   assert.ok(viewport.actorTop>=viewport.stageTop&&viewport.actorBottom<=viewport.stageBottom,'the complete climbing body must remain visible at the source rope top');
   await screenshot('14-rope-top');await page.keyboard.press('ArrowUp');
   await page.waitForFunction(()=>window.__lrss.diagnostics().state.mapId==='222000000');await ready();
   const returned=await diagnostics();assert.equal(returned.avatarId,avatarId);assert.equal(returned.state.avatar.continuity,4);assert.equal(returned.state.avatar.movement.ropeContact,null);
   await screenshot('15-natural-return');return {before,down,jumped,top,continuity:returned.state.avatar.continuity};
 });
 await step('连续身体切换复用图片缓存，缩放后仍可操作',async()=>{
   const reads=(await diagnostics()).resources.reads.reads;
   for(let i=0;i<3;i++){await click('morph');await click('avatar');}
   const after=await diagnostics();assert.equal(after.resources.reads.reads,reads);assert.equal(after.resources.leases,2);
   await page.setViewportSize({width:700,height:900});await moveX(-45);await screenshot('11-resize');
   assert.ok((await pixels()).every(p=>p.alpha>100));return {reads,resources:after.resources};
 });
 await step('正常入口中的眩晕、暂停恢复与输入限制使用真实按键',async()=>{
   await page.setViewportSize({width:1100,height:1000});await page.reload();await ready();await moveX(290);await click('morph');
   await page.keyboard.press('KeyX');await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.controls.stun);
   const stunned=await diagnostics();assert.ok(stunned.resources.decodesByNamespace['resource.MobSkill']>0);await screenshot('16-stun');
   await page.keyboard.press('KeyP');const paused=await diagnostics();assert.equal(paused.paused,true);await page.waitForTimeout(250);
   assert.deepEqual((await diagnostics()).state,paused.state);await page.keyboard.press('KeyP');
   await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.execution);
   const x=(await diagnostics()).state.avatar.movement.worldX;await page.keyboard.down('ArrowRight');await page.keyboard.press('Space');await page.waitForTimeout(200);await page.keyboard.up('ArrowRight');
   assert.equal((await diagnostics()).state.avatar.movement.worldX,x);assert.equal(await page.locator('#attack').isDisabled(),true);
   await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.controls.stun,null,{timeout:8000});
   assert.equal(await page.locator('#attack').isEnabled(),true);return {control:stunned.state.avatar.controls,resources:stunned.resources,pausedClock:paused.state.timeMs};
 });
 await step('连续战斗按 HP 击败技能怪物并自动生成新生命',async()=>{
   const target=(await diagnostics()).state.map.mobs.find(m=>m.templateId==='3000001').id;
   for(let i=0;i<8;i++){
     if(!(await diagnostics()).state.map.mobs.some(m=>m.id===target&&m.life==='active'))break;
     await page.waitForFunction(()=>!document.getElementById('attack').disabled,null,{timeout:15000});await page.keyboard.press('KeyX');
     await page.waitForFunction(()=>!window.__lrss.diagnostics().state.avatar.execution);
   }
   await page.waitForFunction(id=>window.__lrss.diagnostics().state.map.mobs.some(m=>m.templateId==='3000001'&&m.id!==id),target);
   const after=await diagnostics();assert.ok(after.business.kills>=1);assert.equal(after.business.mobs.find(m=>m.id===after.state.map.mobs.find(m=>m.templateId==='3000001').id).hp,150);
   await screenshot('17-auto-respawn');return {before:target,after:after.state.map.mobs.find(m=>m.templateId==='3000001'),business:after.business};
 });
 await step('封印限制施法但保留普通 Avatar 移动',async()=>{
   await moveX(650);await page.waitForFunction(()=>!document.getElementById('attack').disabled);await page.keyboard.press('KeyX');
   await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.controls.seal);const sealed=await diagnostics();await screenshot('18-seal');
   await click('avatar');const x=(await diagnostics()).state.avatar.movement.worldX;
   await page.keyboard.down('ArrowLeft');await page.waitForFunction(x=>window.__lrss.diagnostics().state.avatar.movement.worldX<x-15,x);await page.keyboard.up('ArrowLeft');
   assert.ok((await diagnostics()).state.avatar.controls.seal);assert.equal(await page.locator('#morph').isDisabled(),true);return {control:sealed.state.avatar.controls,business:sealed.business};
 });
 await step('真实接触伤害导致死亡，重生重建资源并恢复可玩状态',async()=>{
   const before=await diagnostics(),identity=before.avatarId;
   for(let i=0;i<6;i++){
     const d=await diagnostics();if(d.state.avatar.life==='dead')break;
     await page.keyboard.down('ArrowRight');
     try{await page.waitForFunction(hp=>window.__lrss.diagnostics().business.hp<hp,d.business.hp,{timeout:15000});}
     finally{await page.keyboard.up('ArrowRight');}
     await page.waitForFunction(()=>{const a=window.__lrss.diagnostics().state.avatar;return a.life==='dead'||(a.protectionMs===0&&a.movement.grounded);});
   }
   const dead=await diagnostics();assert.equal(dead.business.hp,0);assert.equal(dead.state.avatar.life,'dead');assert.equal(await page.locator('#respawn').isVisible(),true);await screenshot('19-death');
   await page.keyboard.press('KeyR');await ready();const alive=await diagnostics();assert.equal(alive.avatarId,identity);assert.equal(alive.business.hp,100);assert.equal(alive.state.avatar.generation,2);
   assert.equal(alive.state.mapId,'222000000');assert.equal(alive.state.avatar.bodyId,'avatar:default');assert.deepEqual(alive.state.avatar.controls,{});assert.equal(alive.presentation.scenes,1);assert.equal(alive.resources.leases,2);
   await page.keyboard.down('ArrowLeft');await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.worldX<-65);await page.keyboard.up('ArrowLeft');await screenshot('20-respawn');return {dead:dead.state.avatar,alive:alive.state.avatar,business:alive.business};
 });
 await step('窄屏触控按住移动与释放不残留输入',async()=>{
   const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}}),touch=await context.newPage(),touchErrors=[];
   touch.on('pageerror',e=>touchErrors.push(e.message));
   try{
     await touch.goto(url);await touch.waitForFunction(()=>window.__lrss?.diagnostics().ready);const button=touch.locator('[data-hold="ArrowLeft"]'),box=await button.boundingBox();assert.ok(box);
     const cdp=await context.newCDPSession(touch),point={x:box.x+box.width/2,y:box.y+box.height/2};
     const x=await touch.evaluate(()=>window.__lrss.diagnostics().state.avatar.movement.worldX);
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await touch.waitForTimeout(350);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     await touch.waitForFunction(()=>Math.abs(window.__lrss.diagnostics().state.avatar.movement.velocityX)<1);
     const after=await touch.evaluate(()=>window.__lrss.diagnostics().state.avatar.movement);assert.ok(after.worldX<x-20);await touch.waitForTimeout(150);
     assert.equal(await touch.evaluate(()=>window.__lrss.diagnostics().state.avatar.movement.worldX),after.worldX);
     await touch.screenshot({path:join(out,'21-touch.png')});assert.deepEqual(touchErrors,[]);await touch.evaluate(()=>window.__lrss.close());
     const clean=await touch.evaluate(()=>window.__lrss.diagnostics().resources);assert.equal(clean.refs,0);return {movement:after,resources:clean};
   }finally{await context.close();}
 });
 await step('关闭客户端释放场景、图片租约与解码缓存',async()=>{
   await page.evaluate(()=>window.__lrss.close());await page.waitForFunction(()=>window.__lrss.diagnostics().resources.refs===0);
   const s=await diagnostics();assert.equal(s.presentation.scenes,0);assert.equal(s.resources.leases,0);assert.equal(s.resources.ownedImages,0);assert.equal(s.resources.bytes,0);assert.equal(s.resources.reads.bytes,0);return s.resources;
 });
 await step('启动内容摘要错误可重试，不留下半初始化场景',async()=>{
   const route='**/client-content.json';await page.route(route,r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
   await page.reload();await page.waitForFunction(()=>window.__lrss?.diagnostics().error&&!window.__lrss.diagnostics().busy);
   const failure=await diagnostics();assert.equal(failure.ready,false);assert.equal(failure.state,undefined);
   assert.equal(await page.locator('.scene-host').count(),0);await page.unroute(route);await page.locator('#retry').click();await ready();
   assert.equal((await diagnostics()).presentation.scenes,1);return {error:failure.error,retry:'ready'};
 });
 await step('图片请求尚未完成时关闭，迟到结果不安装身体或泄漏资源',async()=>{
   const resource=content.catalog[content.groups.morph[0]],pattern='**/'+resource.url;let finish;
   const seen=new Promise(resolve=>{finish={seen:resolve};});
   const bytes=await readFile(join(clientRoot,resource.url));
   await page.route(pattern,async r=>{finish.seen();await new Promise(resolve=>{finish.release=resolve;});await r.fulfill({status:200,contentType:'image/png',body:bytes}).catch(()=>{});});
   cancellationScope=new Set(content.groups.morph.map(id=>content.catalog[id].url));
   await page.keyboard.press('Digit1');await seen;assert.equal((await diagnostics()).busy,true);
   await page.evaluate(()=>window.__lrss.close());finish.release();
   await page.waitForFunction(()=>{const d=window.__lrss.diagnostics();return !d.busy&&d.resources.refs===0&&d.resources.active===0&&d.resources.reads.active===0;});
   const d=await diagnostics();assert.equal(d.state.avatar.bodyId,'avatar:default');assert.equal(d.state.avatar.active,false);
   assert.equal(d.resources.leases,0);assert.equal(d.resources.bytes,0);assert.equal(d.presentation.scenes,0);
   await page.unroute(pattern);cancellationScope.clear();return {state:d.state.avatar,resources:d.resources};
 });
 assert.deepEqual(errors,[]);report.status='passed';
}catch(e){report.status='failed';report.error=e.stack;report.failure=await diagnostics().catch(()=>null);await screenshot('failure').catch(()=>{});process.exitCode=1;}
finally{report.errors=errors;report.expectedAborts=expectedAborts;await writeFile(join(out,'run.json'),JSON.stringify(report,null,2)+'\n');await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
