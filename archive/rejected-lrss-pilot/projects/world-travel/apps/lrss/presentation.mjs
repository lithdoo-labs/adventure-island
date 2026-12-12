import '../../../../msc/components/ms-field/src/elements.mjs';
import {backViewAttrsForCamera} from '../../../../msc/components/ms-map-adapter/src/back-layout.mjs';
import {cameraForViewport,stepCameraFollow} from '../../../../msc/components/ms-field/src/camera.mjs';
import {playerWorldOrderKey,mobWorldOrderKey} from '../../../../msc/components/ms-map-adapter/src/world-order.mjs';
import {planWorldRanks} from '../../systems/adventure-map/world-rank-plan.mjs';
import {layoutFrame,placeAnchoredLayers,occludedLayers,compareDrawOrder} from '../../../../msc/components/cms-actor/src/avatar-model.mjs';
import {frameAt} from '../../../../src/contracts.mjs';

function select(frames,elapsed,loop,delay=f=>f.properties?.delay){
  return frameAt({loop,frames:frames.map(f=>({durationMs:delay(f)??null,value:f}))},elapsed).value;
}
const length=frames=>frames.reduce((n,f)=>n+(f.properties?.delay??0),0);
function setAttr(el,key,value){value=String(value);if(el.getAttribute(key)!==value)el.setAttribute(key,value);}

