import assert from 'node:assert/strict';
import { collectRenderResources } from '../../../../src/presentation/components/ms-field/src/render-preparation.mjs';
import { RenderResourceService,RENDER_RESOURCE_DEFAULTS as cache } from '../../../../src/presentation/components/ms-field/src/render-resource-service.mjs';
import { SKILL_PRELOAD_LIMITS,SkillResourceCache,validateSkillResources } from '../../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs';
import { MOB_RENDER_LIMITS } from '../../../../src/presentation/components/ms-mob/src/limits.mjs';
import { FIELD_INPUT_LIMITS } from '../../../../src/presentation/components/ms-field/src/limits.mjs';
import { prepareSkillMap } from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import { createMapRuntime,createMapInstanceAllocator,captureSnapshot } from '../../systems/adventure-map/map/map-runtime-state.mjs';
import { createSkillRandom } from '../../systems/adventure-map/combat/mob/mob-skill-random.mjs';
import { MAP_STATE_CACHE_DEVELOPMENT_CONFIG } from '../../systems/adventure-map/map/map-state-cache.mjs';
import { projectViewportRelayoutUpdates } from '../../systems/adventure-map/presentation/field/viewport-view-projection.mjs';
import { applyProjectionPatches } from '../../systems/adventure-map/presentation/render-node-patches.mjs';
import { FIELD_CANVAS_LIMITS } from '../../../../src/presentation/components/ms-field/src/limits.mjs';
import { skillResourcesRenderNode } from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import { ordinaryMapEnvelope } from '../pwa/mob-ordinary-publication-budget.mjs';
import { auditPublishedSceneResources } from '../pwa/scene-resource-budget.mjs';
import { accountSceneCanvases } from '../pwa/scene-canvas-accounting.mjs';
import { decode,sha,fieldNs,mapNs } from './cost-candidate.mjs';
import { renderEnvelope } from './cost-render.mjs';
import { HandoffCache, HANDOFF_IMAGES } from './handoff-cache.mjs';
import { probeDirections } from './probe-handoff.mjs';

const key = r=>r.namespace+'\0'+r.key;
const union=(a,b)=>new Set([...a,...b]);
const ratios=[1,2,4];
const byId=rows=>new Map(rows.map(row=>[row.mapId,row]));

function initialSnapshotBytes(map,old,reviewed){
  const options={skillSeed:0,combatContext:{playerId:'player:adventure',playerSessionToken:'cost',sceneEpoch:1,contextRevision:0}};
  const init=plan=>captureSnapshot(createMapRuntime(plan,createMapInstanceAllocator(),options));
  const base=init(old);
  const snapshot={...base,formatVersion:5,compatibilityStamp:map.compatibilityStamp,skillRandom:createSkillRandom(0),
    mobs:base.mobs.map(m=>({...m,skill:{cooldownMs:0,nextSerial:1,ordinaryFirst:false,cast:null}}))};
  if(reviewed)assert.deepEqual(snapshot,init(reviewed));
  return Buffer.byteLength(JSON.stringify(snapshot));
}

function surfaceSizes(field) {
  const nodes=applyProjectionPatches(field.root.children,
    projectViewportRelayoutUpdates(field.root.children,{width:1280,height:720},{cameraX:0,cameraY:0}));
  return new Map(nodes.map(n=>[n.key,n.data]));
}

function rejectedSurface(node,surfaces,ratio){
  const d=surfaces.get(node.key);
  const frames=[d.image,...(d.frames??[]).map(f=>f.image),...Object.values(d.clips??{}).flatMap(c=>c.map(f=>f.image))].filter(Boolean);
  const sizes=frames.map(f=>[Math.round((d.layout?.canvasWidth??f.source.w)*ratio),Math.round((d.layout?.canvasHeight??f.source.h)*ratio)]);
  const over=sizes.filter(([w,h])=>w>FIELD_CANVAS_LIMITS.maxCanvasWidth||h>FIELD_CANVAS_LIMITS.maxCanvasHeight||w*h>FIELD_CANVAS_LIMITS.maxCanvasPixels);
  assert.ok(over.length,'unexplained rejected surface '+node.key);
  const sizesOverLimit=[...new Map(over.map(([width,height])=>[width+'x'+height,{
    width,height,excessWidth:Math.max(0,width-FIELD_CANVAS_LIMITS.maxCanvasWidth),
    excessHeight:Math.max(0,height-FIELD_CANVAS_LIMITS.maxCanvasHeight),
    excessPixels:Math.max(0,width*height-FIELD_CANVAS_LIMITS.maxCanvasPixels),
  }])).values()];
  return {...node,sizesOverLimit};
}

