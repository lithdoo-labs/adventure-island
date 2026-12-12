/** World Travel combat adoption. Source definitions and product placement remain separate. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {invariant,freeze} from '../../../../src/contracts.mjs';
const game=fileURLToPath(new URL('../../',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
const stamp=value=>'sha256:'+hash(JSON.stringify(value));

export async function prepareCombatContent(base){
  const directory=join(game,'content/lrss-combat'),bytes=await readFile(join(directory,'source.json'));
  invariant(hash(bytes)===(await readFile(join(directory,'source.sha256'),'utf8')).trim(),'Combat source digest mismatch');
  const source=JSON.parse(bytes),runtime=structuredClone(base),resources=[],mobs={},visuals={};
  runtime.profileId='lrss-combat-v1';runtime.mobSkills={};
  runtime.combatPolicy={reactionMs:240,protectionMs:1000,knockbackX:150,knockbackY:-180};
  for(const r of source.resources){
    const data=await readFile(join(directory,r.path));
    invariant(hash(data)===r.sha256&&data.readUInt32BE(16)===r.width&&data.readUInt32BE(20)===r.height,'Combat image mismatch');
    resources.push({resource:{namespace:'resource.MobSkill',key:r.key,contentVersion:'sha256:'+r.sha256},bytes:data});
  }
  for(const [id,entry] of Object.entries(source.templates)){
    const rows=await readFile(join(game,`content/[FSDB]adventure/[group]mob.ActionFrame/mob.${id}.jsonl`));
    invariant(hash(rows.toString('utf8').replaceAll('\r\n','\n'))===entry.sourceRowsSha256,'Combat body source changed');
    const b=entry.binding,key=`${b.skillId}/${b.level}`,definition=source.definitions[key];
    invariant(b.probabilityPercent===definition.raw.prop&&b.durationMs===definition.raw.time*1000,'Control adoption/source drift');
    const actions={};
    for(const [name,frames] of Object.entries(entry.actions)){
      actions[name]={loop:name==='stand',frames:frames.map(f=>({durationMs:f.properties.delay??null,hurtbox:f.properties.lt&&f.properties.rb?[...f.properties.lt,...f.properties.rb]:null}))};
      for(const frame of frames){
        const data=await readFile(join(game,'content/[FSDB]adventure/[resource]Mob',frame.resource+'.png'));
        invariant(hash(data)===entry.bodyImages[frame.resource],'Combat body image changed');
        resources.push({resource:{namespace:'resource.Mob',key:frame.resource,contentVersion:'sha256:'+hash(data)},bytes:data});
      }
    }
    const rects=actions.stand.frames.map(f=>f.hurtbox),width=Math.max(...rects.flatMap(r=>[Math.abs(r[0]),Math.abs(r[2])]));
    runtime.mobSkills[key]={id:key,family:b.family,durationMs:b.durationMs,probabilityPercent:b.probabilityPercent};
    const template={id,movementKind:'stationary',actions,movementBox:[-width,Math.min(...rects.map(r=>r[1])),width,0],ordinary:null,
      contact:true,aggroLeaseMs:60000,disengageDistance:600,
      skills:[{skillId:key,sourceIndex:b.sourceIndex,action:b.action,range:[...b.geometry.lt,...b.geometry.rb],sourceFacing:'left',
        releaseMs:b.releaseAgeMs,bodyMs:b.bodyExitAgeMs,cooldownMs:b.cooldownMs,recoveryMs:1000}]};
    template.compatibilityStamp=stamp(template);runtime.mobs[id]=template;mobs[id]={selectedActions:entry.actions,attackVisualFrames:[]};
    visuals[key]=definition.canvases.map(c=>({resource:'resource.MobSkill/mobSkill/'+key+'/'+c.sourcePath.split('/level/')[1].split('/').slice(1).join('/'),
      properties:c.properties,width:c.width,height:c.height,path:c.sourcePath.includes('/affected/')?'affected':'effect'}));
  }
  runtime.mobs['2230108'].contact=true;
  // Authored encounters on verified source support, not native village spawns.
  const map=runtime.maps['222000000'];
  for(const [id,x,footholdId] of [['3000001',405,316],['3000002',765,320]]){
    const segment=map.footholds.find(s=>s.id===footholdId);
    invariant(segment&&segment.y1===333&&segment.y2===333,'Encounter support changed');
    map.slots.push({slotId:'world-travel:'+id,templateId:id,order:map.slots.length,spawnAnchor:{x,y:333,facing:'left'},
      spatialAnchor:{footholdId,layer:segment.layer,platform:segment.platform}});
  }
  for(const map of Object.values(runtime.maps))map.compatibilityStamp=stamp({previous:map.compatibilityStamp,slots:map.slots,mobs:runtime.mobs,mobSkills:runtime.mobSkills,combatPolicy:runtime.combatPolicy});
  return {runtime:freeze(runtime),resources,mobs,visuals,sourceSha256:hash(bytes)};
}
