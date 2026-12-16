import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Handler} from '../../src/simulation/orchestration/handler.mjs';
import {root,baselineCommit} from '../helpers/baseline-map-runtime.mjs';
const path='projects/world-travel/systems/adventure-map/subsystem.mjs';
const original=execFileSync('git',['show',`${baselineCommit}:${path}`],{cwd:root,encoding:'utf8'});
const current=await readFile(resolve(root,path),'utf8');
const extract=s=>s.slice(s.indexOf('      const applySameMapPortalCommit ='),s.indexOf(s.includes('      const rebindHiddenPortals') ? '      const rebindHiddenPortals' : '      const applyCrossMapPortalCommit ='));
const source=await readFile(resolve(root,'projects/world-travel/systems/adventure-map/portal/logic/portal-execution-writes.mjs'),'utf8');
const moduleCode=source.replace(/^import .*;\r?\n/gm,'').replace('export function','function');
const plain=value=>JSON.parse(JSON.stringify(value));
class PublicationError extends Error {}
function run(reference,{legacy=false,fail}={}){
  const events=[],hit=(name,...args)=>{events.push([name,...plain(args)]);if(name===fail)throw name==='render'?new PublicationError('render'):Error(name);};
  const state={fieldState:{player:{worldX:1,worldY:2}},attackOwner:{id:'source'},eventSequence:0,
    cameraX:'0',cameraY:'0'};
  const ticket={playerEffects:[],state:{id:'incoming'},runtime:{id:'private'},attack:{feedback:{id:'feedback'}},ordinary:{id:'ordinary'}};
  const contact={context:{sceneEpoch:1},attack:{id:'next'},eventSequence:4,
    prepareTransition:input=>{hit('prepare',input);return ticket;},
    publishTransition(value,publish){hit('publish',value);publish();hit('source-install');}};
  const handler=new Handler({avatarId:'portal-probe'});let movement={worldX:1,worldY:2,velocityX:0,velocityY:0};
  const lrss={combat:legacy?null:contact,maps:{active:{runtime:{id:'source-map'}}},
    withAvatarWrites:(providers,work)=>handler.withAvatarWrites(providers,work),
    get movement(){return movement;},set movement(value){hit('movement',value);movement=value;}};
  const deps={sound:undefined,sceneRoots:(tree,binding)=>[{tree,binding}],transition:{data:null},lrss,contactRuntime:contact,nextCombatContext:c=>({...c,contextRevision:1}),sceneGate:{binding:{epoch:1}},portalIndex:{mapId:'source'},
    cancelPlayerAttackRuntime:(owner,options)=>{hit('cancel',owner,options);return {feedback:{id:'cancelled'},ticket:{runtime:{id:'cancel-draft'},
      assertCurrent(){hit('assert-cancel');},commit(){hit('install-cancel');}}};},
    stagePresentation(field,incoming,camera,feedback,runtime,ordinary,options){hit('stage',field,incoming,camera,feedback,runtime,ordinary??null,options??null);
      return {root:{id:'render'},commit(){hit('stage-install');}};},
    applyCrossMapPortalRenderReplace:(...args)=>hit('render',...args),PortalRenderPublicationError:PublicationError,
    domain:{replace:tree=>hit('render',tree)},wrapSceneWithViewportFrame:(tree,binding)=>({tree,binding}),
    ordinaryProjection:{clear:()=>hit('clear-ordinary')},automaticPortalGate:{arrive:(...args)=>hit('arrive',...args)},decimalAttr:String};
  deps.portalExecutionWrites=runInNewContext(moduleCode+'\nportalExecutionWrites',deps);
  for(const key of Object.keys(state))Object.defineProperty(deps,key,{get:()=>state[key],set:value=>{hit('set:'+key,value);state[key]=value;},enumerable:true});
  const apply=runInNewContext(extract(reference?original:current)+'\napplySameMapPortalCommit',deps);
  let error;
  try{apply({fieldState:{player:{worldX:20,worldY:30}},movementState:{worldX:20,worldY:30,velocityX:0,velocityY:0},camera:{cameraX:2,cameraY:3}});}catch(e){error={name:e.name,message:e.message};}
  handler.close();return plain({events,state,movement,error});
}
test('pinned same-map cancellation preserves formal/legacy publication and installation failure order',async()=>{
  const rows=[];
  for(const legacy of [false,true])for(const fail of [undefined,'prepare','stage','publish','render','source-install','set:attackOwner','movement','arrive',...(legacy?['cancel','assert-cancel','install-cancel']:['clear-ordinary'])]){
    const options={legacy,fail},expected=run(true,options),actual=run(false,options);
    assert.deepEqual(actual,expected,JSON.stringify(options));
    rows.push({legacy,fail:fail??null,traceSha256:createHash('sha256').update(JSON.stringify(actual)).digest('hex'),events:actual.events});
  }
  const out=resolve(root,'.work/lrss-execution');await mkdir(out,{recursive:true});
  await writeFile(resolve(out,'portal-cancellation-comparison.json'),JSON.stringify({status:'passed',baselineCommit,rows,
    scope:'Verbatim pinned and current same-map host code, actual product cancellation command adapter, controlled product/publication ports; compares partial effects and errors, not gameplay.'},null,2)+'\n');
});
