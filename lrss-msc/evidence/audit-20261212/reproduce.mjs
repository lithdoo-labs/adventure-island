// Audit probes: report observed deviations; do not modify application code.
// Run from any directory after building the LRSS content/client.
import {readFile,writeFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Handler} from '../../../src/runtime.mjs';
import {loadGroundContent,createHeadlessResources} from '../../../src/adapters/exported-content.mjs';
import {prepareCombatContent} from '../../../projects/world-travel/scripts/lrss/combat-content.mjs';
import {createGameServer} from '../../../projects/world-travel/scripts/test-hub/serve.mjs';
import {contactPairIntersection,resetContactMotion} from '../../../projects/world-travel/systems/adventure-map/contact-geometry.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const report=JSON.parse(await readFile(resolve(root,'projects/world-travel/dist/lrss-client/build-report.json'),'utf8'));
const base=await loadGroundContent(process.env.LRSS_CONTENT_DIR??report.contentDirectory);
const combat=(await prepareCombatContent(base)).runtime;
const movement={walkSpeed:125,jumpSpeed:555,gravityAcc:2000,fallSpeed:670};
const observations=[];
async function probe(id,fn){
  try{observations.push({id,...await fn()});}
  catch(error){observations.push({id,status:'probe-error',error:error.stack});}
}
async function create(content=base,options={}){
  return Handler.create(content,{position:{x:-45,y:333},movement,resources:createHeadlessResources(content),...options});
}

await probe('A05-same-map-portal',async()=>{
  const c=structuredClone(base),map=c.maps['222000000'];
  map.entries.push({entryPointId:'audit-arrival',position:{x:-45,y:333}});
  map.portals.push({portalId:'audit-local',position:{x:-45,y:333},target:{mapId:map.id,entryPointId:'audit-arrival'}});
  const h=await create(c);
  try{
    h.step();const beforeMap=h.map,before=h.map.state;
    await h.enterPortal('audit-local');const after=h.map.state;
    return {status:h.map!==beforeMap?'confirmed':'not-reproduced',expected:'Same MapInstance, population identity and clock',
      actual:{sameInstance:h.map===beforeMap,beforeTime:before.timeMs,afterTime:after.timeMs,beforeIds:before.mobs.map(m=>m.id),afterIds:after.mobs.map(m=>m.id)}};
  }finally{h.close();}
});

await probe('A06-ordinary-before-contact',async()=>{
  const c=structuredClone(combat),map=c.maps['222000000'];
  map.footholds=[{id:1,layer:1,platform:0,x1:-500,y1:0,x2:500,y2:0,prev:0,next:0}];map.ropes=[];
  c.mobs.contactOnly={...structuredClone(c.mobs['2230108']),id:'contactOnly',ordinary:null,contact:true};
  c.mobs['2230108'].contact=false;
  map.slots=[['contactOnly',0],['2230108',100]].map(([templateId,x],order)=>({slotId:'audit:'+order,templateId,order,
    spawnAnchor:{x,y:0,facing:'left'},spatialAnchor:{footholdId:1,layer:1,platform:0}}));
  const h=await create(c,{position:{x:0,y:0},bodyId:'morph:1001'});
  try{
    await h.useSkill('5121005');
    for(let n=0;n<200;n++){
      const ordinary=h.map.state.mobs[1].ordinary;
      if(ordinary&&!ordinary.nodeDone&&ordinary.elapsedMs+20>=c.mobs['2230108'].ordinary.nodeMs){
        const hits=h.step({},()=>({effect:'hit'})).filter(e=>e.targetKind==='avatar');
        return {status:hits[0]?.kind==='mob-contact-hit'&&hits[1]?.effect==='none'?'confirmed':'not-reproduced',
          expected:'Ordinary hit gets shared incoming protection before contact regardless of slot order',actual:hits};
      }
      h.step({},fact=>({effect:fact.kind==='player-hit'?'hit':'none'}));
    }
    return {status:'probe-error',error:'Ordinary node was not reached'};
  }finally{h.close();}
});

