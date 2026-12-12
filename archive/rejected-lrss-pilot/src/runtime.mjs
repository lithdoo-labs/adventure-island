import {copy,observe,freeze,invariant,finite,frameAt,durationOf,worldRect,overlaps} from './contracts.mjs';
import {createMovementState,stepMovement,spacePlatformOf} from './movement/movement-sim.mjs';
import {footholdYAtX} from './movement/foothold-collision-plan.mjs';
import {stepLandMovementWithRope,stepClimbMovement} from './movement/movement-rope.mjs';
import {validateCombat,stepMobSkill,receiveReaction} from './combat.mjs';

const avatarStates=new WeakMap(),mapStates=new WeakMap(),TOKEN=Symbol('prepared handler');
let nextOwner=0;
const lease=value=>{invariant(value&&typeof value.release==='function','Resource preparation must return a lease');return value;};
const release=value=>{try{value?.release();}catch{/* Resource cleanup cannot undo a committed logical transition. */}};
const movementAction=movement=>movement.mode==='climb'?(movement.ropeContact.l===1?'ladder':'rope'):movement.locomotion;
function config(value){
  const result=copy(value);
  const allowed=new Set(['walkSpeed','gravityAcc','fallSpeed','jumpSpeed','walkForce','walkDrag','slipForce','slipSpeed','floatDrag1','floatDrag2','floatCoefficient']);
  for(const key of ['walkSpeed','gravityAcc','fallSpeed','jumpSpeed'])invariant(Number.isFinite(result[key])&&result[key]>0&&result[key]<=1e6,'Invalid movement profile: '+key);
  for(const [key,n] of Object.entries(result))invariant(allowed.has(key)&&Number.isFinite(n)&&n>=0&&n<=1e6,'Invalid movement coefficient: '+key);
  return freeze(result);
}
function pose(map,point,facing='right'){
  finite(point.x,'x');finite(point.y,'y');invariant(['left','right'].includes(facing),'Invalid facing');
  // The legacy creation helper can select a far-away floor. Arrival must not do so.
  const exact=map.footholds.filter(s=>{const y=footholdYAtX(s,point.x);return y!==null&&Math.abs(y-point.y)<1e-6;});
  return {...createMovementState({worldX:point.x,worldY:point.y,facing,segments:exact}),spacePlatform:spacePlatformOf(map.footholds)};
}
function segmentEntersBox(s,box){
  const [l,t,r,b]=box,epsilon=1e-6;
  let low=0,high=1;
  for(const [start,delta,min,max] of [[s.x1,s.x2-s.x1,l+epsilon,r-epsilon],[s.y1,s.y2-s.y1,t+epsilon,b-epsilon]]){
    if(Math.abs(delta)<epsilon){if(start<=min||start>=max)return false;continue;}
    const a=(min-start)/delta,c=(max-start)/delta;low=Math.max(low,Math.min(a,c));high=Math.min(high,Math.max(a,c));
    if(low>high)return false;
  }
  return true;
}
export function assertClearance(map,point,box){
  finite(point.x,'x');finite(point.y,'y');
  invariant(Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)&&box[0]<box[2]&&box[1]<box[3],'Invalid movement geometry');
  const world=[point.x+box[0],point.y+box[1],point.x+box[2],point.y+box[3]];
  // Nonvertical Footholds are one-way support surfaces, not solid ceilings.
  // Standing/body installation checks wall clearance; support is checked separately.
  invariant(!map.footholds.some(s=>s.x1===s.x2&&segmentEntersBox(s,world)),'Body clearance intersects map geometry');
}
function spawn(definition,slot,template,id){
  const s=definition.footholds.find(s=>s.id===slot.spatialAnchor.footholdId);
  invariant(s&&s.layer===slot.spatialAnchor.layer&&s.platform===slot.spatialAnchor.platform,'Invalid slot support identity');
  const p=slot.spawnAnchor,box=template.movementBox;
  invariant(Math.abs((footholdYAtX(s,p.x)??Infinity)-p.y)<1e-6,'Slot has no exact support');
  invariant(p.x+box[0]>=Math.min(s.x1,s.x2)&&p.x+box[2]<=Math.max(s.x1,s.x2),'Slot footprint exceeds support');
  assertClearance(definition,p,box);
  return {id,slotId:slot.slotId,templateId:template.id,life:'active',movement:pose(definition,p,p.facing),
    action:{name:'stand',elapsedMs:0},target:null,aggroMs:0,ordinary:null,attackSerial:0,recoveryMs:0,retireMs:0,
    skillExecution:null,cooldowns:{},randomState:1,reactionMs:0};
}

