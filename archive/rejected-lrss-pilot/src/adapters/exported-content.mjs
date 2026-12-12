// Node-only build/package adapter. The runtime below has no filesystem or game imports.
import {readFile,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {freeze,invariant} from '../contracts.mjs';
import {finiteRopeSegment} from '../movement/rope-collision-plan.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const stamp=value=>'sha256:'+hash(value);

async function verifiedSlice(directory) {
  const root=await realpath(directory), manifest=JSON.parse(await readFile(resolve(root,'manifest.json'),'utf8'));
  const files=new Map();
  for(const item of manifest.files){
    invariant(!files.has(item.path),'Duplicate manifest path');
    const path=await realpath(resolve(root,item.path)),inside=relative(root,path);
    invariant(inside&&!inside.startsWith('..')&&!isAbsolute(inside),'Manifest path escapes package');
    const bytes=await readFile(path);
    invariant(bytes.length===item.bytes&&hash(bytes)===item.sha256,'Package digest mismatch: '+item.path);
    files.set(item.path,bytes);
  }
  const identities=new Set();
  for(const resource of manifest.resources){
    const identity=resource.namespace+'/'+resource.key;
    invariant(!identities.has(identity),'Duplicate resource identity');identities.add(identity);
    const path=resource.path??`resources/${resource.namespace.slice('resource.'.length)}/${resource.key}.png`;
    const bytes=files.get(path);
    invariant(bytes&&resource.contentVersion==='sha256:'+hash(bytes),'Resource version mismatch: '+identity);
    invariant(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      &&bytes.readUInt32BE(16)===resource.width&&bytes.readUInt32BE(20)===resource.height,'Resource PNG metadata mismatch');
  }
  return {manifest,json(path){invariant(files.has(path),'Unlisted definition: '+path);return JSON.parse(files.get(path));}};
}

const action=(rows,loop)=>({loop,frames:rows.map(row=>({durationMs:row.properties.delay??null,
  hurtbox:row.properties.lt&&row.properties.rb?[...row.properties.lt,...row.properties.rb]:null,
  geometryStatus:row.bodyRectStatus??'source',sourceFrame:row.frame}))});

export async function loadGroundContent(directory) {
  const [maps,morph,player]=await Promise.all(['map','morph','player'].map(name=>verifiedSlice(resolve(directory,name))));
  const adoption=player.json('adoption.json');
  const appearance=player.json('avatar-appearance.json').plan;
  const ordinaryActions={};
  for(const [logical,name] of Object.entries(adoption.avatar.actions))ordinaryActions[logical]={loop:appearance.actions[name].loop,
    frames:appearance.actions[name].frames.map(frame=>({durationMs:frame.delay??null,
      hurtbox:logical==='prone'?adoption.avatar.prone:adoption.avatar.standing,geometryStatus:'product-adoption'}))};
  const morphInput=morph.json('body.candidate.json');
  const bodies={
    'avatar:default':{id:'avatar:default',actions:ordinaryActions,movementBox:adoption.avatar.standing,
      resourceStamp:stamp(player.manifest.resources),geometryBasis:adoption.avatar.geometryBasis},
    'morph:1001':{id:'morph:1001',actions:Object.fromEntries(Object.entries(morphInput.actions).map(([key,a])=>[key,action(a.frames.map(f=>f.source),a.playback==='loop')])),
      resourceStamp:stamp(morph.manifest.resources),geometryBasis:'Source main rectangles; movement box uses standing horizontal/top envelope and feet baseline.'}
  };
  const morphRects=bodies['morph:1001'].actions.stand.frames.map(f=>f.hurtbox);
  const morphWidth=Math.max(...morphRects.flatMap(r=>[Math.abs(r[0]),Math.abs(r[2])]));
  bodies['morph:1001'].movementBox=[-morphWidth,Math.min(...morphRects.map(r=>r[1])),morphWidth,0];
  const mobInput=maps.json('definitions/mob/mob-template.2230108.candidate.json');
  const mobActions=Object.fromEntries(Object.entries(mobInput.selectedActions).map(([key,rows])=>[key,action(rows,key==='stand')]));
  const rects=mobActions.stand.frames.map(f=>f.hurtbox),attack=mobInput.ordinaryAttacks[0].properties;
  const mobWidth=Math.max(...rects.flatMap(r=>[Math.abs(r[0]),Math.abs(r[2])]));
  const mob={id:'2230108',movementKind:'stationary',actions:mobActions,
    movementBox:[-mobWidth,Math.min(...rects.map(r=>r[1])),mobWidth,0],
    ordinary:{action:'attack1',nodeMs:attack.attackAfter,range:[...attack.range.lt,...attack.range.rb],
      sourceFacing:'left',recoveryMs:1000,aggroLeaseMs:12000,disengageDistance:600,firstAttack:false}};
  mob.compatibilityStamp=stamp(mob);
  const fixture=maps.json('definitions/fixtures/map.222000000.mob-slots.json');
  const spatial=maps.json('definitions/spatial/spatial-definitions.candidate.json');
  const ropes=maps.json('definitions/spatial/rope-definitions.json');
  const definitions={};
  for(const id of ['222000000','222000001']) {
    const source=maps.json(`definitions/maps/map.${id}.json`);
    const definition={id,environment:source.metadata.environment,footholds:spatial.maps[id].footholds.map(({footholdId,...s})=>({...s,id:footholdId})),
      ropes:ropes.maps[id].segments.map(finiteRopeSegment),
      entries:source.entryPoints,portals:source.portals,
      slots:id===fixture.mapId?fixture.slots.map((s,index)=>({...s,order:index,templateId:fixture.spawnRules.find(r=>r.slotId===s.slotId).defaultTemplateId})):[]};
    definition.compatibilityStamp=stamp({version:'ground-rope-experimental-v1',...definition,mobStamp:definition.slots.length?mob.compatibilityStamp:null});
    definitions[id]=definition;
  }
  return freeze({formatVersion:1,profileId:'lrss-ground-rope-experimental-v1',maps:definitions,bodies,mobs:{[mob.id]:mob},
    playerSkills:player.json('player-skills.json'),adoptions:{movement:'Adventure ground 20ms profile; host supplies final coefficients.',
      arrival:'Exact source entry coordinates; retain facing, clear velocity/history; grounded only on exact support.',
      spawn:'Symmetric standing horizontal/top envelope with feet baseline; exact full-width support and vertical-wall clearance. Other Footholds are one-way surfaces, not ceilings. Source hurtbox bottom remains unchanged.',
      ordinary:'Positive committed player hit acquires target; firstAttack disabled; 1000ms recovery and 12000ms aggro lease are product adoptions.',
      traversal:'Ground Rope/Ladder capture, hold, 3px/20ms travel, source uf ends and directional jump-off; only bodies with the matching rope/ladder action may attach. No Water.'}});
}

/** Headless preparation: loadGroundContent has verified the complete exported bytes.
 * A renderer must provide its own lease adapter for decoded-image ownership.
 */
export function createHeadlessResources(content){
  const prepare=(collection,definition,stampKey)=>{
    invariant(collection[definition.id]&&typeof definition[stampKey]==='string'&&collection[definition.id][stampKey]===definition[stampKey],'Unprepared content identity');
    return {release(){}};
  };
  return {prepareBody:async definition=>prepare(content.bodies,definition,'resourceStamp'),
    prepareMap:async definition=>prepare(content.maps,definition,'compatibilityStamp')};
}
