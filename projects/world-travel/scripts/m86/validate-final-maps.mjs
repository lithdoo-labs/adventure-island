import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {decode,fieldNs,mapNs,sha} from './cost-candidate.mjs';
import {prepareSkillField,prepareSkillMap,loadSkillPlayer} from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import {createMapSession,MAP_SESSION_DEFAULT_CONFIG} from '../../systems/adventure-map/map/map-session.mjs';
import {applySceneEpochToRenderRoot} from '../../systems/adventure-map/presentation/field/portal-scene-epoch.mjs';

const dir=process.argv[2];
const bytes=await readFile(join(dir,'staging/installation-bundle.json'));
const {installation}=JSON.parse(await readFile(join(dir,'M8.6-DR07-FINAL.json')));
assert.equal(sha(bytes),installation.sha256);
const pkg=JSON.parse(bytes), index=new Map(pkg.content.map(e=>[e.namespace+'/'+e.key,e]));
const content={record:async(_,ns,key)=>({value:decode(index.get(ns+'/'+key))})};
const fields=[];
for(const entry of pkg.content.filter(e=>e.namespace===fieldNs)){
  const f=await prepareSkillField(decode(entry),content);
  assert.deepEqual(f.mobPlan,decode(index.get(mapNs+'/map.'+f.mapId)));
  const player=await loadSkillPlayer(content,undefined,f.mobPlan);assert.equal(player.formatVersion,3);
  await assert.rejects(prepareSkillMap({...f.mobPlan,placements:[...f.mobPlan.placements,null]}),/differs/);
  fields.push(f);
}
assert.equal(new Set(fields.map(f=>f.mapId)).size,122);
const rows=[];
for(const [i,field] of fields.entries()){
  const session=createMapSession(MAP_SESSION_DEFAULT_CONFIG);
  async function enter(f,time){
    const epoch=session.nextEpoch(),seed=await session.prepareSkillSeed(f.mobPlan);
    const staged=session.prepare(f,applySceneEpochToRenderRoot(f.root,epoch),f.fieldState.player,epoch,time,
      session.active?.runtime,{playerId:'player:adventure',playerSessionToken:'final-map-audit',sceneEpoch:epoch,contextRevision:0},seed);
    session.publish(staged,root=>assert.equal(root.data.mapId,f.mapId));
    return staged.cacheResult;
  }
  await enter(field,0);session.tick();
  await enter(fields[(i+1)%fields.length],20);
  assert.equal(await enter(field,40),'restored');
  session.close(60);rows.push(field.mapId);
}
const report={sha256:installation.sha256,maps:rows.sort(),entered:rows.length,ticked:rows.length,restored:rows.length,tamperedRejected:rows.length};
await writeFile(join(dir,'final-maps.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,maps:undefined}));