export class Presentation {
  constructor(stage,payload,resources){this.stage=stage;this.payload=payload;this.resources=resources;this.maps=new Set();this.active=null;this.effects=[];this.paints=0;this.lastBodies=[];}
  async prepareMap(definition){
    const resourceLease=await this.resources.prepare(this.resources.mapIds(definition));
    const data=this.payload.presentation.maps[definition.id],host=document.createElement('div');
    host.className='scene-host';host.style.visibility='hidden';host.dataset.map=definition.id;
    const nodes=new Map();let released=false;
    const make=node=>{
      const el=document.createElement(node.tag);nodes.set(node.key,el);
      for(const [k,v] of Object.entries(node.attrs))el.setAttribute(k,v);
      el.receiveRenderContext({resources:this.resources.client});
      // ConnectedCallback paints after the full input has been supplied.
      el.receiveRenderData(node.data);for(const child of node.children)el.append(make(child));return el;
    };
    const entry={id:definition.id,data,host,nodes,actors:new Map(),root:null,rankPlan:null,follow:null,continuity:null,
      release:()=>{if(released)return;released=true;host.remove();this.maps.delete(entry);resourceLease.release();}};
    this.maps.add(entry);
    try{
      entry.root=make(data.root);host.append(entry.root);this.stage.append(host);
      const start=performance.now();
      await new Promise((resolve,reject)=>{
        const check=()=>{
          if(released)return reject(Error('地图画面准备已取消'));
          const states=[...nodes.values()].map(n=>n.getRenderPreparation());
          const failure=states.find(s=>['error','invalid'].includes(s.state));
          if(failure)return reject(Error('地图绘制失败: '+failure.error));
          if(states.every(s=>s.state==='ready'))return resolve();
          if(performance.now()-start>30000)return reject(Error('地图画面准备超时'));
          setTimeout(check,16);
        };check();
      });return entry;
    }catch(error){entry.release();throw error;}
  }
  effect(kind,actorId,timeMs){this.effects.push({kind,actorId,timeMs});}
  resetEffects(){this.effects=[];}
  sprite(frame,namespace){return {resource:typeof frame.resource==='string'&&!frame.resource.startsWith('resource.')?namespace+'/'+frame.resource:frame.resource,
    left:-(frame.properties?.origin?.[0]??0),top:-(frame.properties?.origin?.[1]??0),width:frame.width,height:frame.height};}
  avatarItems(state){
    const p=this.payload.presentation;
    if(state.bodyId==='morph:1001'){
      const action=p.morph.actions[state.action.name];
      return [this.sprite(select(action.frames,state.action.elapsedMs,action.playback==='loop',f=>f.source.properties.delay).source,'resource.Skill')];
    }
    const plan=p.avatar,action=plan.actions[plan.locomotionActions[state.action.name]??state.action.name];
    const frame=select(action.frames,state.action.elapsedMs,action.loop,f=>f.delay);
    const layout=layoutFrame(frame,plan.zOrder),items=[...layout.positioned];
    if(frame.showFace!==false&&plan.expression){
      const face=select(plan.expression.frames,state.action.elapsedMs,true,f=>f.delay);
      const placed=placeAnchoredLayers(face.layers,layout.anchors,{x:frame.move?.[0]??0,y:frame.move?.[1]??0});
      if(placed.skipped.length)throw Error('Avatar 表情锚点缺失');
      items.push(...placed.positioned.map(i=>({...i,index:i.index+items.length})));
    }
    if(layout.skipped.length)throw Error('Avatar 身体锚点缺失');
    const hidden=occludedLayers(items,plan.zOrder),z=new Map(plan.zOrder.map((key,i)=>[key,i]));
    return items.filter(i=>!hidden.has(i.layer)).sort((a,b)=>compareDrawOrder(a,b,z)).map(i=>({...i,resource:i.layer.resource,source:i.layer.source}));
  }
  effectItems(actor,time){
    const p=this.payload.presentation,items=[];
    for(const control of Object.values(actor.controls??{})){
      const frames=p.mobSkills[control.skillId].filter(f=>f.path==='affected');
      if(frames.length){const sprite=this.sprite(select(frames,control.elapsedMs,true));sprite.top-=actor.bodyId==='morph:1001'?125:65;items.push(sprite);}
    }
    if(actor.skillExecution){
      const mob=this.payload.runtime.mobs[actor.templateId],binding=mob.skills[actor.skillExecution.bindingIndex];
      const frames=p.mobSkills[binding.skillId].filter(f=>f.path==='effect');
      if(frames.length&&actor.skillExecution.elapsedMs<length(frames))items.push(this.sprite(select(frames,actor.skillExecution.elapsedMs,false)));
    }
    if(actor.execution){
      const frames=p.visuals['5121005'].filter(f=>f.path==='effect');
      if(actor.execution.elapsedMs<length(frames))items.push(this.sprite(select(frames,actor.execution.elapsedMs,false),'resource.Skill'));
    }
    for(const e of this.effects.filter(e=>e.actorId===actor.id)){
      const elapsed=time-e.timeMs;
      const groups=e.kind==='transform'?[[p.visuals['basic.Transform'],'resource.Effect']]
        :e.kind==='player-hit'?['hit/0','mob'].map(path=>[p.visuals['5121005'].filter(f=>f.path===path),'resource.Skill'])
        :[[p.mob.attackVisualFrames,'resource.Mob']];
      for(const [frames,ns] of groups)if(elapsed>=0&&elapsed<length(frames))items.push(this.sprite(select(frames,elapsed,false),ns));
    }
    return items;
  }
  paintActor(entry,actor,items,rank){
    let canvas=entry.actors.get(actor.id);
    if(!canvas){canvas=document.createElement('canvas');canvas.className='actor';canvas.dataset.actor=actor.id;entry.actors.set(actor.id,canvas);entry.root.append(canvas);}
    const flip=actor.movement.facing==='right',positioned=items.map(i=>({...i,left:flip?-i.left-i.width:i.left}));
    const l=Math.floor(Math.min(...positioned.map(i=>i.left))),t=Math.floor(Math.min(...positioned.map(i=>i.top)));
    const r=Math.ceil(Math.max(...positioned.map(i=>i.left+i.width))),b=Math.ceil(Math.max(...positioned.map(i=>i.top+i.height)));
    const signature=JSON.stringify([items,flip]);
    if(canvas._signature!==signature){
      canvas.width=Math.max(1,r-l);canvas.height=Math.max(1,b-t);const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
      ctx.translate(-l,-t);if(flip)ctx.scale(-1,1);
      for(const i of items){const bitmap=this.resources.bitmap(i.resource),s=i.source;
        if(s)ctx.drawImage(bitmap,s.x,s.y,s.w,s.h,i.left,i.top,i.width,i.height);
        else ctx.drawImage(bitmap,i.left,i.top,i.width,i.height);}
      canvas._signature=signature;this.paints++;
    }
    canvas.style.left=(actor.movement.worldX+l)+'px';canvas.style.top=(actor.movement.worldY+t)+'px';canvas.style.zIndex=String(rank);
    canvas.dataset.action=actor.action.name;canvas.dataset.body=actor.bodyId??actor.templateId;
    canvas.dataset.frameTime=String(actor.action.elapsedMs);
    canvas.style.opacity=actor.life==='dead'?'0.35':actor.protectionMs>0?(Math.floor(actor.protectionMs/100)%2?'0.45':'1'):'1';
  }
  render(handler){
    const entry=[...this.maps].find(e=>e.id===handler.map.id);if(!entry)throw Error('地图画面租约缺失');
    if(this.active!==entry){this.active=entry;entry.host.style.visibility='visible';this.effects=[];}
    const state=handler.state,a={...state.avatar,id:handler.avatar.id},mobs=state.map.mobs;
    const avatarItems=this.avatarItems(a);
    const actors=[a,...mobs],dynamics=actors.map(actor=>({key:actor.id,orderKey:actor===a
      ?playerWorldOrderKey({layer:actor.movement.layer,zM:actor.movement.platform,controllerFlag:false})
      :mobWorldOrderKey({sourceOrder:handler.map.definition.slots.find(s=>s.slotId===actor.slotId).order,placementId:actor.slotId},actor.movement)}));
    entry.rankPlan=planWorldRanks({staticUnits:entry.data.units,dynamics,previous:entry.rankPlan});
    for(const u of entry.data.units)setAttr(entry.nodes.get(u.key),'stack-rank',entry.rankPlan.ranks[u.key]);
    if(entry.continuity!==a.continuity){entry.follow=null;entry.continuity=a.continuity;}
    entry.follow=stepCameraFollow(entry.follow,a.movement,state.timeMs);
    const camera=cameraForViewport({worldX:entry.follow.x,worldY:entry.follow.y},{width:1000,height:700},entry.data.root.data.bounds);
    // Host presentation policy: the source VR top can cut through the body at
    // a rope endpoint. Keep the rendered head in view without moving the actor
    // or changing logical map bounds/collision. Only camera Y is relaxed.
    if(a.movement.mode==='climb')camera.cameraY=Math.min(camera.cameraY,
      Math.floor(a.movement.worldY+Math.min(...avatarItems.map(i=>i.top))-16));
    setAttr(entry.root,'camera-x',camera.cameraX);setAttr(entry.root,'camera-y',camera.cameraY);
    for(const node of entry.data.root.children)if(node.tag==='ms-map-back'&&node.data.layout){
      const view=backViewAttrsForCamera(node.data.layout,camera.cameraX,camera.cameraY),el=entry.nodes.get(node.key);
      setAttr(el,'view-x',view.viewX);setAttr(el,'view-y',view.viewY);
    }
    for(const [id,canvas] of entry.actors)if(!actors.some(a=>a.id===id)){canvas.remove();entry.actors.delete(id);}
    this.effects=this.effects.filter(e=>state.timeMs-e.timeMs<1500);
    for(const actor of actors){
      const mob=actor===a?null:(this.payload.presentation.mobs[actor.templateId]??this.payload.presentation.mob);
      const body=actor===a?avatarItems:[this.sprite(select(mob.selectedActions[actor.action.name],actor.action.elapsedMs,actor.action.name==='stand'),'resource.Mob')];
      this.paintActor(entry,actor,[...body,...this.effectItems(actor,state.timeMs)],entry.rankPlan.ranks[actor.id]);
    }
    this.lastBodies=actors.map(a=>({id:a.id,bodyId:a.bodyId,action:a.action.name,elapsedMs:a.action.elapsedMs}));
  }
  diagnostics(){return {mapId:this.active?.id,scenes:this.maps.size,paints:this.paints,bodies:this.lastBodies,
    mapStates:this.active?[...this.active.nodes.values()].map(n=>n.diagnostics()):[]};}
  dispose(){for(const entry of [...this.maps])entry.release();this.active=null;this.effects=[];}
}
