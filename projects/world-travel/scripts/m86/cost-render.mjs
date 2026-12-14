/** V5 additions to the M8.5 ordinary-attack, player and static-scene envelopes. */
import assert from 'node:assert/strict';
import { ordinaryBodyAppearance } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import { validateEffectData } from '../../../../src/presentation/components/ms-skill-visual/src/validate.mjs';
import { validateMobData } from '../../../../src/presentation/components/ms-mob/src/validate.mjs';

const size=v=>Buffer.byteLength(JSON.stringify(v));
const pixels=clip=>Math.max(...clip.frames.map(f=>f.width*f.height));
const bodyPixels=t=>Math.max(...Object.values(t.actions).map(pixels));
const defaultPixels=300*150;
const maxSeq=Number.MAX_SAFE_INTEGER;
const clipCosts=new WeakMap();
function effect(raw) {
  if(!clipCosts.has(raw)){
    const duration=raw.frames.reduce((n,f)=>n+f.durationMs,0);
    const frames=duration?raw.frames:raw.frames.map(f=>({...f,durationMs:0}));
    const clip=ordinaryBodyAppearance({...raw,frames,sourceFacing:'left',playback:{mode:'hold'}});
    const data={presentation:{sceneEpoch:maxSeq,effectKey:'e'.repeat(256)},clip};
    validateEffectData(data);
    clipCosts.set(raw,{pixels:pixels(clip),bytes:size(data)});
  }
  return clipCosts.get(raw);
}

function bodySize(t) {
  const skill=t.skillBindings?.length>0;
  const data={presentation:{sceneEpoch:maxSeq,bodyKey:'mob:e'+maxSeq+':v'+maxSeq+':body'},
    mirroring:t.mirroring,actions:skill?Object.fromEntries(Object.entries(t.actions).map(([k,v])=>[k,ordinaryBodyAppearance(v)])):t.actions,
    ...(skill?{skillTemplate:t.templateId}:{}),auxiliaryResources:t.auxiliaryResources};
  validateMobData(data);
  return size(data);
}

export function renderEnvelope(map,oldMap,baseline,bindings) {
  const byId=new Map(map.templates.map(t=>[t.templateId,t])), old=new Map(oldMap.templates.map(t=>[t.templateId,t]));
  let effects=0,children=0,canvasDelta=0,prepDelta=0,dataDelta=0,maxEffectData=0,maxBodyData=0;
  function reserve(count,clips){
    if(!clips.length||!count)return;
    const facts=clips.map(effect),px=Math.max(...facts.map(f=>f.pixels)),bytes=Math.max(...facts.map(f=>f.bytes));
    effects+=count;canvasDelta+=8*count*px;prepDelta+=8*count*Math.max(px,defaultPixels);
    dataDelta+=count*bytes;maxEffectData=Math.max(bytes,maxEffectData);
  }
  for(const family of ['seal','stun','slow'])reserve(1,bindings.filter(b=>b.family===family).map(b=>b.clips.affected));
  reserve(1,bindings.filter(b=>String(b.destination?.field)===map.mapId).map(b=>b.clips.affected));
  const mistAffected=[];
  for(const p of map.placements){
    const t=byId.get(p.templateId),o=old.get(p.templateId),bs=t.skillBindings;
    assert.deepEqual(t.ordinaryAttacks,o.ordinaryAttacks);
    const bytes=bodySize(t),px=bodyPixels(t),oldPx=bodyPixels(o);
    maxBodyData=Math.max(maxBodyData,bytes);dataDelta+=bytes-bodySize(o);
    canvasDelta+=4*(px-oldPx);prepDelta+=4*(Math.max(px,defaultPixels)-Math.max(oldPx,defaultPixels));
    reserve(1,bs.flatMap(b=>b.clips.effect?[b.clips.effect]:[]));
    reserve(1,bs.flatMap(b=>b.clips.mob?[b.clips.mob]:[]));
    for(const b of bs){
      if(b.family==='dispel')reserve(1,[b.clips.affected]);
      if(b.family==='mist'){
        const tiles=Math.ceil((b.sourceFields.rb[0]-b.sourceFields.lt[0])/35);
        reserve(tiles,Object.entries(b.clips).filter(([key])=>key.startsWith('tile/')).map(([,clip])=>clip));
        mistAffected.push(b.clips.affected);
      }
      if(b.family==='summon'){
        const child=byId.get(String(b.sourceFields[0]));
        assert.equal(child.templateId,String(b.sourceFields[1]));assert.equal(child.ordinaryAttacks.length,0);
        const n=b.sourceFields.limit;
        children+=n;const childPx=bodyPixels(child),bytes=bodySize(child);
        maxBodyData=Math.max(maxBodyData,bytes);dataDelta+=n*bytes;
        canvasDelta+=n*4*(childPx+defaultPixels);
        prepDelta+=n*4*(Math.max(childPx,defaultPixels)+defaultPixels);
        reserve(Math.min(2,n),[b.clips.externalSummon]);
        assert.ok(b.clips.externalSummon.frames.reduce((n,f)=>n+f.durationMs,0)<b.cooldownMs);
      }
    }
  }
  if(mistAffected.length){
    const duration=Math.max(...mistAffected.map(c=>c.frames.reduce((n,f)=>n+f.durationMs,0)));
    // Incoming arbitration selects at most one mist hit per 20 ms combat step,
    // including a body/context change which can reset contact protection.
    reserve(Math.ceil(duration/20),mistAffected);
  }
  if(children)assert.ok(map.placements.length+children<=80,'summon population exceeds the live cap');
  const dynamics=baseline.rank.dynamicNodes+effects+children;
  const capacity=Math.max(4,2**Math.ceil(Math.log2(dynamics)));
  return {effects,children,population:map.placements.length+children,dynamics,rank:(capacity+1)*(baseline.rank.staticUnits+1)-1,
    renderNodes:baseline.nodes.renderNodesEnvelope+effects+2*children,dataBytes:baseline.data.utf8EnvelopeBytes+dataDelta,
    maxEffectData,maxBodyData,canvasesAdded:2*(effects+children),retainedAdded:canvasDelta,preparationAdded:prepDelta};
}
