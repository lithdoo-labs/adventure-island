/** Run the original admitted ground rules without the game Subsystem or Renderer.
 * This is a deterministic command-line host, not a replacement browser game.
 */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {defineWorldTravel,createWorldTravelHost} from '../../systems/adventure-map/public-host.mjs';
import {buildArrivalMovementState} from '../../systems/adventure-map/portal/logic/portal-arrival.mjs';
import {createMovementStateForMap} from '../../../../src/simulation/movement/movement-step.mjs';
import {createContactRandom} from '../../systems/adventure-map/combat/contact/contact-random.mjs';
import {createAttackRandom} from '../../systems/adventure-map/combat/player/player-attack-random.mjs';
import {prepareContactVisuals} from '../../systems/adventure-map/combat/contact/contact-runtime.mjs';
import {loadSkillPresentationPlan} from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import {buildCanonicalAdventureSkillContent} from '../pwa/read-adventure-skill-content.mjs';
import {assertPublishedPlayerAttackContent} from '../pwa/validate-player-attack-content.mjs';
import {buildCanonicalMobOrdinaryAttackContent} from '../pwa/read-mob-ordinary-attack-content.mjs';
import {buildCanonicalAdventureMapSimulationPlanContent} from '../pwa/read-adventure-map-simulation-plan.mjs';
import {buildCanonicalAdventureFieldPlanContent} from '../pwa/read-adventure-field-plan.mjs';
import {buildCanonicalAdventureAvatarContent} from '../pwa/read-adventure-fsdb.mjs';
import {projectAvatarFromPlan} from '../../../../src/presentation/components/ms-avatar/src/plan-projection.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const mapId=process.argv[2]??'200010000';
const roundtrip=process.argv.includes('--roundtrip');
const portalScenario=process.argv.includes('--portal-scenario');
if(!/^\d{9}$/.test(mapId))throw new TypeError('expected original nine-digit mapId');
if(roundtrip&&mapId!=='200010000')throw new TypeError('roundtrip demonstrates the original 200010000 / 200000000 route');
if(portalScenario&&mapId!=='222000001')throw new TypeError('portal scenario uses the original 222000001 out00 anchor');
const ordinaryContent=await buildCanonicalMobOrdinaryAttackContent();
const {plan:mobPlan}=await buildCanonicalAdventureMapSimulationPlanContent({mapId,formatVersion:4,ordinaryContent});
const {plan}=await buildCanonicalAdventureFieldPlanContent({mapId,mobPlan});
const {entries}=await buildCanonicalAdventureSkillContent({playerAttackFormat:2});
const byKey=new Map(entries.map(entry=>[`${entry.namespace}/${entry.key}`,entry.bytes]));
const content={
  async group(_database,namespace,key){
    const bytes=byKey.get(`${namespace}/${key}`)??await readFile(new URL(`../../content/[FSDB]adventure/[group]${namespace}/${key}.jsonl`,import.meta.url));
    return {rows:bytes.toString('utf8').trim().split(/\r?\n/).map(JSON.parse)};
  },
  async resource(_database,namespace,key){
    const bytes=byKey.get(`${namespace}/${key}`)??await readFile(new URL(`../../content/[FSDB]adventure/[resource]${namespace.replace('resource.','')}/${key}.png`,import.meta.url));
    return {contentVersion:`sha256:${createHash('sha256').update(bytes).digest('hex')}`};
  },
};
const skillPlan=await loadSkillPresentationPlan(content,null,{includeDamageGlyphs:true});
const built=await buildCanonicalAdventureAvatarContent(),avatar=projectAvatarFromPlan(built.plan,{expressionPlans:built.feedbackPlans});
const player=plan.fieldState.player;
const movement=portalScenario?buildArrivalMovementState(plan.portalLogicalIndex.entries.find(p=>p.name==='out00'),
  plan.footholdCollisionPlan,{mapEnvironment:plan.mapEnvironment})
  :createMovementStateForMap({...player,mapEnvironment:plan.mapEnvironment,segments:plan.footholdCollisionPlan.segments});
