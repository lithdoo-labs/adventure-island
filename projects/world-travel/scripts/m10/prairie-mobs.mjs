import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {skillFrames,verifyRegionArtifacts} from './skill-frames.mjs';
import {readReviewedBaseline} from '../test-hub/reviewed-baseline.mjs';
import {compileRegion} from '../m9/derive-western-mobs.mjs';
import batches from './maps.json' with {type:'json'};

const prairieIds = batches[2];

export async function prairieMobs(gameRoot,fields) {
  const read = path => readFile(join(gameRoot,'content/[FSDB]adventure',path));
  const data = JSON.parse(await readFile(join(gameRoot,'prairie.json')));
  assert.deepEqual(data.summon, {0:4230116,interval:30,hp:75,limit:3,summonEffect:6});
  async function makeBinding(rows) {
    const body = await skillFrames(read,rows.filter(f=>f.action==='skill1'),'Mob','Mob.wz/4240000.img/skill1/',150,6);
    const birth = await skillFrames(read,data.birth,'MobSkill','Effect.wz/Summon.img/6/',100,8);
    return {skillId:200,level:27,family:'summon',sourceIndex:0,action:'skill1',releaseAgeMs:20,
      bodyExitAgeMs:900,bodyDurationMs:900,cooldownMs:data.summon.interval*1000,
      sourceFields:data.summon,probabilityPercent:100,
      clips:{body:{sourceFacing:'left',playback:{mode:'once'},durationMs:900,frames:body},
        externalSummon:{playback:{mode:'once'},frames:birth}}};
  }
  const region = await compileRegion(gameRoot,fields,prairieIds,
    {placements:464,templates:11,dependencies:3},data,{'4240000':makeBinding});
  return {...region, reactors:data.reactors};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const base = await readReviewedBaseline();
  const fields = base.content
    .filter((e) => e.namespace === 'struct.AdventureFieldPlan')
    .map((e) => JSON.parse(Buffer.from(e.body, 'base64')));
  const { maps, catalog } = await prairieMobs(resolve(process.argv[2]), fields);
  await verifyRegionArtifacts('prairie', maps, catalog, process.argv.includes('--write'));
}