function imagesIn(content) {
  const images=new Map();
  for(const e of content.filter(e=>e.mime==='image/png')){
    const bytes=Buffer.from(e.body,'base64');
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.toString('ascii',12,16),'IHDR');
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
    images.set(key(e),{width,height,raw:bytes.length,rgba:width*height*4,body:e.body,
      resource:{namespace:e.namespace,key:e.key,contentVersion:'sha256:'+sha(bytes)}});
  }
  return images;
}

async function cacheProbe(sets,images) {
  let reads=0;
  const service=new RenderResourceService({resource:async(_,namespace,k,contentVersion)=>{
    reads++;const img=images.get(key({namespace,key:k}));
    assert.equal(contentVersion,img.resource.contentVersion);
    return {contentVersion,mime:'image/png',bytes:Buffer.from(img.body,'base64')};
  }});
  const open=async keys=>{
    const leases=[...keys].map(k=>{
      const {width,height,resource}=images.get(k);
      return service.acquire(resource,{width,height,exactSize:true,
        decodeBitmap:async blob=>{const header=Buffer.from(await blob.slice(0,24).arrayBuffer());
          return {width:header.readUInt32BE(16),height:header.readUInt32BE(20),close(){}};}});
    });
    await Promise.all(leases.map(l=>l.ready));return leases;
  };
  const fact=()=>({reads,decodes:service.decodes,retainedRgba:service.bytes,refs:service.diagnostics().refs});
  const a=await open(sets[0]),cold=fact(),b=await open(sets[1]),overlap=fact();
  assert.equal(overlap.decodes,union(...sets).size);
  for(const lease of [...a,...b])lease.release();
  const warm=await open(union(...sets)),hot=fact();assert.equal(hot.reads,overlap.reads);assert.equal(hot.decodes,overlap.decodes);
  for(const lease of warm)lease.release();
  service.configure({idleTtlMs:0});const released=fact();assert.equal(released.retainedRgba,0);
  return {cold,overlap,hot,released};
}