const contentPlan=assertPublishedPlayerAttackContent(entries,{formatVersion:2}),visuals=prepareContactVisuals(avatar,skillPlan);
const define=fieldPlan=>defineWorldTravel({fieldPlan,contentPlan,skillPlan,avatar,visuals});
const host=createWorldTravelHost({definition:define(plan),initial:{movement,attackRandom:createAttackRandom(7)},
  resultRandom:createContactRandom({id:'contact:result',seed:13}),jitterRandom:createContactRandom({id:'contact:jitter',seed:17}),
  async loadMap({signal,targetMapId}){
    const {plan:mobPlan}=await buildCanonicalAdventureMapSimulationPlanContent({mapId:targetMapId,formatVersion:4,ordinaryContent});
    const {plan:target}=await buildCanonicalAdventureFieldPlanContent({mapId:targetMapId,mobPlan});
    signal.throwIfAborted();return {definition:define(target)};
  },
});
const admission=portalScenario?[]:[['west',host.input({button:'west'})],['east',host.input({button:'east'})]];
const checkpoints=[],transfers=[],digest=createHash('sha256'),resident=host.avatar;
try {
  for(let i=0;i<160;i++){
    const tick=host.prepareTicks(1,{portals:portalScenario,intent:{left:false,right:i>=115,jump:false,up:false,down:false,facing:i>=115?'right':null}});
    tick.commit();
    const state=host.query();digest.update(JSON.stringify(state));
    if(i%20===19)checkpoints.push({tick:i+1,body:state.body.activeBody.kind,action:state.body.activeCast?.body.action??null,
      execution:state.attack.state.cast?.nextNodeIndex??null,eventSequence:state.eventSequence,movement:state.movement});
    if(portalScenario){
      const decision=tick.portalDecision??(i===29?host.input({kind:'portal-up'}):null);
      if(decision&&decision.type!=='none'){
        const candidate=await host.prepareTransfer(decision,{now:(i+1)*20});
        candidate.publish(()=>{});const arrived=host.query();
        if(host.avatar!==resident)throw new Error('Avatar identity changed across transfer');
        transfers.push({tick:i+1,trigger:i===29?'up':'automatic',mapId:arrived.map.id,
          instanceGeneration:arrived.map.instance,cacheResult:candidate.cacheResult});
      }
    }
    if(roundtrip&&(i===29||i===89)){
      const targetMapId=i===29?'200000000':mapId;
      const ticket=await host.prepareTransfer({kind:'linked',targetMapId,travelToken:i+1},{now:(i+1)*20});
      ticket.publish(()=>{});
      const current=host.query();
      if(host.avatar!==resident)throw new Error('Avatar identity changed across transfer');
      transfers.push({tick:i+1,mapId:targetMapId,instanceGeneration:current.map.instance,cacheResult:ticket.cacheResult});
    }
  }
} finally {host.close();}
const output=resolve(root,portalScenario?'.work/lrss-portal-logical/host-portals.json':roundtrip?'.work/lrss-transfer/host-roundtrip.json':'.work/lrss-mainchain/host-run.json');await mkdir(dirname(output),{recursive:true});
const report={mapId,ticks:160,admission,checkpoints,transfers,traceSha256:digest.digest('hex'),
  rules:'Original World Travel ground content, skill admission/timing, movement and combat. No invented HP, damage, spawn or respawn.',
  scope:portalScenario?'Explicit initial placement at the original out00 anchor; original automatic trigger, then Up return. Render-free map inputs; no renderer or wall clock.':roundtrip?'Independent host with explicit original Portal commands and async content preparation. No renderer, wall clock or automatic collision trigger.':'Synchronous independent host. No renderer, wall clock or automatic portal loading.'};
await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({mapId,ticks:160,admission,traceSha256:report.traceSha256,output}));
