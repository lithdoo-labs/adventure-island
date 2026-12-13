/** Batch acceptance evidence for the isolated content and pure display modules. No PWA build. */
import { readFile,writeFile,mkdir,readdir,lstat } from 'node:fs/promises';
import { resolve,join,relative } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { build } from 'esbuild';
import { sha256Hex as sha,canonicalJson } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';
import { verifyNpcContent,decode,materializeNpcContent,identity } from './derive-content.mjs';

const root=resolve('.'),run=promisify(execFile),candidatePath=resolve(process.argv[2]??'.work/m87-dr02/candidate.json');
const need=(ok,why)=>{if(!ok)throw new Error(why);};
const bytes=await readFile(candidatePath),candidate=JSON.parse(bytes),derived=await verifyNpcContent(candidate);
const proof01=JSON.parse(await readFile('design/references/M8.7-DR01-SOURCE-IMPORT-VERIFICATION.json','utf8'));
async function files(rootPath) {
  const result={};
  async function walk(directory) {
    for(const item of await readdir(directory,{withFileTypes:true})) {
      const path=join(directory,item.name),facts=await lstat(path);need(!facts.isSymbolicLink(),'indirection in protected content');
      if(facts.isDirectory())await walk(path);else if(facts.isFile())result[relative(rootPath,path).replaceAll('\\','/')]=sha(await readFile(path));
    }
  }
  await walk(rootPath);return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a<b?-1:a>b?1:0));
}
const formalFiles=await files(resolve('content/[FSDB]adventure'));
const formal={files:Object.keys(formalFiles).length,sha256:sha(Buffer.from(JSON.stringify(formalFiles)))};
need(canonicalJson(formal)===canonicalJson(proof01.officialContentBeforeAndAfter),'formal FSDB changed');
for(const [path,expected] of Object.entries(proof01.protectedBeforeAndAfter))need(sha(await readFile(path))===expected,'protected history changed: '+path);
need((await run('git',['rev-parse','HEAD'])).stdout.trim()===proof01.head,'HEAD changed');
need((await run('git',['-C','../../frameworks/loom-realm','rev-parse','HEAD'])).stdout.trim()===proof01.submoduleHead,'submodule changed');
need((await run('git',['-C','../../frameworks/loom-realm','status','--porcelain'])).stdout.trim()==='','submodule dirty');
const planPath=resolve('.work/m87-dr02/plans.json');
await mkdir(resolve('.work/m87-dr03'),{recursive:true});
const plansBytes=Buffer.from(JSON.stringify(derived.plans));await writeFile(planPath,plansBytes);
const env={...process.env,M87_DR02_CANDIDATE:candidatePath,M87_NPC_PLANS:planPath};
const tests=[];
for(const [file,expected] of [['test/m87-isolated-content.test.mjs',8],['systems/adventure-map/test/npc-display.test.mjs',12]]) {
  const args=['--max-old-space-size=4096','--test','--test-reporter=tap',file];
  const {stdout,stderr}=await run(process.execPath,args,{env,timeout:90000,maxBuffer:2*1024*1024});
  need(stdout.includes(`# pass ${expected}\n`)&&stdout.includes('# fail 0\n')&&stdout.includes('# skipped 0\n'),'tests failed or skipped');
  tests.push({file,command:['node',...args],passed:expected,failed:0,skipped:0,stdout,stderr});
}
// The pure browser modules must bundle without a Node shim, DOM helper, or file access.
const browser=await build({entryPoints:['systems/adventure-map/npc/npc-runtime-state.mjs','systems/adventure-map/npc/npc-projection.mjs'],
  bundle:true,platform:'browser',format:'esm',write:false,outdir:'.work/m87-dr03/browser-modules',metafile:true});
const forbidden=['node:','scripts/','node_modules/'];
need(!Object.keys(browser.metafile.inputs).some(path=>forbidden.some(p=>path.includes(p))),'unexpected browser module dependency');
const modules=['systems/adventure-map/npc/npc-plan.mjs','systems/adventure-map/npc/npc-field-plan.mjs','systems/adventure-map/npc/npc-runtime-state.mjs',
  'systems/adventure-map/npc/npc-projection.mjs','systems/adventure-map/npc/npc-visual-identity.mjs',
  'scripts/m87/build-content.mjs','scripts/m87/derive-content.mjs','scripts/m87/record-dr02-dr03.mjs',
  'test/m87-isolated-content.test.mjs','systems/adventure-map/test/npc-display.test.mjs'];
