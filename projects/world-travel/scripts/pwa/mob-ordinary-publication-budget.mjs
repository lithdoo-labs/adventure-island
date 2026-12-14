/** M8.5 data, active shared-cache and sparse-rank envelopes. No runtime admission shortcuts. */
import {validateMobData} from '../../../../src/presentation/components/ms-mob/src/validate.mjs';
import {validateEffectData} from '../../../../src/presentation/components/ms-skill-visual/src/validate.mjs';
import {validateSkillResources,skillResourceKey,SKILL_PRELOAD_LIMITS} from '../../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs';
import {SKILL_VISUAL_LIMITS} from '../../../../src/presentation/components/ms-skill-visual/src/limits.mjs';
import {FIELD_INPUT_LIMITS} from '../../../../src/presentation/components/ms-field/src/limits.mjs';
import {validateFieldTree} from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import {ordinaryBodyAppearance} from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import {planWorldRanks} from '../../systems/adventure-map/presentation/field/world-rank-plan.mjs';
import {attachedEffectOrderKey,damageNumberWorldOrderKey} from '../../../../src/content/map/world-order.mjs';
import {ATTACK_PRESENTATIONS,attackClipAtSpeed,PRESENTATION_ATTACK_SPEED} from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import {layoutDamageNumber} from '../../systems/adventure-map/presentation/combat/damage-number-projection.mjs';
import {auditAttackFeedbackSlots} from './attack-feedback-budget.mjs';
import {CONTACT_NUMBER_MS,CONTACT_PROTECTION_MS} from '../../systems/adventure-map/combat/contact/contact-state.mjs';

const max=values=>Math.max(0,...values),bytes=value=>Buffer.byteLength(JSON.stringify(value));
const peakPixels=clip=>max(clip.frames.map(f=>f.width*f.height));
const MAX=Number.MAX_SAFE_INTEGER;
const cleanResourceFrame=({resource,width,height})=>({resource,width,height});

/** A source has at most one effect and one ball; a player has at most one ordinary hit. */
export function ordinaryMapEnvelope(plan){
  const templates=new Map(plan.mobPlan.templates.map(t=>[t.templateId,t]));
  const sources=[];let effects=0,balls=0,hitPixels=0;
  for(const placement of plan.mobPlan.placements){
    const t=templates.get(placement.templateId),attacks=t.ordinaryAttacks??[];
    const kinds=Object.fromEntries(['effect','ball','hit'].map(kind=>[kind,attacks.flatMap(a=>a.clips[kind]?[a.clips[kind]]:[])]));
    effects+=Number(kinds.effect.length>0);balls+=Number(kinds.ball.length>0);
    hitPixels=Math.max(hitPixels,...kinds.hit.map(peakPixels));
    sources.push({placement,template:t,kinds,effectPixels:max(kinds.effect.map(peakPixels)),ballPixels:max(kinds.ball.map(peakPixels))});
  }
  return {sources,effects,balls,hits:hitPixels?1:0,hitPixels,auxiliaryNodes:effects+balls+(hitPixels?1:0)};
}