export async function auditScenes(base,installed,{handoff=false}={}) {
  const legacy=await auditPublishedSceneResources(base.content);
  const oldFields=byId(legacy.plans),oldRanks=byId(legacy.renderBudgets.maps);
  const canvases=ratios.map(paintRatio=>byId(accountSceneCanvases(legacy.plans,legacy.skillPlan,{paintRatio,attackPlan:legacy.attackPlan}).maps));
  const images=imagesIn(installed.content);
  const checked=(ref,width,height,exact=true)=>{
    const k=key(ref),img=images.get(k);assert.ok(img,'missing PNG '+k);
    assert.equal(ref.contentVersion,img.resource.contentVersion,k);
    if(width!==undefined)assert.ok(exact?width===img.width:width<=img.width,k);
    if(height!==undefined)assert.ok(exact?height===img.height:height<=img.height,k);
    return k;
  };
  const measure=keys=>{let raw=0,rgba=0;for(const k of keys){const i=images.get(k);raw+=i.raw;rgba+=i.rgba;}return {images:keys.size,raw,rgba};};
  const attack=decode(installed.content.find(e=>e.key==='m86.player-attack'));
  for(const k of ['skills','glyphs'])assert.deepEqual(attack[k],legacy.attackPlan[k]);
  const playerFrames=[...skillResourcesRenderNode(legacy.skillPlan).data.resources,
    ...Object.values(attack.skills).flatMap(s=>Object.values(s.effects).flatMap(e=>e.clip.frames)),...attack.glyphs];
  const playerPNGs=new Set(playerFrames.map(f=>checked(f.resource,f.width,f.height)));
  const avatar=new Set(installed.content.filter(e=>e.namespace==='struct.AdventureAvatarPlan').flatMap(e=>
    collectRenderResources(decode(e)).map(d=>checked(d.resource,d.width,d.height,false))));
  const bindings=decode(installed.content.find(e=>e.key==='m86.mob-skill.v2')).templates.flatMap(t=>t.bindings);
  const slots=new Set(bindings.filter(b=>['seal','slow','stun'].includes(b.family)).flatMap(b=>b.clips.affected.frames.map(f=>checked(f.resource,f.width,f.height))));
  const maps=[],privateSets=[],issues=[];
  const limit=(mapId,category,actual,maximum)=>{if(actual>maximum)issues.push({mapId,category,actual,maximum,excess:actual-maximum});};
  const rawMaps=byId(installed.content.filter(e=>e.namespace===mapNs).map(decode));
  const fields=installed.content.filter(e=>e.namespace===fieldNs).map(decode).sort((a,b)=>a.mapId.localeCompare(b.mapId));
  for(const field of fields){
    const m=field.mobPlan,id=m.mapId;assert.deepEqual(rawMaps.get(id),m);assert.equal(m.formatVersion,5);
    let reviewed=null;
    try{reviewed=await prepareSkillMap(m);}catch(err){if(err.message!=='unsupported M8.6 map bindings')throw err;}
    const prepared=new Set(m.preparedImages.map(r=>checked(r,r.width,r.height)));
    const preparedSize=measure(prepared);
    limit(id,'preparedImages',prepared.size,MOB_RENDER_LIMITS.maxImages);
    limit(id,'preparedRGBA',preparedSize.rgba,MOB_RENDER_LIMITS.maxDecodedBytes);
    const skillFrames=m.preparedImages.filter(r=>r.namespace==='resource.MobSkill').map(({width,height,...resource})=>({width,height,resource}));
    const declarations=[...playerFrames,...skillFrames].map(({width,height,resource})=>({width,height,resource}));
    const manifest=new Set(declarations.map(f=>checked(f.resource,f.width,f.height)));
    for(const k of slots)assert.ok(manifest.has(k),'missing carried status on '+id);
    const manifestSize=measure(manifest);
    limit(id,'manifestDeclarations',declarations.length,SKILL_PRELOAD_LIMITS.maxResources);
    limit(id,'manifestRGBA',manifestSize.rgba,SKILL_PRELOAD_LIMITS.maxBytes);
    const manifestData={resources:[...validateSkillResources({resources:declarations}).values()]};
    const scene=union(avatar,manifest);
    for(const d of collectRenderResources(field))scene.add(checked(d.resource,d.width,d.height,false));
    for(const k of prepared)scene.add(k);
    const ordinary=ordinaryMapEnvelope(field),active=new Set(manifest),hits=new Map();
    for(const {kinds} of ordinary.sources){
      for(const clip of [...kinds.effect,...kinds.ball])for(const f of clip.frames)active.add(checked(f.resource,f.width,f.height));
      for(const clip of kinds.hit){const keys=clip.frames.map(f=>checked(f.resource,f.width,f.height));hits.set(JSON.stringify(keys),keys);}
    }
    const state={scene,manifest,active,hits:[[],...hits.values()]};privateSets.push(state);
    const activeSize=activeUnion(state,manifest,measure);
    limit(id,'activeSkillImages',activeSize.images,SKILL_PRELOAD_LIMITS.maxResources);
    limit(id,'activeSkillRGBA',activeSize.rgba,SKILL_PRELOAD_LIMITS.maxBytes);
    const render=renderEnvelope(m,oldFields.get(id).mobPlan,oldRanks.get(id),bindings);
    // The skill preparation domain owns its own root outside the moving scene.
    render.manifestDataBytes=Buffer.byteLength(JSON.stringify(manifestData));
    render.renderNodes+=1;
    render.dataBytes+=render.manifestDataBytes;
    limit(id,'dynamicNodes',render.dynamics,1024);limit(id,'stackRank',render.rank,FIELD_INPUT_LIMITS.stackRankMax);
    limit(id,'population',render.population,128);
    const surfaces=surfaceSizes(field);
    const canvas=canvases.map((rows,i)=>{
      const c=rows.get(id);
      return {ratio:ratios[i],rejections:c.rejections.map(n=>rejectedSurface(n,surfaces,ratios[i])),canvases:c.canvases+render.canvasesAdded,
        retained:c.retainedRgbaBytes+render.retainedAdded,preparation:c.preparationRgbaBytes+render.preparationAdded,scratch:c.paintScratchRgbaBytes};
    });
    const bytes=measure(scene);limit(id,'sceneRGBA',bytes.rgba,cache.maxDecodedBytes);limit(id,'rawRetention',bytes.raw,cache.maxRawBytes);
    maps.push({mapId:id,admitted:Boolean(reviewed),initialSnapshotBytes:initialSnapshotBytes(m,oldFields.get(id).mobPlan,reviewed),
      placementCount:m.placements.length,localSkillBindings:m.templates.reduce((n,t)=>n+t.skillBindings.length,0),
      scene:bytes,prepared:preparedSize,manifest:{...manifestSize,declarations:declarations.length},activeSkill:activeSize,render,canvas});
  }
  assert.equal(maps.length,122);
  const pairColumns=['a','b','images','rgba','raw','skillImages','skillRGBA','renderNodes','dataBytes','manifestImages','manifestRGBA',
    ...ratios.flatMap(r=>['retained','preparation','scratch','canvases','rejected'].map(k=>k+r))];
  const frame=k=>{const {width,height,resource}=images.get(k);return {width,height,resource};};
  const handoffProbe=handoff?await probeDirections(installed,fields,privateSets,images,frame):null;
  const overlapLimit=handoff?HANDOFF_IMAGES:SKILL_PRELOAD_LIMITS.maxResources;
  let recoveredPairs=0;
  function checkCandidateDirection(a,b,source,target,count){
    const hit=source.hits.find(h=>union(union(source.active,target.manifest),h).size===count);
    const cache=new HandoffCache({resource(){throw Error('reservation must not read');}});
    const current=cache.createLease({manifest:true,mapId:a,epoch:0});
    current.retain([...source.manifest].map(frame));
    const effects=cache.createLease({epoch:0});
    effects.retain([...union(source.active,hit)].filter(k=>!source.manifest.has(k)).map(frame));
    const arriving=cache.createLease({manifest:true,mapId:b,fromMapId:a,epoch:1});
    arriving.retain([...target.manifest].map(frame));
    assert.equal(cache._retained(null,null).size,count);
    current.close();
    assert.equal(cache.owner.maxEntries,256);
    assert.equal(cache._retained(null,null).size,target.manifest.size);
    arriving.close();
  }
  function checkLeaseOverlap(before,after,expectRejection){
    const cache=new SkillResourceCache({resource(){throw Error('retain must not fetch');}});
    const first=cache.createLease(),second=cache.createLease({manifest:true});
    first.retain([...before].map(frame));
    const retainSecond=()=>second.retain([...after].map(frame));
    if(expectRejection){
      assert.throws(retainSecond,/invalid skill resource manifest/);
      assert.equal(first.frames.size,before.size);
      assert.equal(second.frames.size,0);
    }else retainSecond();
    first.close();
    retainSecond();
    assert.equal(second.frames.size,after.size);
    second.close();
  }
  const pairs=[];let peak=null,peakManifest=null;
  for(let i=0;i<maps.length;i++)for(let j=i;j<maps.length;j++){
    const a=maps[i],b=maps[j],s=privateSets[i],t=privateSets[j];
    const bytes=measure(union(s.scene,t.scene));
    const left=activeUnion(s,t.manifest,measure),right=activeUnion(t,s.manifest,measure);
    const count=Math.max(left.images,right.images),rgba=Math.max(left.rgba,right.rgba);
    const manifests=measure(union(s.manifest,t.manifest));
    if(!peakManifest||manifests.images>peakManifest.images)peakManifest={i,j,...manifests};
    const id=a.mapId+'/'+b.mapId;
    limit(id,'pairRGBA',bytes.rgba,cache.maxDecodedBytes);limit(id,'rawRetention',bytes.raw,cache.maxRawBytes);
    if(handoff && count>SKILL_PRELOAD_LIMITS.maxResources && count<=overlapLimit){
      checkCandidateDirection(a.mapId,b.mapId,s,t,left.images);
      checkCandidateDirection(b.mapId,a.mapId,t,s,right.images);
      recoveredPairs++;
    }
    if(handoff)limit(id,'overlapSkillImages',count,overlapLimit);
    else if(count>SKILL_PRELOAD_LIMITS.maxResources){
      const source=left.images>=right.images?s:t,target=source===s?t:s;
      const manifestOnly=manifests.images>SKILL_PRELOAD_LIMITS.maxResources;
      const before=manifestOnly?source.manifest:union(source.active,source.hits.find(hit=>
        union(union(source.active,target.manifest),hit).size===count));
      checkLeaseOverlap(before,target.manifest,true);
      issues.push({mapId:id,category:'overlapSkillImages',actual:count,maximum:SKILL_PRELOAD_LIMITS.maxResources,
        excess:count-SKILL_PRELOAD_LIMITS.maxResources,manifestImages:manifests.images,
        manifestExcess:Math.max(0,manifests.images-SKILL_PRELOAD_LIMITS.maxResources),
        activeFromA:left.images,activeFromB:right.images,
        rejectionAndRecovery:manifestOnly?'two-manifests':'with-source-ordinary-envelope'});
    }
    limit(id,'overlapSkillRGBA',rgba,SKILL_PRELOAD_LIMITS.maxBytes);
    pairs.push([a.mapId,b.mapId,bytes.images,bytes.rgba,bytes.raw,count,rgba,a.render.renderNodes+b.render.renderNodes,
      a.render.dataBytes+b.render.dataBytes,manifests.images,manifests.rgba,...a.canvas.flatMap((c,k)=>{const d=b.canvas[k];return [c.retained+d.retained,
        c.preparation+d.preparation,c.scratch+d.scratch,c.canvases+d.canvases,Number(Boolean(c.rejections.length||d.rejections.length))];})]);
    if(!peak||bytes.rgba>peak.rgba)peak={i,j,...bytes};
  }
  assert.equal(pairs.length,7503);
  const {i,j}=peak;
  const probe=await cacheProbe([privateSets[i].scene,privateSets[j].scene],images);
  assert.equal(probe.overlap.retainedRgba,peak.rgba);
  const rejected=peakManifest.images>overlapLimit||peakManifest.rgba>SKILL_PRELOAD_LIMITS.maxBytes;
  if(!handoff)checkLeaseOverlap(privateSets[peakManifest.i].manifest,privateSets[peakManifest.j].manifest,rejected);
  return {carriedStatusImages:slots.size,persistentPlayerImages:playerPNGs.size,maps,issues,pairColumns,pairs,
    ...(handoff?{handoff:{singleImages:SKILL_PRELOAD_LIMITS.maxResources,overlapImages:overlapLimit,
      maxBytes:SKILL_PRELOAD_LIMITS.maxBytes,recoveredPairs,...handoffProbe}}:{}),
    sceneResourceUnion:measure(new Set(privateSets.flatMap(row=>[...row.scene]))),
    snapshotCache:MAP_STATE_CACHE_DEVELOPMENT_CONFIG,
    manifestProbe:{maps:[maps[peakManifest.i].mapId,maps[peakManifest.j].mapId],images:peakManifest.images,rgba:peakManifest.rgba,rejected},
    probe:{maps:[maps[i].mapId,maps[j].mapId],...probe}};
}

function activeUnion(scene,otherManifest,measure){
  const retained=union(scene.active,otherManifest);
  const total=measure(retained);let count=0,rgba=0;
  for(const hit of scene.hits){
    const additional=measure(new Set(hit.filter(k=>!retained.has(k))));
    count=Math.max(count,additional.images);rgba=Math.max(rgba,additional.rgba);
  }
  return {images:total.images+count,rgba:total.rgba+rgba};
}