export class Avatar {
  constructor(token,id,state){invariant(token===TOKEN,'Avatar belongs to a Handler');this.id=id;avatarStates.set(this,state);Object.freeze(this);}
  get state(){return observe(avatarStates.get(this));}
}
export class MapInstance {
  constructor(token,definition,state,ownerId){invariant(token===TOKEN,'Map belongs to a Handler');this.definition=definition;this.id=definition.id;this.ownerId=ownerId;mapStates.set(this,state);Object.freeze(this);}
  get state(){return observe(mapStates.get(this));}
  snapshot(){return observe({formatVersion:2,ownerId:this.ownerId,mapId:this.id,compatibilityStamp:this.definition.compatibilityStamp,...mapStates.get(this)});}
}

function restored(snapshot,definition,ownerId,content){
  invariant(snapshot.formatVersion===2&&snapshot.ownerId===ownerId&&snapshot.mapId===definition.id&&snapshot.compatibilityStamp===definition.compatibilityStamp,'Incompatible map snapshot');
  invariant(Object.keys(snapshot).sort().join()===['formatVersion','ownerId','mapId','compatibilityStamp','timeMs','mobs'].sort().join(),'Snapshot must contain only map facts');
  invariant(Number.isSafeInteger(snapshot.timeMs)&&snapshot.timeMs>=0&&Array.isArray(snapshot.mobs),'Invalid snapshot clock/population');
  const ids=new Set(),slots=new Set();
  for(const m of snapshot.mobs){
    invariant(Object.keys(m).sort().join()===['id','slotId','templateId','life','movement','action','target','aggroMs','ordinary','attackSerial','recoveryMs','retireMs','skillExecution','cooldowns','randomState','reactionMs'].sort().join(),'Invalid snapshot Mob fields');
    const slot=definition.slots.find(s=>s.slotId===m.slotId),template=content.mobs[m.templateId];
    invariant(slot&&template&&slot.templateId===m.templateId&&!slots.has(m.slotId)&&!ids.has(m.id),'Invalid snapshot slot/life');
    invariant(m.id.startsWith(ownerId+':mob:')&&Number.isSafeInteger(Number(m.id.slice((ownerId+':mob:').length)))&&Number(m.id.slice((ownerId+':mob:').length))>0,'Invalid snapshot life identity');
    invariant(String(Number(m.id.slice((ownerId+':mob:').length)))===m.id.slice((ownerId+':mob:').length),'Noncanonical life identity');
    invariant(Number.isSafeInteger(m.attackSerial)&&m.attackSerial>=0,'Invalid ordinary execution serial');
    invariant(['active','retiring'].includes(m.life)&&template.actions[m.action.name],'Invalid snapshot lifecycle/action');
    for(const n of [m.action.elapsedMs,m.recoveryMs,m.retireMs,m.aggroMs])invariant(Number.isFinite(n)&&n>=0,'Invalid snapshot progress');
    invariant(Number.isInteger(m.randomState)&&m.randomState>=0&&m.randomState<=0xffffffff&&Number.isFinite(m.reactionMs)&&m.reactionMs>=0,'Invalid combat snapshot');
    invariant(m.cooldowns&&Object.getPrototypeOf(m.cooldowns)===Object.prototype,'Invalid skill cooldowns');
    for(const [key,n] of Object.entries(m.cooldowns))invariant(template.skills?.some(b=>b.skillId===key)&&Number.isInteger(n)&&n>=0&&n<=template.skills.find(b=>b.skillId===key).cooldownMs,'Invalid skill cooldown');
    for(const key of ['worldX','worldY','velocityX','velocityY'])finite(m.movement[key],'snapshot '+key);
    const expected=pose(definition,slot.spawnAnchor,m.movement.facing);
    invariant(Object.keys(m.movement).sort().join()===Object.keys(expected).sort().join(),'Invalid movement snapshot fields');
    for(const key of Object.keys(expected))invariant(JSON.stringify(m.movement[key])===JSON.stringify(expected[key]),'Stationary Mob snapshot moved or changed support');
    ids.add(m.id);slots.add(m.slotId);
  }
  const state={timeMs:snapshot.timeMs,mobs:copy(snapshot.mobs)};
  for(const m of state.mobs){m.target=null;m.aggroMs=0;m.ordinary=null;m.skillExecution=null;m.reactionMs=0;if(m.life==='active'&&m.action.name!=='stand')m.action={name:'stand',elapsedMs:0};}
  return state;
}
function hurtbox(body,state){return worldRect(frameAt(body.actions[state.action.name],state.action.elapsedMs).hurtbox,state.movement);}
function resolveFact(resolver,fact){
  const result=resolver(observe(fact));
  invariant(result&&Object.getPrototypeOf(result)===Object.prototype&&Object.keys(result).join()==='effect'&&['none','hit','retire'].includes(result.effect),'Resolver must synchronously return only an effect: none/hit/retire');
  invariant(!(fact.targetKind==='avatar'&&result.effect==='retire'),'Avatar retirement belongs to the host lifecycle');
  return result.effect;
}

