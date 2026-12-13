/** Assemble an offline measurement payload from reviewed map records and the local installation base. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile,writeFile,mkdir,mkdtemp,readdir,realpath } from 'node:fs/promises';
import { join,resolve,isAbsolute,relative } from 'node:path';
import { buildPwaBundle } from '../../../../frameworks/loom-realm/apps/pwa/scripts/build-bundle.mjs';
import { verifyCompleteSkills } from './derive-complete-skills.mjs';
import { assertInstallationBudget } from '../pwa/assert-installation-budget.mjs';
import { projectionHash } from '../../../../src/content/identity/hash.mjs';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const identity = e => [e.kind,e.namespace,e.key].join('\0');
export const decode = e => JSON.parse(Buffer.from(e.body,'base64'));
export const fieldNs = 'struct.AdventureFieldPlan';
export const mapNs = 'struct.AdventureMapSimulationPlan';

function upgradeField(field, mobPlan) {
  // The field projector hashes these values before combining the field and depth sidecars.
  const {attrs,children}=field.root;
  const fieldHash=projectionHash({mapProjectionHash:field.mapProjectionHash, fieldState:field.fieldState,
    camera:{cameraX:Number(attrs['camera-x']),cameraY:Number(attrs['camera-y'])},paintUnitCap:null,
    childKeys:children.map(n=>n.key),stackRanks:children.map(n=>n.attrs['stack-rank'])});
  assert.equal(field.hash,projectionHash({fieldHash,mobPlan:field.mobPlan,worldDepthPlan:field.worldDepthPlan}));
  assert.equal(field.worldDepthPlan.mobCompatibilityStamp,field.mobPlan.compatibilityStamp);
  for(const key of ['mapId','placements','routes','footholdCollisionPlan','worldBounds','mapEnvironment']) {
    assert.deepEqual(mobPlan[key],field.mobPlan[key],key+' differs on '+field.mapId);
  }
  const worldDepthPlan={...field.worldDepthPlan,mobCompatibilityStamp:mobPlan.compatibilityStamp};
  return {...field,mobPlan,worldDepthPlan,hash:projectionHash({fieldHash,mobPlan,worldDepthPlan})};
}

/**
 * `directory` selects an explicit output directory below the repository `.work`
 * (the from-source pipeline stages below its own run); the historical default
 * is a fresh `.work/m8.6-dr07/audit-*` directory.
 */
export async function assembleMeasurement(baseFile,candidateFile,overlay,{directory,gameRoot}={}) {
  const candidateBytes=await readFile(candidateFile);
  const candidate=JSON.parse(candidateBytes);
  await verifyCompleteSkills(candidate);
  const baseBytes=await readFile(baseFile),base=JSON.parse(baseBytes);
  const original=measurementPayload(base,candidate);
  const payload=overlay?await overlay(original,{gameRoot}):original;
  const work=await realpath(resolve('.work')),root=join(work,'m8.6-dr07');
  let directoryOut;
  if(directory) {
    directoryOut=resolve(directory);
    const inside=relative(work,directoryOut);
    assert.ok(inside&&!inside.startsWith('..')&&!isAbsolute(inside),'measurement output must stay below repository .work');
    await mkdir(directoryOut,{recursive:true});
    assert.equal((await readdir(directoryOut)).length,0,'measurement output must be empty');
  } else {
    await mkdir(root,{recursive:true});
    directoryOut=await mkdtemp(join(root,'audit-'));
  }
  const bundlePath=join(directoryOut,'payload.json'),outputDir=join(directoryOut,'staging');
  await writeFile(bundlePath,JSON.stringify(payload));
  const build=await buildPwaBundle({bundlePath,outputDir,appId:'adventure-island',basePath:'/pwa/adventure-island/'});
  const installedBytes=await readFile(join(outputDir,'installation-bundle.json')),installed=JSON.parse(installedBytes);
  assert.equal(installed.bundleId,build.bundleId);
  const {bundleId,...echo}=installed;
  assert.deepEqual(echo,payload);
  const sizes=installed.content.map(e=>({key:e.namespace+'/'+e.key,bytes:Buffer.byteLength(e.body,'base64')}));
  const installation={...assertInstallationBudget(installed),bundleId,generation:build.generation,
    fileBytes:installedBytes.length,sha256:sha(installedBytes),candidateSha256:sha(candidateBytes),baseSha256:sha(baseBytes),
    contentStamp:candidate.contentStamp,largestContent:sizes.reduce((a,b)=>a.bytes>b.bytes?a:b),
    contentBytes:sizes.reduce((s,e)=>s+e.bytes,0),gameEntryBytes:Buffer.byteLength(installed.gameEntryText),
    launchManifestBytes:Buffer.byteLength(installed.launchManifestText),
    executableBytes:installed.executables.map(e=>({module:e.logicalModule,bytes:Buffer.byteLength(e.source)}))};
  await writeFile(join(directoryOut,'installation.json'),JSON.stringify(installation,null,2));
  return {base,installed,directory:directoryOut,installation};
}

export function measurementPayload(base,candidate) {
  const rows=new Map(base.content.map(e=>[identity(e),e]));
  const maps=new Map(candidate.entries.filter(e=>e.namespace===mapNs).map(e=>{const m=decode(e);return [m.mapId,m];}));
  assert.equal(maps.size,122);
  assert.ok(rows.delete(['record','struct.AdventurePlayerAttackPlan','m85.player-attack'].join('\0')));
  for(const e of candidate.entries) {
    const key=identity(e),previous=rows.get(key);
    assert.equal('sha256:'+sha(Buffer.from(e.body,'base64')),e.contentVersion);
    if(previous && e.namespace!==mapNs) assert.equal(previous.body,e.body,'unexpected collision '+key);
    rows.set(key,{databasePath:'adventure',kind:e.kind,namespace:e.namespace,key:e.key,mime:e.mime,encoding:'base64',body:e.body});
  }
  const upgraded=new Set();
  for(const [key,e] of rows) if(e.namespace===fieldNs) {
    const field=decode(e);
    assert.equal(field.mobPlan.formatVersion,4);
    assert.ok(!upgraded.has(field.mapId));upgraded.add(field.mapId);
    const v5=upgradeField(field,maps.get(field.mapId));
    rows.set(key,{...e,body:Buffer.from(JSON.stringify(v5)).toString('base64')});
  }
  assert.equal(upgraded.size,122);
  return {...base,content:[...rows.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,e])=>e)};
}
