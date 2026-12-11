// Loaded only by the loopback DR-08 test server, outside the installation bundle.
// Never changes a skill, actor placement, outcome, clock callback or game executable.
const fixture=__M86_FIXTURE__;
const game=self.name==='loomrealm-adventure-map' && fixture.map;
let bootstrapRead=false;
function entryKey(key){
  if(game && key==='bootstrap' && !bootstrapRead){
    bootstrapRead=true;
    return fixture.map==='222000000'?'bootstrap':'map'+fixture.map;
  }
  return key;
}
function placeEntry(field){
  if(!game || !field.mobPlan)return field;
  if(field.mapId===fixture.map){
    const [x,y,layer,zM]=fixture.start;
    Object.assign(field.fieldState.player,{worldX:x,worldY:y,layer,zM,facing:'right'});
  }
  if(fixture.portal && [fixture.map,fixture.portal].includes(field.mapId)){
    const p=field.fieldState.player;
    field.portalLogicalIndex={formatVersion:1,mapId:field.mapId,entries:[{
      sourceOrder:0,name:'acceptance',type:2,x:p.worldX,y:p.worldY+8,
      targetMap:Number(field.mapId===fixture.map?fixture.portal:fixture.map),targetName:'acceptance',enabled:true}]};
  }
  return field;
}
if(game){
  let now=0,serial=-1;
  const intervals=new Map(),set=self.setInterval.bind(self),clear=self.clearInterval.bind(self);
  performance.now=()=>now;
  self.setInterval=(fn,ms,...args)=>{
    if(ms!==4)return set(fn,ms,...args);
    intervals.set(--serial,fn);return serial;
  };
  self.clearInterval=id=>{if(!intervals.delete(id))clear(id);};
  const random=crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues=array=>{
    if(!(array instanceof Uint32Array) || ![1,2].includes(array.length))return random(array);
    array[0]=array.length===1?fixture.seed:fixture.contactSeed;
    if(array.length===2)array[1]=7;
    return array;
  };
  const channel=new BroadcastChannel('m86-validation-clock');
  channel.onmessage=({data})=>{
    if(!data.request)return;
    now+=data.ms;
    for(const fn of intervals.values())fn();
    channel.postMessage({ack:data.request,now,intervals:intervals.size});
  };
}
