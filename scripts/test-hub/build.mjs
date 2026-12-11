/** Current playable PWA: accepted M87 content plus the source-backed Free Market test hub. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {projectionHash} from '../../components/ms-map-adapter/src/hash.mjs';
import {validateFieldPlan} from '../../systems/adventure-map/field-plan-model.mjs';
import {prepareAdventureField} from '../../systems/adventure-map/prepare-field-content.mjs';
import {collectRenderResources} from '../../components/ms-field/src/render-preparation.mjs';
import {CONTENT_SCRIPT_SOURCE_BINDINGS,bundleExecutableSource,assertExecutableGraph} from '../pwa/build-installation-bundle.mjs';
import {buildAdventureIslandPwaStaging,assertPublishableBundleContent} from '../pwa/build-staging.mjs';
import {assertInstallationBudget} from '../pwa/assert-installation-budget.mjs';
import {refreshFlowField} from './refresh-flow-fields.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),decode=e=>JSON.parse(Buffer.from(e.body,'base64'));
export const BASELINE_SHA='0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3';
const basePath='.work/m87-dr07/final-v2/staging/installation-bundle.json';
const record=(namespace,key,value)=>({databasePath:'adventure',kind:'record',namespace,key,mime:'application/json; charset=utf-8',encoding:'base64',body:Buffer.from(JSON.stringify(value)).toString('base64')});
export function connectHubField(field,route,publishedMapIds){
 const entries=field.portalLogicalIndex.entries.map(p=>{
  const link=route.links.find(l=>field.mapId===route.initialMapId?l.hubPortal===p.name:l.mapId===field.mapId&&l.portal===p.name);
  const next=link?{...p,targetMap:Number(field.mapId===route.initialMapId?link.mapId:route.initialMapId),targetName:field.mapId===route.initialMapId?link.portal:link.hubPortal}:p;
  return field.mapId===route.initialMapId?{...next,enabled:next.type!==0&&next.targetName!==''&&publishedMapIds.has(String(next.targetMap))}:link?{...next,enabled:true}:next;
 });
 if(JSON.stringify(entries)===JSON.stringify(field.portalLogicalIndex.entries))return field;
 return {...field,portalLogicalIndex:{...field.portalLogicalIndex,entries},hash:projectionHash({sourceFieldHash:field.hash,route,entries})};
}
export async function buildTestHubPayload({outputFile='dist/adventure-island-installation-bundle.json'}={}){
 const bytes=await readFile(basePath);assert.equal(sha(bytes),BASELINE_SHA,'accepted M87 package changed');const base=JSON.parse(bytes);
 const admission=JSON.parse(await readFile('content/test-hub/admission.json'));
 for(const [path,key] of [['free-market-source.json','sourceSha256'],['free-market-plan.json','npcPlanSha256'],['free-market-mob-plan.json','mobPlanSha256'],
  ['free-market-field.json','fieldSha256'],['back-layout.json','backLayoutSha256'],['routes.json','routesSha256']])
  assert.equal(sha(await readFile('content/test-hub/'+path)),admission[key],path);
 const route=JSON.parse(await readFile('content/test-hub/routes.json'));
 const content=new Map(base.content.map(e=>[e.namespace+'/'+e.key,e]));
 const fields=[];for(const e of base.content.filter(e=>e.namespace==='struct.AdventureFieldPlan'))fields.push(await refreshFlowField(decode(e)));
 const free=JSON.parse(await readFile('content/test-hub/free-market-field.json'));fields.push(free);
 const ids=new Set(fields.map(f=>f.mapId));assert.equal(ids.size,123);
 const put=e=>content.set(e.namespace+'/'+e.key,e);
 for(const field of fields){const connected=connectHubField(field,route,ids);put(record('struct.AdventureFieldPlan','map'+field.mapId,connected));
  if(field.mapId===route.initialMapId)put(record('struct.AdventureFieldPlan','bootstrap',connected));}
 put(record('struct.AdventureNpcMapPlan','map'+free.mapId,free.npcPlan));
 put(record('struct.AdventureMapSimulationPlan','map.'+free.mapId,free.mobPlan));
 put(record('struct.map.Map','map.'+free.mapId,JSON.parse(await readFile('content/[FSDB]adventure/[struct]map.Map/map.'+free.mapId+'.json'))));
 for(const field of fields)for(const d of collectRenderResources(field)){
  const r=d.resource,key=r.namespace+'/'+r.key;if(content.has(key)){assert.equal('sha256:'+sha(Buffer.from(content.get(key).body,'base64')),r.contentVersion,key);continue;}
  assert.ok(['resource.Map','resource.Npc'].includes(r.namespace),'unknown extra resource '+key);
  const png=await readFile('content/[FSDB]adventure/[resource]'+r.namespace.slice('resource.'.length)+'/'+r.key+'.png');
  assert.equal('sha256:'+sha(png),r.contentVersion,key);assert.equal(png.readUInt32BE(16),d.width);assert.equal(png.readUInt32BE(20),d.height);
  put({databasePath:'adventure',kind:'resource',namespace:r.namespace,key:r.key,mime:'image/png',encoding:'base64',body:png.toString('base64')});
 }
 for(const [id,path] of Object.entries(CONTENT_SCRIPT_SOURCE_BINDINGS)){
  const [kind,namespace,key]=id.split('\0');put({databasePath:'adventure',kind,namespace,key,mime:'text/javascript; charset=utf-8',encoding:'base64',body:(await readFile(path)).toString('base64')});}
 const executables=[];for(const e of base.executables){const source=e.logicalModule==='subsystems/adventure-map.mjs'?await bundleExecutableSource(process.cwd(),'systems/adventure-map/subsystem.mjs',e.logicalModule):e.source;
  executables.push({...e,source,contentVersion:'sha256:'+sha(source)});}assertExecutableGraph(executables);
 const {bundleId,...inherited}=base,payload={...inherited,presentation:JSON.parse(await readFile('presentation.json')),executables,
  content:[...content.values()].sort((a,b)=>a.namespace<b.namespace?-1:a.namespace>b.namespace?1:a.key<b.key?-1:a.key>b.key?1:0)};
 const reader={record:async(_,ns,key)=>{const e=content.get(ns+'/'+key);assert.ok(e,'missing Content '+ns+'/'+key);return {value:decode(e)};}};
 for(const id of ids){const f=await prepareAdventureField(decode(content.get('struct.AdventureFieldPlan/map'+id)),reader);validateFieldPlan(f);}
 for(const l of route.links){const a=decode(content.get('struct.AdventureFieldPlan/bootstrap')).portalLogicalIndex.entries.find(p=>p.name===l.hubPortal);
  const b=decode(content.get('struct.AdventureFieldPlan/map'+l.mapId)).portalLogicalIndex.entries.find(p=>p.name===l.portal);
  assert.ok(a.enabled&&b.enabled);assert.equal(a.targetName,b.name);assert.equal(b.targetName,a.name);}
 assertPublishableBundleContent(payload);const budget=assertInstallationBudget(payload);
 const output=resolve(outputFile),allowed=[resolve('dist'),resolve('.work')];assert.ok(allowed.some(p=>output.startsWith(p+'\\')||output.startsWith(p+'/')),'output must stay in dist or .work');
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(payload));
 return {outputFile:output,...budget,initialMapId:route.initialMapId,maps:ids.size,baselineSha256:BASELINE_SHA};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.includes('--payload-only')){const i=process.argv.indexOf('--output');console.log(JSON.stringify(await buildTestHubPayload(i>=0?{outputFile:process.argv[i+1]}:{})));}
 else console.log(JSON.stringify(await buildAdventureIslandPwaStaging({runPayloadBuilder:buildTestHubPayload})));
}
