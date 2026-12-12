/** Build the World Travel LRSS client from verified core slices and game presentation. */
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {loadGroundContent} from '../../../../src/adapters/exported-content.mjs';
import {buildMapProjection} from '../../../../msc/components/ms-map-adapter/src/index.mjs';
import {playerWorldOrderKey,mobWorldOrderKey} from '../../../../msc/components/ms-map-adapter/src/world-order.mjs';
import {collectRenderResources} from '../../../../msc/components/ms-field/src/render-preparation.mjs';
import {assertM6ExtraMapFieldPlanPublishable} from '../../systems/adventure-map/map-m6-publishability.mjs';
import {prepareCombatContent} from './combat-content.mjs';

const game=fileURLToPath(new URL('../../',import.meta.url)),root=resolve(game,'../..');
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
export async function buildLrssClient({contentDirectory,output=join(game,'dist/lrss-client')}={}){
  output=resolve(output);
  const inside=relative(join(game,'dist'),output);
  if(!inside||inside.startsWith('..')||isAbsolute(inside))throw Error('Client output must be a dedicated game dist directory');
  if(!contentDirectory){
    await mkdir(join(root,'.work'),{recursive:true});
    contentDirectory=await mkdtemp(join(root,'.work/lrss-client-content-'));
    execFileSync(process.execPath,[join(root,'scripts/build-ground-content.mjs'),contentDirectory],{cwd:root,stdio:'inherit'});
  }
  const combat=await prepareCombatContent(await loadGroundContent(contentDirectory)),runtime=combat.runtime;
  await mkdir(join(output,'assets'),{recursive:true});
  const catalog={},groups={},maps={};
  async function add(resource,bytes){
    const digest=hash(bytes),id=resource.namespace+'/'+resource.key;
    if(resource.contentVersion!=='sha256:'+digest)throw Error('Presentation resource digest mismatch: '+id);
    if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Not PNG: '+id);
    const entry={namespace:resource.namespace,key:resource.key,contentVersion:resource.contentVersion,
      width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),bytes:bytes.length,url:'assets/'+digest+'.png'};
    if(catalog[id]&&JSON.stringify(catalog[id])!==JSON.stringify(entry))throw Error('Conflicting resource: '+id);
    catalog[id]=entry;await writeFile(join(output,entry.url),bytes);return id;
  }
  for(const slice of ['map','morph','player']){
    const manifest=await json(join(contentDirectory,slice,'manifest.json'));groups[slice]=[];
    for(const r of manifest.resources){
      const path=r.path??`resources/${r.namespace.slice(9)}/${r.key}.png`;
      groups[slice].push(await add(r,await readFile(join(contentDirectory,slice,path))));
    }
  }
  groups.combat=[];for(const r of combat.resources)groups.combat.push(await add(r.resource,r.bytes));
  for(const map of Object.values(runtime.maps)){
    // Split static batches at every reachable actor depth before browser insertion.
    const worldInsertionKeys=map.footholds.flatMap(f=>[false,true].map(controllerFlag=>playerWorldOrderKey({layer:f.layer,zM:f.platform,controllerFlag})));
    worldInsertionKeys.push(playerWorldOrderKey({layer:0,zM:0,controllerFlag:false}));
    worldInsertionKeys.push(playerWorldOrderKey({layer:7,zM:0,controllerFlag:false}));
    for(const rope of map.ropes)worldInsertionKeys.push(playerWorldOrderKey({layer:rope.page,zM:0,controllerFlag:false}));
    for(const slot of map.slots)worldInsertionKeys.push(mobWorldOrderKey({sourceOrder:slot.order,placementId:slot.slotId},slot.spatialAnchor));
    const p=await buildMapProjection({mapId:map.id,gameRoot:game,viewport:{width:1000,height:700},worldInsertionKeys});
    if(map.id==='222000001')assertM6ExtraMapFieldPlanPublishable(map.id,p.closure);
    else if(!p.closure.ok)throw Error('Map presentation closure failed: '+map.id);
    const refs=[];
    for(const {resource} of collectRenderResources(p.projection.root)){
      if(resource.namespace!=='resource.Map')throw Error('Unexpected static map resource');
      refs.push(await add(resource,await readFile(join(game,'content/[FSDB]adventure/[resource]Map',resource.key+'.png'))));
    }
    maps[map.id]={root:p.projection.root,resources:refs,
      units:p.paintUnits.map(u=>({key:u.stableId,firstOrderKey:u.firstOrderKey,lastOrderKey:u.lastOrderKey}))};
  }
  const presentation={avatar:(await json(join(contentDirectory,'player/avatar-appearance.json'))).plan,
    morph:await json(join(contentDirectory,'morph/body.candidate.json')),
    mob:await json(join(contentDirectory,'map/definitions/mob/mob-template.2230108.candidate.json')),
    visuals:await json(join(contentDirectory,'player/visuals.json')),mobSkills:combat.visuals,mobs:combat.mobs,maps};
  const payload=JSON.stringify({formatVersion:1,runtime,presentation,catalog,groups});
  await writeFile(join(output,'client-content.json'),payload);
  await writeFile(join(output,'boot.json'),JSON.stringify({contentSha256:hash(payload)}));
  const {build}=createRequire(join(game,'package.json'))('esbuild');
  await build({entryPoints:[join(game,'apps/lrss/client.mjs')],outfile:join(output,'client.js'),bundle:true,format:'esm',platform:'browser',target:'es2022'});
  await writeFile(join(output,'index.html'),await readFile(join(game,'apps/lrss/index.html')));
  const report={formatVersion:1,output,contentDirectory,combatSourceSha256:combat.sourceSha256,contentSha256:hash(payload),maps:Object.keys(maps),resources:Object.keys(catalog).length,
    pngBytes:Object.values(catalog).reduce((n,r)=>n+r.bytes,0),clientSha256:hash(await readFile(join(output,'client.js')))};
  await writeFile(join(output,'build-report.json'),JSON.stringify(report,null,2)+'\n');return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)console.log(JSON.stringify(await buildLrssClient()));
