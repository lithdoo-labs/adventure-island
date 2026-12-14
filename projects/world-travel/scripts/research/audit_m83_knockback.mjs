/** Read-only differential replay. Imports a locally pinned OpenMS checkout; never vendors it. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createMovementStateForMap,stepMovementForMap} from '../../../../src/simulation/movement/movement-step.mjs';
import {mergeContactImpulse} from '../../systems/adventure-map/combat/contact/contact-impulse.mjs';
import {movementIntentFromHeld} from '../../../../src/simulation/movement/movement-intent.mjs';
const root=new URL('../../',import.meta.url),ref=resolve(process.argv[2]);
const pin=execFileSync('git',['-C',ref,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(pin!=='07994de02756356e3e025e3aca9e79433898d2c8')throw new Error('unexpected reference pin');
const {createSimulation,applyExternalImpulse,advanceSimulation}=await import(pathToFileURL(resolve(ref,'client/src/physics/simulation.js')));
const {attachGround}=await import(pathToFileURL(resolve(ref,'client/src/physics/geometry.js')));
const globals=JSON.parse(await readFile(new URL('content/[FSDB]adventure/[struct]physics.Default/physics.default.json',root)));
const floor={id:1,layer:1,platform:0,group:0,x1:-2000,y1:0,x2:2000,y2:0,prev:0,next:0,properties:{}};
const cases=[
  {name:'ground-idle'}, {name:'ground-against',direction:-1}, {name:'ground-along',direction:1},
  {name:'ground-idle-200-sensitivity',impulse:200},
  {name:'air-rising-aligned',y:-80,vx:125,vy:-400},
  {name:'air-falling-opposed',y:-80,vx:-125,vy:200},
  {name:'water-idle',water:true,y:-80},
  {name:'water-against',water:true,y:-80,direction:-1},
  {name:'ice-idle',fs:0.2}, {name:'ice-against',fs:0.2,direction:-1},
];
function metrics(trace) {
  const landing=trace.find((p,i)=>i>0&&p.grounded),stop=trace.find((p,i)=>i>0&&p.grounded&&p.vx===0);
  return {landing:landing??null,stop:stop??null,maximumX:Math.max(...trace.map(p=>p.x)),rise:trace[0].y-Math.min(...trace.map(p=>p.y)),at600:trace.find(p=>p.ms===600)};
}
const results=[];
for(const spec of cases) {
  const config={...globals,fs:spec.fs??1},water=Boolean(spec.water),environment={swim:water?1:0},y=spec.y??0;
  const impulse={velocityX:spec.impulse??270,velocityY:-(spec.impulse??270)};
  const held=spec.direction<0?['left']:spec.direction>0?['right']:[];
  let current=createMovementStateForMap({mapEnvironment:environment,worldX:0,worldY:y,facing:'right',segments:[floor]});
  if(water||y!==0)current={...current,velocityX:spec.vx??0,velocityY:spec.vy??0};
  const reference=createSimulation({schemaVersion:1,globals,footholds:[floor],ladders:[],map:{...environment,fs:config.fs}},{x:0,y});
  if(!water&&y===0)attachGround(reference,reference.geometry.byId.get(1));
  reference.vx=spec.vx??0;reference.vy=spec.vy??0;
  current=mergeContactImpulse(current,impulse);applyExternalImpulse(reference,impulse.velocityX,impulse.velocityY);
  const ownTrace=[{ms:0,x:current.worldX,y:current.worldY,vx:current.velocityX,vy:current.velocityY,grounded:current.grounded}];
  const refTrace=[{ms:0,x:reference.x,y:reference.y,vx:reference.vx,vy:reference.vy,grounded:reference.state==='ground'}];
  for(let ms=20;ms<=1800;ms+=20) {
    current=stepMovementForMap(current,movementIntentFromHeld(held),{segments:[floor]},{segments:[]},config,environment);
    ownTrace.push({ms,x:current.worldX,y:current.worldY,vx:current.velocityX,vy:current.velocityY,grounded:current.grounded});
  }
  const input={left:held.includes('left'),right:held.includes('right'),up:false,down:false,jump:false,attack:false,jumpPressed:false};
  for(let ms=30;ms<=1800;ms+=30) {
    advanceSimulation(reference,input,30);
    refTrace.push({ms,x:reference.x,y:reference.y,vx:reference.vx,vy:reference.vy,grounded:reference.state==='ground'});
  }
  results.push({case:spec,impulse,current:metrics(ownTrace),reference:metrics(refTrace),ownTrace,refTrace});
}
const directory=new URL('dist/m83-evidence/',root);await mkdir(directory,{recursive:true});
const sourcePaths=['systems/adventure-map/combat/contact/contact-impulse.mjs','../../src/simulation/movement/movement-dynamics.mjs',
  '../../src/simulation/movement/movement-sim.mjs','../../src/simulation/movement/movement-water.mjs','scripts/research/audit_m83_knockback.mjs'];
const referencePaths=['client/src/physics/simulation.js','client/src/physics/dynamics.js','client/src/physics/contacts.js','client/src/physics/settings.js'];
const fingerprints=await Promise.all([...sourcePaths.map(path=>({source:'project',path,url:new URL(path,root)})),
  ...referencePaths.map(path=>({source:'OpenMS',path,url:pathToFileURL(resolve(ref,path))}))].map(async ({url,...entry})=>
    ({...entry,sha256:createHash('sha256').update(await readFile(url)).digest('hex')})));
const report={clientDate:'2026-12-04',referencePin:pin,globals,
  scope:'Synthetic wide flat floor; one impulse; actual project 20ms and pinned OpenMS 30ms modules. Reconstructed reference, not original Windows recordings.',
  limitations:['200 is a sensitivity probe, not the adopted ordinary-hit magnitude.',
    'fs=0.2 cases are synthetic boundary probes; all 122 published plans currently omit fs and use its default 1.',
    'No original Windows-client trajectory recorded; CMS079 G47 remains OPEN-STATIC.'],fingerprints,results};
await writeFile(new URL('knockback-comparison.json',directory),JSON.stringify(report,null,2)+'\n');
await writeFile(new URL('design/references/M8.3-KNOCKBACK-COMPARISON.json',root),JSON.stringify(report,null,2)+'\n');
for(const r of results)console.log(JSON.stringify({case:r.case.name,current:r.current,reference:r.reference}));