export class Handler {
  #content;#resources;#avatar;#map;#profile;#owner;#lifeSerial=0;#castSerial=0;#timeMs=0;#revision=0;
  #cache=new Map();#bodyLease;#mapLease;#bodyRequest=0;#travelRequest=0;#pendingTravel=null;#closed=false;#inStep=false;#events=[];
  constructor(token,content,options,bodyLease,mapLease){
    invariant(token===TOKEN,'Use Handler.create');this.#content=freeze(copy(content));this.#resources=options.resources;
    this.#profile=config(options.movement);this.#owner=options.ownerId??`run-${++nextOwner}`;
    invariant(typeof this.#owner==='string'&&this.#owner.length>0,'Invalid owner identity');
    this.#map=this.#newMap(options.mapId??'222000000');
    const body=this.#content.bodies[options.bodyId??'avatar:default'];invariant(body,'Unknown initial body');
    assertClearance(this.#map.definition,options.position,body.movementBox);
    const movement=pose(this.#map.definition,options.position,options.facing??'right');
    this.#avatar=new Avatar(TOKEN,this.#owner+':avatar',{active:true,life:'alive',generation:1,controls:{},reactionMs:0,protectionMs:0,bodyId:body.id,movement,action:{name:movement.locomotion,elapsedMs:0},execution:null,continuity:0});
    this.#bodyLease=bodyLease;this.#mapLease=mapLease;
  }
  static async create(content,options){
    invariant(content?.formatVersion===1&&options?.resources&&typeof options.resources.prepareBody==='function'&&typeof options.resources.prepareMap==='function','Content and resource adapters are required');
    config(options.movement);
    validateCombat(content);
    const body=content.bodies[options.bodyId??'avatar:default'],map=content.maps[options.mapId??'222000000'];invariant(body&&map,'Unknown initial content');
    let bodyLease,mapLease;
    try{bodyLease=lease(await options.resources.prepareBody(body));mapLease=lease(await options.resources.prepareMap(map));return new Handler(TOKEN,content,options,bodyLease,mapLease);}
    catch(error){release(bodyLease);release(mapLease);throw error;}
  }
  #assert(){invariant(!this.#closed,'Handler closed');invariant(!this.#inStep,'Runtime mutation inside resolver is forbidden');}
  #newMap(id,snapshot=this.#cache.get(id)){
    const definition=this.#content.maps[id];invariant(definition,'Unknown map');
    invariant(definition.environment?.swim===0,'Water is outside this ground profile');
    let serial=this.#lifeSerial;
    const state=snapshot?restored(snapshot,definition,this.#owner,this.#content):{timeMs:0,mobs:definition.slots.map(slot=>spawn(definition,slot,this.#content.mobs[slot.templateId],`${this.#owner}:mob:${++serial}`))};
    for(const m of state.mobs)serial=Math.max(serial,Number(m.id.slice((this.#owner+':mob:').length)));
    this.#lifeSerial=serial;return new MapInstance(TOKEN,definition,state,this.#owner);
  }
  get avatar(){return this.#avatar;}
  get map(){return this.#map;}
  get state(){return observe({timeMs:this.#timeMs,revision:this.#revision,movementProfile:this.#profile,avatar:this.#avatar.state,mapId:this.#map.id,map:this.#map.state,pendingTravel:this.#pendingTravel!==null});}
  configureMovement(value){this.#assert();this.#profile=config(value);this.#revision++;}
  drainEvents(){this.#assert();const events=observe(this.#events);this.#events=[];return events;}
  queryActors(rect){
    invariant(!this.#closed,'Handler closed');
    const a=avatarStates.get(this.#avatar),list=a.life==='alive'?[{id:this.#avatar.id,kind:'avatar',movement:a.movement,hurtbox:hurtbox(this.#content.bodies[a.bodyId],a)}]:[];
    for(const m of mapStates.get(this.#map).mobs)if(m.life==='active')list.push({id:m.id,kind:'mob',movement:m.movement,hurtbox:hurtbox(this.#content.mobs[m.templateId],m)});
    return observe(rect?list.filter(a=>overlaps(rect,a.hurtbox)):list);
  }
  async selectBody(id){
    this.#assert();const body=this.#content.bodies[id];invariant(body,'Unknown body');const request=++this.#bodyRequest;
    const admitted=avatarStates.get(this.#avatar);invariant(admitted.life==='alive','Avatar is dead');
    invariant(id==='avatar:default'||(!admitted.controls.seal&&!admitted.controls.stun),'Avatar skill control active');
    const prepared=lease(await this.#resources.prepareBody(body));
    try{
      if(this.#closed||request!==this.#bodyRequest){release(prepared);return false;}
      const old=avatarStates.get(this.#avatar);
      invariant(old.life==='alive','Avatar is dead');
      invariant(id==='avatar:default'||(!old.controls.seal&&!old.controls.stun),'Avatar skill control active');
      assertClearance(this.#map.definition,{x:old.movement.worldX,y:old.movement.worldY},body.movementBox);
      const name=movementAction(old.movement);invariant(body.actions[name],'Body does not support current movement');
      avatarStates.set(this.#avatar,{...old,bodyId:id,action:{name,elapsedMs:0},execution:null});
      const previous=this.#bodyLease;this.#bodyLease=prepared;this.#revision++;release(previous);
      this.#events.push({kind:'body-installed',bodyId:id});return true;
    }catch(error){release(prepared);throw error;}
  }
  async useSkill(id){
    this.#assert();invariant(this.#pendingTravel===null,'Map preparation pending');const skill=this.#content.playerSkills[id];invariant(skill,'Unregistered player skill');
    const current=avatarStates.get(this.#avatar);invariant(current.life==='alive'&&!current.controls.stun&&!current.controls.seal&&current.reactionMs===0,'Avatar cannot use skills now');
    if(skill.kind==='body-selection')return this.selectBody(skill.bodyId);
    const a=copy(avatarStates.get(this.#avatar));invariant(!a.execution,'Action occupied');invariant(a.bodyId===skill.requiredBodyId,'Skill requires another body');
    invariant(a.movement.mode!=='climb','Attack is unavailable while climbing');
    invariant(this.#content.bodies[a.bodyId].actions[skill.action],'Unsupported skill action');
    a.execution={id:`${this.#owner}:cast:${++this.#castSerial}`,skillId:id,elapsedMs:0,nodeDone:false};a.action={name:skill.action,elapsedMs:0};
    avatarStates.set(this.#avatar,a);this.#revision++;return a.execution.id;
  }
  cancelSkill(){this.#assert();const a=copy(avatarStates.get(this.#avatar));a.execution=null;a.action={name:movementAction(a.movement),elapsedMs:0};avatarStates.set(this.#avatar,a);this.#revision++;}
  relocate(point,facing=avatarStates.get(this.#avatar).movement.facing){
    this.#assert();invariant(this.#pendingTravel===null,'Map preparation pending');const a=copy(avatarStates.get(this.#avatar));
    assertClearance(this.#map.definition,point,this.#content.bodies[a.bodyId].movementBox);
    a.movement=pose(this.#map.definition,point,facing);a.continuity++;a.execution=null;a.action={name:a.movement.locomotion,elapsedMs:0};
    avatarStates.set(this.#avatar,a);this.#revision++;
  }
  async enterPortal(id){
    this.#assert();const source=this.#map,portal=source.definition.portals.find(p=>p.portalId===id);
    invariant(portal&&portal.target.entryPointId&&this.#content.maps[portal.target.mapId],'Portal outside profile');
    const a=avatarStates.get(this.#avatar);
    invariant(a.life==='alive'&&!a.controls.stun,'Avatar cannot enter portal now');
    invariant(Math.abs(a.movement.worldX-portal.position.x)<=24&&Math.abs(a.movement.worldY-portal.position.y)<=48,'Avatar is outside portal activation area');
    const target=this.#content.maps[portal.target.mapId],entries=target.entries.filter(e=>e.entryPointId===portal.target.entryPointId);
    invariant(entries.length===1,'Ambiguous portal arrival');
    const request=++this.#travelRequest;this.#pendingTravel=request;
    let prepared;
    try{
      prepared=lease(await this.#resources.prepareMap(target));
      if(this.#closed||request!==this.#travelRequest){release(prepared);return false;}
      const current=copy(avatarStates.get(this.#avatar)),body=this.#content.bodies[current.bodyId];
      assertClearance(target,entries[0].position,body.movementBox);
      current.movement=pose(target,entries[0].position,current.movement.facing);current.continuity++;current.execution=null;current.action={name:current.movement.locomotion,elapsedMs:0};
      const next=this.#newMap(target.id);
      this.#cache.set(source.id,source.snapshot());this.#map=next;avatarStates.set(this.#avatar,current);this.#bodyRequest++;
      const previous=this.#mapLease;this.#mapLease=prepared;prepared=null;this.#revision++;release(previous);
      this.#events.push({kind:'portal-committed',from:source.id,to:target.id,avatarId:this.#avatar.id});return true;
    }catch(error){release(prepared);throw error;}
    finally{if(this.#pendingTravel===request)this.#pendingTravel=null;}
  }
  cancelPortal(){this.#assert();this.#travelRequest++;this.#pendingTravel=null;}
  setAvatarDead(){
    this.#assert();this.cancelPortal();this.#bodyRequest++;
    const a=copy(avatarStates.get(this.#avatar));a.life='dead';a.execution=null;a.controls={};a.reactionMs=0;
    a.action={name:'stand',elapsedMs:0};avatarStates.set(this.#avatar,a);
    const map=copy(mapStates.get(this.#map));for(const m of map.mobs){m.target=null;m.ordinary=null;m.skillExecution=null;m.aggroMs=0;if(m.life==='active')m.action={name:'stand',elapsedMs:0};}
    mapStates.set(this.#map,map);this.#revision++;this.#events.push({kind:'avatar-died',avatarId:this.#avatar.id,generation:a.generation});
  }
  async respawn({mapId,position,bodyId='avatar:default'}){
    this.#assert();invariant(avatarStates.get(this.#avatar).life==='dead','Only a dead Avatar may respawn');
    const target=this.#content.maps[mapId],body=this.#content.bodies[bodyId];invariant(target&&body,'Unknown respawn content');
    assertClearance(target,position,body.movementBox);
    const request=++this.#travelRequest;this.#pendingTravel=request;let bodyLease,mapLease;
    try{
      bodyLease=lease(await this.#resources.prepareBody(body));mapLease=lease(await this.#resources.prepareMap(target));
      if(this.#closed||request!==this.#travelRequest){release(bodyLease);release(mapLease);return false;}
      const a=copy(avatarStates.get(this.#avatar)),source=this.#map;
      const next=target.id===source.id?source:this.#newMap(target.id);
      if(next!==source)this.#cache.set(source.id,source.snapshot());
      const movement=pose(target,position,'right');
      avatarStates.set(this.#avatar,{...a,life:'alive',generation:a.generation+1,bodyId,controls:{},reactionMs:0,protectionMs:2000,
        movement,action:{name:movement.locomotion,elapsedMs:0},execution:null,continuity:a.continuity+1});
      this.#map=next;release(this.#bodyLease);release(this.#mapLease);this.#bodyLease=bodyLease;this.#mapLease=mapLease;bodyLease=mapLease=null;
      this.#revision++;this.#events.push({kind:'avatar-respawned',avatarId:this.#avatar.id,generation:a.generation+1});return true;
    }catch(error){release(bodyLease);release(mapLease);throw error;}
    finally{if(this.#pendingTravel===request)this.#pendingTravel=null;}
  }
  restoreMap(snapshot){
    this.#assert();invariant(this.#pendingTravel===null,'Map preparation pending');
    const state=restored(snapshot,this.#map.definition,this.#owner,this.#content);
    mapStates.set(this.#map,state);for(const m of state.mobs)this.#lifeSerial=Math.max(this.#lifeSerial,Number(m.id.slice((this.#owner+':mob:').length)));this.#revision++;
  }
  spawnMob(slotId){
    this.#assert();invariant(this.#pendingTravel===null,'Map preparation pending');const state=copy(mapStates.get(this.#map));
    invariant(!state.mobs.some(m=>m.slotId===slotId),'Slot occupied');const slot=this.#map.definition.slots.find(s=>s.slotId===slotId);invariant(slot,'Unknown slot');
    const id=`${this.#owner}:mob:${this.#lifeSerial+1}`;state.mobs.push(spawn(this.#map.definition,slot,this.#content.mobs[slot.templateId],id));
    this.#lifeSerial++;mapStates.set(this.#map,state);this.#revision++;return id;
  }
  step(intent={},resolver=()=>({effect:'none'})){
    this.#assert();invariant(this.#pendingTravel===null,'Map preparation pending');invariant(typeof resolver==='function','Resolver required');
    for(const [key,value] of Object.entries(intent))invariant(['left','right','up','down','jumpPressed'].includes(key)&&typeof value==='boolean','Invalid movement intent');
    this.#inStep=true;
    try{
      const a=copy(avatarStates.get(this.#avatar)),m=copy(mapStates.get(this.#map)),events=[],newlyRetiring=new Set();
      a.reactionMs=Math.max(0,a.reactionMs-20);a.protectionMs=Math.max(0,a.protectionMs-20);
      for(const [family,control] of Object.entries(a.controls)){control.remainingMs-=20;control.elapsedMs+=20;if(control.remainingMs<=0){delete a.controls[family];events.push({kind:'control-expired',family});}}
      const body=this.#content.bodies[a.bodyId];
      const priorMovement=a.movement,footholds={segments:this.#map.definition.footholds};
      const blocked=a.execution||a.controls.stun||a.reactionMs>0||a.life!=='alive';
      const input=blocked?{}:{...intent,facing:intent.left&&!intent.right?'left':intent.right&&!intent.left?'right':a.movement.facing};
      const edges={jumpPressed:!blocked&&intent.jumpPressed===true,movementConfig:this.#profile};
      const ropes={segments:(this.#map.definition.ropes??[]).filter(r=>body.actions[r.l===1?'ladder':'rope'])};
      a.movement=a.life!=='alive'?a.movement:a.movement.mode==='climb'
        ?stepClimbMovement(a.movement,input,ropes,footholds,edges)
        :stepLandMovementWithRope(a.movement,input,footholds,a.execution?{segments:[]}:ropes,this.#profile,edges,stepMovement);
      if(!a.execution){
        const name=movementAction(a.movement);invariant(body.actions[name],'Movement not supported by body');
        const held=a.movement.mode==='climb'&&a.movement.worldY===priorMovement.worldY;
        a.action={name,elapsedMs:a.action.name===name?a.action.elapsedMs+(held?0:20):0};
      }
      else{
        const execution=a.execution,skill=this.#content.playerSkills[execution.skillId];execution.elapsedMs+=20;a.action.elapsedMs=execution.elapsedMs;
        if(!execution.nodeDone&&execution.elapsedMs>=skill.nodeTimesMs[0]){
          const area=worldRect(skill.range,a.movement,skill.rangeFacing);
          const targets=m.mobs.filter(mob=>mob.life==='active'&&overlaps(area,hurtbox(this.#content.mobs[mob.templateId],mob)))
            .sort((x,y)=>Math.abs(x.movement.worldX-a.movement.worldX)-Math.abs(y.movement.worldX-a.movement.worldX)
              ||this.#map.definition.slots.find(s=>s.slotId===x.slotId).order-this.#map.definition.slots.find(s=>s.slotId===y.slotId).order||x.id.localeCompare(y.id)).slice(0,skill.maxTargets);
          if(!targets.length)events.push({kind:'player-node',executionId:execution.id,nodeMs:skill.nodeTimesMs[0],outcome:'geometry-miss'});
          for(const target of targets){
            const fact={kind:'player-hit',executionId:execution.id,nodeMs:skill.nodeTimesMs[0],sourceId:this.#avatar.id,targetId:target.id,targetKind:'mob'};
            const effect=resolveFact(resolver,fact);events.push({...fact,effect});
            if(effect==='hit'){const template=this.#content.mobs[target.templateId];target.target=this.#avatar.id;target.aggroMs=template.aggroLeaseMs??template.ordinary.aggroLeaseMs;
              if(this.#content.combatPolicy&&!target.skillExecution&&!target.ordinary){target.reactionMs=this.#content.combatPolicy.reactionMs;target.action={name:'hit1',elapsedMs:0};}}
            if(effect==='retire'){target.life='retiring';target.target=null;target.ordinary=null;target.skillExecution=null;target.action={name:'die1',elapsedMs:0};target.retireMs=durationOf(this.#content.mobs[target.templateId].actions.die1);newlyRetiring.add(target.id);}
          }
          execution.nodeDone=true;
        }
        if(execution.elapsedMs>=durationOf(body.actions[skill.action])){a.execution=null;a.action={name:a.movement.locomotion,elapsedMs:0};}
      }
      for(const mob of m.mobs){
        const template=this.#content.mobs[mob.templateId],ordinary=template.ordinary;
        if(newlyRetiring.has(mob.id))continue;
        mob.action.elapsedMs+=20;mob.recoveryMs=Math.max(0,mob.recoveryMs-20);
        mob.reactionMs=Math.max(0,mob.reactionMs-20);
        if(mob.life==='retiring'){mob.retireMs=Math.max(0,mob.retireMs-20);continue;}
        mob.aggroMs=Math.max(0,mob.aggroMs-20);
        if(mob.aggroMs===0||a.life!=='alive'||Math.abs(mob.movement.worldX-a.movement.worldX)>(template.disengageDistance??ordinary?.disengageDistance??600)){mob.target=null;mob.ordinary=null;mob.skillExecution=null;mob.action={name:'stand',elapsedMs:mob.action.name==='stand'?mob.action.elapsedMs:0};}
        const skillBusy=stepMobSkill(mob,template,a,this.#avatar.id,hurtbox(body,a),this.#content.mobSkills,events,fact=>resolveFact(resolver,fact));
        if(mob.reactionMs===0&&mob.action.name==='hit1')mob.action={name:'stand',elapsedMs:0};
        if(ordinary&&!skillBusy&&mob.reactionMs===0&&mob.target===this.#avatar.id){
          const wasAttacking=Boolean(mob.ordinary);
          if(!mob.ordinary&&mob.recoveryMs===0){
            mob.movement.facing=a.movement.worldX<mob.movement.worldX?'left':'right';
            if(overlaps(worldRect(ordinary.range,mob.movement,ordinary.sourceFacing),hurtbox(body,a))){mob.ordinary={id:`${mob.id}:ordinary:${++mob.attackSerial}`,elapsedMs:0,nodeDone:false};mob.action={name:ordinary.action,elapsedMs:0};}
          }
          if(mob.ordinary){
            if(wasAttacking)mob.ordinary.elapsedMs+=20;mob.action.elapsedMs=mob.ordinary.elapsedMs;
            if(!mob.ordinary.nodeDone&&mob.ordinary.elapsedMs>=ordinary.nodeMs){
              if(overlaps(worldRect(ordinary.range,mob.movement,ordinary.sourceFacing),hurtbox(body,a))){
                const fact={kind:'mob-ordinary-hit',executionId:mob.ordinary.id,sourceId:mob.id,targetId:this.#avatar.id,targetKind:'avatar',nodeMs:ordinary.nodeMs};
                const effect=a.protectionMs>0?'none':resolveFact(resolver,fact);events.push({...fact,effect});if(effect==='hit')receiveReaction(a,mob,this.#content.combatPolicy);
              }else events.push({kind:'mob-ordinary-miss',sourceId:mob.id});
              mob.ordinary.nodeDone=true;
            }
            if(mob.ordinary.elapsedMs>=Math.max(ordinary.nodeMs,durationOf(template.actions[ordinary.action]))){mob.ordinary=null;mob.recoveryMs=ordinary.recoveryMs;mob.action={name:'stand',elapsedMs:0};}
          }
        }
        if(template.contact&&a.life==='alive'&&a.protectionMs===0&&overlaps(hurtbox(template,mob),hurtbox(body,a))){
          const fact={kind:'mob-contact-hit',sourceId:mob.id,targetId:this.#avatar.id,targetKind:'avatar'};
          const effect=resolveFact(resolver,fact);events.push({...fact,effect});if(effect==='hit')receiveReaction(a,mob,this.#content.combatPolicy);
        }
      }
      m.mobs=m.mobs.filter(mob=>mob.life!=='retiring'||mob.retireMs>0);m.timeMs+=20;
      const committed=events.map(e=>({...e,committedAtMs:this.#timeMs+20}));
      avatarStates.set(this.#avatar,a);mapStates.set(this.#map,m);this.#timeMs+=20;this.#revision++;this.#events.push(...committed);return observe(committed);
    }finally{this.#inStep=false;}
  }
  close(){this.#assert();this.#closed=true;this.#bodyRequest++;this.#travelRequest++;this.#pendingTravel=null;avatarStates.set(this.#avatar,{...avatarStates.get(this.#avatar),active:false,execution:null});release(this.#bodyLease);release(this.#mapLease);this.#cache.clear();}
}
