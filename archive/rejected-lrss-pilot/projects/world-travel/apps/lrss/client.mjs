import {Handler} from '../../../../src/runtime.mjs';
import {loadClientContent,createClientResources} from './resources.mjs';
import {Presentation} from './presentation.mjs';
import {GameSession} from './session.mjs';

const $=id=>document.getElementById(id),stage=$('stage'),keys=new Set();
let handler=null,session=null,resources=null,presentation=null,payload=null,busy=false,closed=false,fatal=false,paused=false;
let retry=null,last=0,accumulator=0,raf=0,jumpPressed=false;
const facts=[];
const mobNames={'2230108':'海胆','3000001':'蝴蝶精（眩晕）','3000002':'蝴蝶精（封印）'};
const movement={walkSpeed:125,jumpSpeed:555,gravityAcc:2000,fallSpeed:670};
function size(){
  const chrome=document.querySelector('header').getBoundingClientRect().height+document.querySelector('footer').getBoundingClientRect().height;
  const scale=Math.max(0.1,Math.min(1,innerWidth/1000,(innerHeight-chrome)/700));
  $('frame').style.width=1000*scale+'px';$('frame').style.height=700*scale+'px';stage.style.transform=`scale(${scale})`;
}
size();addEventListener('resize',size);
const layoutObserver=new ResizeObserver(size);layoutObserver.observe(document.querySelector('footer'));layoutObserver.observe(document.querySelector('header'));
function error(cause,operation){$('error').hidden=false;$('error').querySelector('span').textContent=cause.message;retry=operation;}
function clearError(){$('error').hidden=true;retry=null;}
function controls(){
  for(const id of ['morph','avatar','attack','portal','spawn','respawn'])$(id).disabled=!handler||busy||closed||fatal||paused;
  if(handler&&!closed&&!fatal){const a=handler.avatar.state;
    const locked=busy||paused||a.life!=='alive';
    $('attack').disabled=locked||a.bodyId!=='morph:1001'||Boolean(a.execution)||Boolean(a.controls.seal||a.controls.stun)||a.reactionMs>0;
    $('morph').disabled=locked||Boolean(a.controls.seal||a.controls.stun)||a.reactionMs>0;$('avatar').disabled=locked;
    $('spawn').disabled=busy||paused||!emptySlot();
    $('portal').disabled=locked||Boolean(a.controls.stun)||!portal();
    $('respawn').hidden=a.life!=='dead';$('respawn').disabled=busy||paused||a.life!=='dead';
  }
}
function draw(){
  presentation.render(handler);const s=handler.state,a=s.avatar;
  const b=session.diagnostics(),status=Object.entries(a.controls).map(([k,v])=>`${k==='stun'?'眩晕':'封印'} ${Math.ceil(v.remainingMs/1000)}s`).join(' · ');
  $('hud').textContent=`${s.mapId==='222000000'?'童话村':'井口'} · ${a.bodyId==='avatar:default'?'Avatar':'Morph 1001'} · ${a.action.name}　HP ${b.hp}/${b.maxHp}　击败 ${b.kills}　${status}`;
  $('health').value=b.hp;$('health').textContent=String(b.hp);$('death').hidden=a.life!=='dead';
  $('enemies').textContent=b.mobs.map(m=>`${mobNames[s.map.mobs.find(x=>x.id===m.id).templateId]}：${Math.max(0,m.hp)}/${m.maxHp}`).join('　');
  controls();
}
async function command(label,fn){
  if(busy||closed||fatal||paused)return;
  busy=true;keys.clear();jumpPressed=false;controls();clearError();$('status').textContent=label;
  try{await fn();if(closed)return;draw();$('status').textContent='可以操作';stage.focus({preventScroll:true});}
  catch(cause){if(!closed){error(cause,()=>command(label,fn));$('status').textContent='操作失败，原场景已保留';}}
  finally{busy=false;last=0;accumulator=0;controls();}
}
function portal(){
  const point=handler.avatar.state.movement;
  return handler.map.definition.portals.find(p=>payload.runtime.maps[p.target.mapId]&&p.target.entryPointId
    &&Math.abs(p.position.x-point.worldX)<=24&&Math.abs(p.position.y-point.worldY)<=48);
}
function emptySlot(){return handler.map.definition.slots.find(s=>!handler.map.state.mobs.some(m=>m.slotId===s.slotId));}
const actions={
  morph:()=>command('正在准备变身…',async()=>{await handler.useSkill('5121003');presentation.resetEffects();presentation.effect('transform',handler.avatar.id,handler.state.timeMs);}),
  avatar:()=>command('正在准备 Avatar…',async()=>{await handler.selectBody('avatar:default');presentation.resetEffects();presentation.effect('transform',handler.avatar.id,handler.state.timeMs);}),
  attack:()=>command('施放抓取攻击…',()=>handler.useSkill('5121005')),
  portal:()=>command('正在准备目标地图…',async()=>{const p=portal();if(!p)throw Error('请先靠近本次试运行支持的传送门');await handler.enterPortal(p.portalId);presentation.resetEffects();}),
  spawn:()=>command('正在生成 Mob…',()=>handler.spawnMob(emptySlot().slotId)),
  respawn:()=>command('正在返回童话村…',async()=>{await session.respawn();presentation.resetEffects();}),
};
for(const [id,fn] of Object.entries(actions))$(id).addEventListener('click',fn);
$('retry').addEventListener('click',()=>retry?.());
function releaseKeys(){keys.clear();jumpPressed=false;last=0;accumulator=0;}
addEventListener('blur',releaseKeys);document.addEventListener('visibilitychange',releaseKeys);
addEventListener('keydown',e=>{
  if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();if(!e.repeat)togglePause();return;}
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Space','Digit1','Digit2','KeyX','KeyR'].includes(e.code))return;
  e.preventDefault();if(!handler||busy||closed||fatal||e.repeat)return;
  if(e.code==='Space')jumpPressed=true;
  const action={Digit1:'morph',Digit2:'avatar',KeyX:'attack',KeyR:'respawn'}[e.code]??(e.code==='ArrowUp'&&!keys.has('ArrowDown')&&portal()?'portal':null);
  if(action)actions[action]();else keys.add(e.code);
});
addEventListener('keyup',e=>keys.delete(e.code));
function tick(){
  const committed=session.step({left:keys.has('ArrowLeft'),right:keys.has('ArrowRight'),up:keys.has('ArrowUp'),down:keys.has('ArrowDown'),jumpPressed});jumpPressed=false;
  for(const fact of committed){
    facts.push(fact);if(facts.length>100)facts.shift();
    if(fact.kind==='player-hit'&&fact.effect!=='none'){
      presentation.effect('player-hit',fact.targetId,fact.committedAtMs);
    }
    if(fact.kind==='mob-ordinary-hit'&&fact.effect!=='none')presentation.effect('ordinary',handler.avatar.id,fact.committedAtMs);
  }
  handler.drainEvents();
}
function frame(now){
  if(closed)return;
  try{
    if(handler&&!busy&&!fatal&&!paused&&!document.hidden){
      accumulator+=last?Math.min(100,now-last):0;
      while(accumulator>=20){tick();accumulator-=20;}draw();
    }
  }catch(cause){fatal=true;error(cause,start);$('status').textContent='运行暂停';controls();}
  last=now;raf=requestAnimationFrame(frame);
}
async function start(){
  if(busy||closed)return;busy=true;fatal=false;clearError();controls();$('status').textContent='正在准备资源…';
  try{
    handler?.close();handler=null;presentation?.dispose();resources?.dispose();
    payload=await loadClientContent();if(closed)return;
    resources=createClientResources(payload);presentation=new Presentation(stage,payload,resources);
    const prepared=await Handler.create(payload.runtime,{ownerId:'world-travel-lrss',position:{x:-45,y:333},movement,
      resources:{prepareBody:d=>resources.prepareBody(d),prepareMap:d=>presentation.prepareMap(d)}});
    if(closed){prepared.close();presentation.dispose();resources.dispose();return;}
    handler=prepared;session=new GameSession(handler);facts.length=0;draw();$('status').textContent='可以操作';stage.focus({preventScroll:true});
  }catch(cause){presentation?.dispose();resources?.dispose();error(cause,start);$('status').textContent='准备失败';}
  finally{busy=false;last=0;accumulator=0;controls();}
}
function close(){if(closed)return;closed=true;cancelAnimationFrame(raf);layoutObserver.disconnect();releaseKeys();handler?.close();presentation?.dispose();resources?.dispose();$('status').textContent='已关闭';controls();}
addEventListener('pagehide',close);
function togglePause(){if(!handler||busy||closed||fatal)return;paused=!paused;releaseKeys();$('pause').textContent=paused?'继续 · P':'暂停 · P';$('status').textContent=paused?'已暂停':'可以操作';controls();}
$('pause').addEventListener('click',togglePause);
for(const button of document.querySelectorAll('[data-hold]')){
  const code=button.dataset.hold;
  button.addEventListener('pointerdown',e=>{e.preventDefault();if(!handler||busy||paused||closed||fatal)return;button.setPointerCapture(e.pointerId);
    if(code==='Space')jumpPressed=true;else if(code==='ArrowUp'&&portal())actions.portal();else keys.add(code);});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>keys.delete(code));
}
// Read-only observability used by browser acceptance, plus the host's public teardown.
window.__lrss=Object.freeze({diagnostics:()=>structuredClone({ready:Boolean(handler)&&!busy&&!fatal&&!closed,busy,closed,fatal,paused,
  state:handler?.state,avatarId:handler?.avatar.id,resources:resources?.diagnostics(),presentation:presentation?.diagnostics(),facts,
  business:session?.diagnostics(),error:$('error').hidden?null:$('error').innerText}),close});
await start();raf=requestAnimationFrame(frame);