await probe('A07-unsupported-player-nodes',async()=>{
  const c=structuredClone(base);c.playerSkills['5121005'].nodeTimesMs=[270,540];
  const h=await create(c,{bodyId:'morph:1001'});
  try{
    await h.useSkill('5121005');let events=[];
    for(let n=0;n<50;n++)events.push(...h.step({},()=>({effect:'none'})));
    const nodes=events.filter(e=>e.kind==='player-hit').map(e=>e.nodeMs);
    return {status:nodes.includes(270)&&!nodes.includes(540)?'confirmed':'not-reproduced',expected:'Reject unsupported multi-node definition before resources/activation, or execute both',actual:{accepted:true,nodes}};
  }finally{h.close();}
});

await probe('A07-unsupported-mob-movement',async()=>{
  const c=structuredClone(base);c.mobs['2230108'].movementKind='patrol';
  const h=await create(c);
  try{
    const before=h.map.state.mobs[0].movement;for(let n=0;n<100;n++)h.step();
    const after=h.map.state.mobs[0].movement;
    return {status:JSON.stringify(before)===JSON.stringify(after)?'confirmed':'not-reproduced',expected:'Reject unsupported patrol definition instead of accepting a stationary Mob',actual:{accepted:true,before,after}};
  }finally{h.close();}
});

await probe('A08-content-mutation-during-preparation',async()=>{
  const c=structuredClone(base);let resume,preparedStamp,preparedRect;
  const gate=new Promise(r=>resume=r);
  const preparing=Handler.create(c,{position:{x:-45,y:333},movement,resources:{
    async prepareBody(def){preparedStamp=def.resourceStamp;preparedRect=[...def.actions.stand.frames[0].hurtbox];await gate;return {release(){}};},
    async prepareMap(){return {release(){}};}
  }});
  c.bodies['avatar:default'].resourceStamp='sha256:changed-after-preparation-start';
  c.bodies['avatar:default'].actions.stand.frames[0].hurtbox=[-99,-99,99,0];resume();
  const h=await preparing;
  try{return {status:'confirmed',expected:'Capture/validate immutable input before async preparation',actual:{preparedStamp,preparedRect,observedWorldHurtbox:h.queryActors()[0].hurtbox,handlerCreated:true}};}
  finally{h.close();}
});

await probe('A09-contact-geometry',async()=>{
  const c=structuredClone(combat);c.maps['222000000'].slots=c.maps['222000000'].slots.filter(s=>s.templateId==='2230108');
  const h=await create(c,{position:{x:15,y:333}});
  try{
    const a=h.avatar.state,m=h.map.state.mobs[0],rect=c.mobs['2230108'].actions.stand.frames[0].hurtbox;
    const shape=(r,facing)=>({facing,mainRect:{left:r[0],top:r[1],right:r[2],bottom:r[3]},contactRects:[]});
    const original=contactPairIntersection(shape([-22,-65,22,0],a.movement.facing),resetContactMotion({worldX:15,worldY:333}),
      shape(rect,m.movement.facing),resetContactMotion({worldX:m.movement.worldX,worldY:m.movement.worldY}));
    const hits=h.step({},()=>({effect:'hit'})).filter(e=>e.kind==='mob-contact-hit');
    return {status:original===null&&hits.length===1?'confirmed':'not-reproduced',expected:'Preserve original contact geometry (extra rectangles, contracted main box, motion sweep)',actual:{originalIntersection:original,newContactHits:hits,player:{x:15,y:333},mob:{x:45,y:333}}};
  }finally{h.close();}
});

await probe('A04-classic-preview',async()=>{
  const staging=resolve(root,'projects/world-travel/dist/staging/adventure-island');
  const exists=await stat(resolve(staging,'index.html')).then(s=>s.isFile()).catch(()=>false);
  async function requests(server){
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    try{
      const url='http://127.0.0.1:'+server.address().port;
      const start=await fetch(url+'/',{redirect:'manual'}),classic=await fetch(url+'/pwa/adventure-island/');
      await classic.arrayBuffer();return {rootStatus:start.status,location:start.headers.get('location'),classicStatus:classic.status};
    }finally{await new Promise(r=>server.close(r));}
  }
  const defaults=await requests(createGameServer()),normalized=await requests(createGameServer(staging));
  return {status:exists&&defaults.classicStatus===404&&normalized.classicStatus===200?'confirmed':'not-reproduced',
    expected:'Existing classic index must be served by the default factory',actual:{indexExists:exists,defaults,normalized}};
});

const result={scope:'Targeted audit probes, not feature acceptance',observations};
await writeFile(new URL('./reproductions.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(observations.some(o=>o.status==='probe-error'))process.exitCode=1;