export function auditM85RenderBudgets(plans,skillPlan,attackPlan,sharedFrames,{stackRankMax=FIELD_INPUT_LIMITS.stackRankMax,maxDynamics=1024,
  effectDataLimit=SKILL_VISUAL_LIMITS.maxDataBytes,sharedResourceLimit=SKILL_PRELOAD_LIMITS.maxResources,sharedByteLimit=SKILL_PRELOAD_LIMITS.maxBytes,sceneNumberLimit=8}={}){
  if(!plans.length)throw new TypeError('empty M8.5 scene population');
  const numberPeaks={outgoing:auditAttackFeedbackSlots(skillPlan,attackPlan).peaks.numbers,incoming:Math.ceil(CONTACT_NUMBER_MS/CONTACT_PROTECTION_MS)};
  numberPeaks.joint=numberPeaks.outgoing+numberPeaks.incoming;
  if(numberPeaks.joint>sceneNumberLimit)throw new RangeError('RESOURCE_LIMIT joint scene number count');
  const useSlots=Object.entries(ATTACK_PRESENTATIONS).reduce((n,[id,p])=>{
    const clip=attackClipAtSpeed(skillPlan.morph.actions[p.action],PRESENTATION_ATTACK_SPEED);
    return n+Math.ceil(skillPlan.effects[id].durationMs/(clip.frames.reduce((s,f)=>s+f.durationMs,0)+p.extraReuseMs));
  },1); // one Transform node, shared with the existing player preparation owner
  const byTemplate=new Map(),maps=[];
  const effectData=clip=>{const data={clip:ordinaryBodyAppearance(clip),presentation:{sceneEpoch:MAX,effectKey:'e'.repeat(256)}};
    validateEffectData(data);const size=bytes(data);if(size>effectDataLimit)throw new RangeError('RESOURCE_LIMIT effect data');return size;};
  const useData=max([...Object.values(skillPlan.effects),...Object.values(skillPlan.transformEffects)].map(e=>effectData(e.clip)));
  const outgoingData=Object.fromEntries(['hit','mob'].map(kind=>[kind,max(Object.values(attackPlan.skills).map(s=>effectData(s.effects[kind].clip)))]));
  let numberData=0;
  for(const glyphs of [skillPlan.damageGlyphs,attackPlan.glyphs])for(let amount=0;amount<=200;amount++){
    const digits=amount?String(amount).length:0;
    for(let mask=0;mask<2**digits;mask++)numberData=Math.max(numberData,bytes(layoutDamageNumber({kind:amount?'damage':'miss',amount,
      sceneEpoch:MAX,eventId:MAX+':'+MAX,jitter:Array.from({length:digits},(_,i)=>(mask>>i)&1)},glyphs)));
  }
  for(const plan of plans){
    if(plan.mobPlan.formatVersion!==4)throw new TypeError('M8.5 render budget requires map v4');
    const rootValidation=validateFieldTree(plan.root);
    if(!rootValidation.ok)throw new TypeError('invalid published scene: '+rootValidation.detail);
    const envelope=ordinaryMapEnvelope(plan),sourceResources=new Map(sharedFrames.map(f=>[skillResourceKey(f),cleanResourceFrame(f)])),hitClips=[];
    let mobDataBytes=0,effectDataBytes=0,ballDataBytes=0,hitDataBytes=0;
    for(const {placement,template,kinds}of envelope.sources){
      let fact=byTemplate.get(template.templateId);
      if(!fact){
        const presentation={sceneEpoch:MAX,bodyKey:'mob:e'+MAX+':v'+MAX+':body'};
        const data={presentation,mirroring:template.mirroring,actions:template.actions,auxiliaryResources:template.auxiliaryResources};validateMobData(data);
        const clipData=Object.fromEntries(['effect','ball','hit'].map(kind=>[kind,max(template.ordinaryAttacks.flatMap(a=>a.clips[kind]?[effectData(a.clips[kind])]:[]))]));
        fact={templateId:template.templateId,bodyDataBytes:bytes(data),clipDataBytes:clipData,
          maximumBodyAttackPixels:max(template.ordinaryAttacks.map(a=>peakPixels(a.body)))};byTemplate.set(template.templateId,fact);
      }
      mobDataBytes+=fact.bodyDataBytes;effectDataBytes+=fact.clipDataBytes.effect;ballDataBytes+=fact.clipDataBytes.ball;
      hitDataBytes=Math.max(hitDataBytes,fact.clipDataBytes.hit);
      for(const clip of [...kinds.effect,...kinds.ball])for(const frame of clip.frames)sourceResources.set(skillResourceKey(frame),cleanResourceFrame(frame));
      hitClips.push(...kinds.hit);
    }
    let cacheImages=0,cacheBytes=0;
    for(const clip of [null,...hitClips]){
      const union=new Map(sourceResources);for(const frame of clip?.frames??[])union.set(skillResourceKey(frame),cleanResourceFrame(frame));
      const frames=[...validateSkillResources({resources:[...union.values()]}).values()];
      const size=frames.reduce((n,f)=>n+f.width*f.height*4,0);
      if(frames.length>sharedResourceLimit||size>sharedByteLimit)throw new RangeError('RESOURCE_LIMIT active ordinary shared cache');
      cacheImages=Math.max(cacheImages,frames.length);cacheBytes=Math.max(cacheBytes,size);
    }
    const statics=plan.worldDepthPlan.staticUnits.map(u=>({key:u.planKey,firstOrderKey:u.firstOrderKey,lastOrderKey:u.lastOrderKey}));
    let rankCapacity=0,maximumRank=0,dynamicNodes=0;
    for(const side of [0,1]){
      const player=plan.worldDepthPlan.playerOrderKeys[side?plan.worldDepthPlan.playerOrderKeys.length-1:0];
      const dynamics=[{key:'player:adventure',orderKey:player}],owners=[];
      const add=(key,owner,castSerial,componentIndex=0)=>dynamics.push({key,orderKey:attachedEffectOrderKey(owner,{relation:'after',castSerial,componentIndex})});
      for(const {placement,kinds}of envelope.sources){
        const reachable=plan.worldDepthPlan.reachableOrderKeys[placement.placementId],owner=reachable[side?reachable.length-1:0];owners.push(owner);
        dynamics.push({key:'body:'+placement.placementId,orderKey:owner});
        if(kinds.effect.length)add('effect:'+placement.placementId,owner,MAX,0);
        if(kinds.ball.length)add('ball:'+placement.placementId,reachable[side?0:reachable.length-1],MAX,1);
      }
      for(let i=0;i<useSlots;i++)add('use:'+i,player,i+1);
      if(envelope.hits)add('ordinary-player-hit',player,MAX,2);
      if(owners.length)for(let i=0;i<8;i++)for(const [kind,index]of [['hit',10],['mob',11]])add('outgoing:'+kind+':'+i,owners[i%owners.length],i+1,index);
      // Existing scene limit is eight total numbers, although each business owner has eight buffer slots.
      for(let i=0;i<8;i++)dynamics.push({key:'number:'+i,orderKey:damageNumberWorldOrderKey({sceneEpoch:MAX,eventId:MAX+':'+(i+1)})});
      if(dynamics.length>maxDynamics)throw new RangeError('RESOURCE_LIMIT dynamic node count');
      const ranks=planWorldRanks({staticUnits:statics,dynamics});
      const rank=(ranks.capacity+1)*(statics.length+1)-1;
      if(rank>stackRankMax)throw new RangeError('RESOURCE_LIMIT sparse rank envelope');
      rankCapacity=Math.max(rankCapacity,ranks.capacity);maximumRank=Math.max(maximumRank,rank);dynamicNodes=Math.max(dynamicNodes,dynamics.length);
    }
    let staticDataBytes=0,staticMaxNodeData=0,baseNodes=0;
    const visit=node=>{const size=bytes(node.data);staticDataBytes+=size;staticMaxNodeData=Math.max(staticMaxNodeData,size);baseNodes++;(node.children??[]).forEach(visit);};visit(plan.root);
    const morphDataBytes=bytes({presentation:{sceneEpoch:MAX,bodyKey:'player:adventure:body:'+'9'.repeat(16)},actions:skillPlan.morph.actions});
    if(morphDataBytes>SKILL_VISUAL_LIMITS.maxDataBytes)throw new RangeError('RESOURCE_LIMIT Morph data');
    const transientDataBytes=effectDataBytes+ballDataBytes+hitDataBytes+useSlots*useData+8*(outgoingData.hit+outgoingData.mob)+8*numberData;
    // Includes both Avatar data and a Morph payload as a conservative body replacement envelope.
    const dataBytes=staticDataBytes+morphDataBytes+mobDataBytes+transientDataBytes;
    maps.push({mapId:plan.mapId,population:envelope.sources.length,ordinary:{effects:envelope.effects,balls:envelope.balls,hits:envelope.hits,total:envelope.auxiliaryNodes},
      rank:{staticUnits:statics.length,dynamicNodes,capacity:rankCapacity,maximumRank,endpointScenarios:2},
      data:{utf8EnvelopeBytes:dataBytes,staticDataBytes,staticMaxNodeDataBytes:staticMaxNodeData,morphDataBytes,mobBodyDataBytes:mobDataBytes,
        sourceEffectDataBytes:effectDataBytes,ballDataBytes,hitDataBytes,transientDataBytes},
      nodes:{renderNodesEnvelope:baseNodes+2*envelope.sources.length+envelope.auxiliaryNodes+useSlots+8+16},
      activeSkillCache:{images:cacheImages,decodedBytes:cacheBytes}});
  }
  const pairs=[];for(let i=0;i<maps.length;i++)for(let j=i;j<maps.length;j++){
    const a=maps[i],b=maps[j];pairs.push({maps:[a.mapId,b.mapId],utf8DataEnvelopeBytes:a.data.utf8EnvelopeBytes+b.data.utf8EnvelopeBytes,
      renderNodesEnvelope:a.nodes.renderNodesEnvelope+b.nodes.renderNodesEnvelope,dynamicNodes:a.rank.dynamicNodes+b.rank.dynamicNodes,
      maximumIndependentSceneRank:Math.max(a.rank.maximumRank,b.rank.maximumRank)});
  }
  return {limits:{stackRankMax,maxDynamics,effectDataBytes:effectDataLimit,sceneNumberLimit,activeSkillCache:{images:sharedResourceLimit,decodedBytes:sharedByteLimit}},numberPeaks,
    maps,pairCount:pairs.length,pairs,templates:[...byTemplate.values()],
    maximumRankMap:maps.reduce((a,b)=>a.rank.maximumRank>b.rank.maximumRank?a:b),
    maximumDataPair:pairs.reduce((a,b)=>a.utf8DataEnvelopeBytes>b.utf8DataEnvelopeBytes?a:b),
    maximumActiveCacheMap:maps.reduce((a,b)=>a.activeSkillCache.images>b.activeSkillCache.images?a:b),
    notes:['Full Mob auxiliary preload is owned by the scene barrier/RenderResourceService; it does not reserve every auxiliary in SkillResourceCache.',
      'Active shared SkillResourceCache union includes the persistent player manifest, every source effect/ball possibility and one player-hit clip. Duplicated instances share physical keys.',
      'Only one map executes combat. Successful Portal clears source ordinary owners before the target can start an ordinary attack. Two-scene image unions are checked separately.',
      'Rank endpoints include captured ball depth opposite current source depth. Capacity arithmetic bounds every sparse slot; independent scene rank namespaces are never added.',
      'UTF-8 data/render-node envelopes are conservative serialized descriptions, not measured JS heap, transport or GPU memory. No aggregate data hard limit is invented.',
      'Numbers use the existing scene total of eight. Independent Canvas buffer envelopes can exceed simultaneously reachable concurrency.']};
}
