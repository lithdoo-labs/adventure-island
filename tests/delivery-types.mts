// Consumer resolves the package export, rather than bypassing it with a source path.
import {defineMap,defineAction,defineBody,defineMobTemplate,Population,PlayerSkillRegistry,MobSkillRegistry,createHost,businessResult} from 'lrss-msc';
import {Handler,TickDriver,MapLifecycle,createHost as createSimulationHost} from 'lrss-msc/simulation';
const action=defineAction({version:1,id:'stand',revision:'one',playback:'loop',frames:[{durationMs:20}]});
const body=defineBody({version:1,id:'body',revision:'one',actions:[action.id]});
const template=defineMobTemplate({version:1,id:'mob',revision:'one',body:body.id,skills:[]});
const map=defineMap({version:1,id:'map',revision:'one',slots:[{id:'slot',template:template.id,placement:{x:0,y:0}}]});
new Population(map,'instance').prepareSpawn('slot',()=>({})).commit();
new PlayerSkillRegistry({capabilities:['attack']}).register({version:1,id:'strike',revision:'one',action:action.id,nodes:[{atMs:20,operation:'attack'}],requires:['attack']});
new MobSkillRegistry({capabilities:['control']}).register({version:1,id:'control',revision:'one',family:'control',events:[{atMs:20,operation:'apply'}],requires:['control']});
const host=createHost({definition:map,adapter:{version:1,create:()=>({query:()=>({}),close:()=>{}})}});
host.query();host.close();businessResult({status:'noop'});
const trustedHandler = new Handler({avatarId:'type-check'});
void TickDriver; void MapLifecycle; void createSimulationHost; trustedHandler.close();
// @ts-expect-error unsupported contract version
defineMap({version:2,id:'map',revision:'one',slots:[]});
// @ts-expect-error misspelled result state
businessResult({status:'success'});