const toolHashes=Object.fromEntries(await Promise.all(modules.map(async p=>[p,sha(await readFile(p))])));
const content=materializeNpcContent(candidate,derived),index=new Map(content.map(e=>[identity(e),e]));
let inherited=0;for(const e of derived.baseline.content)if(e.namespace!=='struct.AdventureFieldPlan'){
  need(canonicalJson(index.get(identity(e)))===canonicalJson(e),'M86 content changed');inherited++;
}
const common={date:'2026-12-10',branch:(await run('git',['branch','--show-current'])).stdout.trim(),head:proof01.head,submoduleHead:proof01.submoduleHead,
  publishable:false,runtimeIntegrated:false,promotionPerformed:false,formalContentUnchanged:formal,
  sourceAndHistoricalContractsUnchanged:true,dr01EvidenceSha256:sha(await readFile('design/references/M8.7-DR01-SOURCE-IMPORT-VERIFICATION.json')),
  candidate:{path:relative(root,candidatePath).replaceAll('\\','/'),bytes:bytes.length,sha256:sha(bytes),contentStamp:candidate.contentStamp},toolHashes};
const namespaces={};for(const e of derived.entries)namespaces[e.namespace]=(namespaces[e.namespace]??0)+1;
const planFields=new Map(derived.entries.filter(e=>e.namespace==='struct.AdventureFieldPlan').map(e=>{const f=decode(e);return [f.mapId,f];}));
for(const p of derived.plans)need(canonicalJson(planFields.get(p.mapId).npcPlan)===canonicalJson(p),'embedded plan changed');
const dr02={schemaVersion:1,milestone:'M87-DR-02',status:'CLOSED',...common,tests:[tests[0]],
  versions:{npcMapPlan:1,worldDepthPlan:2,npcCapability:'m87-npc-display-v1',mobMapPlan:5,mobSnapshot:5,mobSkillContent:2,playerAttack:3,ordinaryAttack:1},
  versionCorrection:'Historical M87 design said MobSkill v1; accepted M86 package actually uses m86.mob-skill.v2 formatVersion=2, retained byte-for-byte.',
  counts:{maps:122,placements:176,visible:175,hidden:1,templates:132,images:650,deltaEntries:894,inheritedNonFieldEntries:inherited,materializedEntries:content.length},
  namespaces,qualifications:derived.qualifications,plans:{path:relative(root,planPath).replaceAll('\\','/'),bytes:plansBytes.length,sha256:sha(plansBytes)},
  limitations:['isolated source archive is not an installation package','full final-package Canvas/handoff/installer budgets remain DR-07','renderer/formal scene owner not integrated']};
const dr03={schemaVersion:1,milestone:'M87-DR-03',status:'CLOSED',...common,tests:[tests[1]],
  plansSha256:sha(plansBytes),snapshotFormat:1,clockStepMs:20,displayBatchSummaryMaxBytes:16384,advanceMaxActualTicks:1500,
  browserModuleCheck:{platform:'browser',nodeShims:false,outputs:browser.outputFiles.map(f=>({file:f.path.split(/[\\/]/u).at(-1),bytes:f.contents.length,sha256:sha(f.contents)}))},
  coverage:['122 real plans / 175 live placements / hidden and empty maps','6000/12000/18000/24000 demo boundaries','150ms cumulative source timing / 180ms derived gaps',
    'aggregated and sequential actual ticks','marker priority / none / clear / unchanged semantics','closed bounded batches / canonical idempotence / invalid context',
    'failed publication / stale or cancelled candidate / retry / close','JSON snapshot round trip / incompatible or malformed miss / no wall-clock catchup',
    'epoch and serial retirement / exhaustion','stable descriptors / independent media / marker anchors / bounded static and dynamic data'],
  limitations:['pure state owner and projection descriptors only','shared Mob/NPC cache entry and Portal/eviction lifecycle integration remain DR-06','ms-npc component/render/font/resource readiness remain DR-04/05']};
for(const [name,proof] of [['M8.7-DR02-ISOLATED-CONTENT-VERIFICATION.json',dr02],['M8.7-DR03-DISPLAY-STATE-VERIFICATION.json',dr03]])
  await writeFile(resolve('design/references',name),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify({dr02:dr02.status,dr03:dr03.status,tests:tests.map(t=>({file:t.file,passed:t.passed})),counts:dr02.counts,candidate:common.candidate,formalContentUnchanged:formal}));
