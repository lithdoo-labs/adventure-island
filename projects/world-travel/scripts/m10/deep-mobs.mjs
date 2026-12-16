/** Compile the complete fourth batch from the same reviewed manifest as the travel graph. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import batches from './maps.json' with {type:'json'};
import { skillFrames, verifyRegionArtifacts } from './skill-frames.mjs';
import { readReviewedBaseline } from '../test-hub/reviewed-baseline.mjs';
import { compileRegion } from '../m9/derive-western-mobs.mjs';

const specs = {
  123: ['stun', 5, 3, 100],
  125: ['poison', 60, 5, 70],
  124: ['curse', 60, 7, 100],
  120: ['seal', 30, 10, 100, 8, 100],
  121: ['darkness', 30, 7, 100, 10, 80],
};

export async function deepMobs(root, fields) {
  const data = JSON.parse(await readFile(join(root,'deep.json')));
  assert.deepEqual(Object.values(data.gateProperties).map(p=>[p.z,p.a0??255,p.a1??255]),
    [[-2,255,255],[-1,255,255],[0,255,255]]);
  const read = path => readFile(join(root,'content/[FSDB]adventure',path));
  const bindings = ids => rows => Promise.all(ids.map(async (skillId,sourceIndex) => {
    const {props,clips} = data.skills[skillId];
    const [family,time,count,delay,effectCount,effectDelay] = specs[skillId];
    const range = skillId === 125 ? {lt:[-150,-90],rb:[0,0],x:15} : {lt:[-300,-120],rb:[300,120]};
    assert.deepEqual(props,{mpCon:5,interval:10,time,prop:50,...range});
    const action = 'skill'+(sourceIndex+1);
    const tid = skillId === 123 ? '8160000' : '8170000';
    const delays = skillId === 123 ? [100,...Array(10).fill(70),100] : Array(6).fill(150);
    const body = await skillFrames(read,rows.filter(f=>f.action===action),'Mob',
      'Mob.wz/'+tid+'.img/'+action+'/',delays,delays.length);
    const clip = async (kind,n,ms) => ({...clips[kind],frames:await skillFrames(read,clips[kind].frames,
      'MobSkill','Skill.wz/MobSkill.img/'+skillId+'/level/1/'+kind+'/',ms,n)});
    const duration = delays.reduce((a,b)=>a+b,0);
    return {skillId,level:1,family,sourceIndex,action,releaseAgeMs:20,bodyExitAgeMs:duration,
      bodyDurationMs:duration,cooldownMs:props.interval*1000,durationMs:time*1000,sourceFields:props,
      probabilityPercent:props.prop,clips:{
        body:{sourceFacing:'left',playback:{mode:'once'},durationMs:duration,frames:body},
        affected:await clip('affected',count,delay),
        ...(effectCount && {effect:await clip('effect',effectCount,effectDelay)}),
      }};
  }));
  const result = await compileRegion(root,fields,batches[4],
    {placements:619,templates:23,dependencies:0},{...data,shareBodies:true},
    {8160000:bindings([123]),8170000:bindings([125,124,120,121])});
  const attacks = result.catalog.templates.flatMap(t => t.ordinaryAttacks);
  assert.deepEqual([0,1,2,3].map(type=>attacks.filter(a=>a.sourceType===type).length),[4,10,5,2]);
  return {...result,reactors:data.reactors};
}

export async function deepFixture(root,write=false) {
  const base = await readReviewedBaseline();
  const fields = base.content.filter(e=>e.namespace==='struct.AdventureFieldPlan')
    .map(e=>JSON.parse(Buffer.from(e.body,'base64')));
  const result = await deepMobs(root,fields);
  await verifyRegionArtifacts('deep',result.maps,result.catalog,write);
  return result;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  await deepFixture(resolve(process.argv[2]),process.argv.includes('--write'));
}
