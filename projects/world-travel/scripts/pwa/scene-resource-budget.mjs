/** Final-byte image closure and shared-client budget checks. No WZ reads or renderer. */
import {createHash} from 'node:crypto';
import {collectRenderResources} from '../../../../src/presentation/rendering/render-preparation.mjs';
import {RENDER_RESOURCE_DEFAULTS} from '../../../../src/presentation/resources/render-resource-service.mjs';
import {loadSkillPresentationPlan,skillResourcesRenderNode} from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import {validateSkillResources,SKILL_PRELOAD_LIMITS} from '../../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs';
import {assertPublishedPlayerAttackContent} from './validate-player-attack-content.mjs';
import {withAttackResources} from '../../systems/adventure-map/presentation/combat/attack-feedback-projection.mjs';
import {validateMobData,collectMobRenderResources} from '../../../../src/presentation/components/ms-mob/src/validate.mjs';
import {MOB_RENDER_LIMITS} from '../../../../src/presentation/components/ms-mob/src/limits.mjs';
import {auditM85RenderBudgets} from './mob-ordinary-publication-budget.mjs';

const identity=r=>`${r.namespace}\0${r.key}\0${r.contentVersion}`;
const contentKey=(ns,key)=>`${ns}\0${key}`;
const sha=bytes=>`sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const signature=Buffer.from([137,80,78,71,13,10,26,10]);

export function assertDecodedBudget(bytes,limit=RENDER_RESOURCE_DEFAULTS.maxDecodedBytes,label='scene') {
  if(!Number.isSafeInteger(limit)||limit<0)throw new TypeError('invalid decoded budget');
  if(!Number.isSafeInteger(bytes)||bytes<0||bytes>limit)throw new RangeError(`RESOURCE_LIMIT ${label}: ${bytes} decoded bytes exceeds ${limit}`);
}

export async function auditPublishedSceneResources(content,{plans,decodedLimit=RENDER_RESOURCE_DEFAULTS.maxDecodedBytes}={}) {
  const entries=new Map(content.map(e=>[contentKey(e.namespace,e.key),e]));
  if(entries.size!==content.length)throw new TypeError('duplicate published Content identity');
  const read=e=>{if(!e)throw new TypeError('missing published Content');const bytes=e.bytes ?? Buffer.from(e.body,'base64');
    if(e.contentVersion!==undefined&&sha(bytes)!==e.contentVersion)throw new TypeError('published Content version mismatch');return bytes;};
  const fieldRecords=content.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>JSON.parse(read(e)));
  const v4=fieldRecords.some(p=>p.mobPlan?.formatVersion===4);
  if(v4&&fieldRecords.some(p=>p.mobPlan?.formatVersion!==4))throw new TypeError('mixed published combat versions');
  const attackPlan=assertPublishedPlayerAttackContent(content,{formatVersion:v4?2:1});
  const images=new Map();
  const imageFor=r=>{
    const key=identity(r);if(images.has(key))return images.get(key);
    const entry=entries.get(contentKey(r.namespace,r.key)),bytes=read(entry);
    if(entry.mime!=='image/png'||bytes.length<24||!bytes.subarray(0,8).equals(signature)
      ||bytes.toString('ascii',12,16)!=='IHDR'||sha(bytes)!==r.contentVersion)throw new TypeError(`invalid published image ${r.namespace}/${r.key}`);
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),decodedBytes=width*height*4;
    if(!width||!height||!Number.isSafeInteger(decodedBytes))throw new TypeError('invalid PNG dimensions');
    const image={identity:key,namespace:r.namespace,key:r.key,contentVersion:r.contentVersion,width,height,decodedBytes,rawBytes:bytes.length};
    images.set(key,image);return image;
  };
  const skillPlan=await loadSkillPresentationPlan({
    async group(_db,ns,key){return {rows:read(entries.get(contentKey(ns,key))).toString('utf8').trim().split(/\r?\n/).map(JSON.parse)};},
    async resource(_db,ns,key){return {contentVersion:sha(read(entries.get(contentKey(ns,key))))};},
  },null,{includeDamageGlyphs:true});
  const manifest=withAttackResources(skillResourcesRenderNode(skillPlan),attackPlan).data;
  const shared=validateSkillResources(manifest);
  for(const frame of shared.values()) {
    const image=imageFor(frame.resource);
    if(image.width!==frame.width||image.height!==frame.height)throw new TypeError('published skill image dimensions mismatch');
  }
  plans ??= fieldRecords;
  const avatarDeclarations=content.filter(e=>e.namespace==='struct.AdventureAvatarPlan')
    .flatMap(e=>collectRenderResources(JSON.parse(read(e))));
  const avatarKeys=new Set(avatarDeclarations.map(d=>imageFor(d.resource).identity));
  const sets=[],maps=[],mobTemplates=new Map(),templateKeys=new Map();
  const summarize=keys=>{
    const byNamespace={};let decodedBytes=0,rawBytes=0;
    for(const key of keys){const image=images.get(key);decodedBytes+=image.decodedBytes;rawBytes+=image.rawBytes;
      const row=byNamespace[image.namespace]??={images:0,decodedBytes:0,rawBytes:0};row.images++;row.decodedBytes+=image.decodedBytes;row.rawBytes+=image.rawBytes;}
    return {images:keys.size,decodedBytes,rawBytes,byNamespace};
  };
  for(const plan of plans) {
    for(const template of plan.mobPlan?.templates ?? []) {
      // Bound the serialized Render ABI at the largest legal visual identity, not only epoch zero.
      const presentation={sceneEpoch:Number.MAX_SAFE_INTEGER,bodyKey:`mob:e${Number.MAX_SAFE_INTEGER}:v${Number.MAX_SAFE_INTEGER}:body`};
      const data={presentation,mirroring:template.mirroring,actions:template.actions,
        ...(plan.mobPlan.formatVersion===4?{auxiliaryResources:template.auxiliaryResources}:{})};validateMobData(data);
      const refs=collectMobRenderResources(data),keys=templateKeys.get(template.templateId)??new Set();
      for(const ref of refs) {
        const image=imageFor(ref.resource);
        if(image.width!==ref.width||image.height!==ref.height)throw new TypeError('published Mob image dimensions mismatch');
        keys.add(image.identity);
      }
      templateKeys.set(template.templateId,keys);
      const dataBytes=Math.max(mobTemplates.get(template.templateId)?.dataBytes??0,Buffer.byteLength(JSON.stringify(data)));
      mobTemplates.set(template.templateId,{templateId:template.templateId,dataBytes,...summarize(keys)});
    }
    const declarations=collectRenderResources(plan),keys=new Set([...shared.keys(),...avatarKeys]);
    for(const d of declarations){const image=imageFor(d.resource);keys.add(image.identity);
      // Atlas extents may be smaller than the physical PNG; never underestimate bytes from a crop.
      if(Number.isFinite(d.width)&&d.width>image.width||Number.isFinite(d.height)&&d.height>image.height)throw new TypeError('published image smaller than declared extent');}
    const summary=summarize(keys);assertDecodedBudget(summary.decodedBytes,decodedLimit,`map ${plan.mapId}`);
    maps.push({mapId:plan.mapId,...summary,mapDeclarations:declarations.length,sharedPreload:shared.size});sets.push(keys);
  }
  let maximumPair={decodedBytes:0},maximumRawPair={rawBytes:0};let pairs=0;
  // Any two scenes, including two owners of the same map. More conservative than Portal adjacency.
  for(let i=0;i<sets.length;i++)for(let j=i;j<sets.length;j++){
    const union=new Set([...sets[i],...sets[j]]);let decodedBytes=0,rawBytes=0;
    for(const key of union){const image=images.get(key);decodedBytes+=image.decodedBytes;rawBytes+=image.rawBytes;}
    const pair={maps:[maps[i].mapId,maps[j].mapId],images:union.size,decodedBytes,rawBytes};pairs++;
    assertDecodedBudget(decodedBytes,decodedLimit,`scene pair ${pair.maps.join('/')}`);
    if(decodedBytes>maximumPair.decodedBytes)maximumPair=pair;
    if(rawBytes>maximumRawPair.rawBytes)maximumRawPair=pair;
  }
  const union=summarize(new Set(images.keys()));
  const renderBudgets=v4?auditM85RenderBudgets(plans,skillPlan,attackPlan,[...shared.values()]):null;
  return {limits:{decodedBytes:decodedLimit,rawCacheRetentionBytes:RENDER_RESOURCE_DEFAULTS.maxRawBytes,skill:SKILL_PRELOAD_LIMITS,mob:MOB_RENDER_LIMITS},
    preload:summarize(new Set(shared.keys())),maps,pairCount:pairs,maximumPair,maximumRawPair,publishedImageUnion:union,
    maximumMap:maps.reduce((a,b)=>a.decodedBytes>b.decodedBytes?a:b),
    mobTemplates:[...mobTemplates.values()],renderBudgets,
    identities:[...images.values()].sort((a,b)=>a.identity.localeCompare(b.identity)),
    notes:['Identity is namespace/key/contentVersion; shared manifests, scene barriers and component leases do not multiply decoded bytes.',
      'Two-scene unions are conservative coexistence scenarios, not a claim that inactive map snapshots retain images.',
      'Decoded reservations and idle images share the runtime 256 MiB ceiling; idle entries can be evicted and excess active requests fail.',
      '64 MiB bounds raw-cache retention only, not in-flight buffers, transport, JS heap, Canvas or GPU memory.'],
    // Non-serialized inputs are useful to the separate Canvas accounting pass.
    skillPlan,attackPlan,plans};
}
