/** Source collection and guarded CLI. Derivation/verification itself never reads files. */
import { readFile,writeFile,mkdir,realpath,lstat } from 'node:fs/promises';
import { resolve,dirname,relative,isAbsolute,join } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { sha256Hex } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';
import { PINS,need,deriveNpcContent,serializeNpcContent,verifyNpcContent } from './derive-content.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
/** Read every staged NPC source file as a closed `{path, body}` archive; `stage` must be below the repository `.work`. */
export async function collectStageFiles(stage) {
  const stageRoot=await realpath(stage),work=await realpath(resolve(ROOT,'.work'));
  need(relative(work,stageRoot)&&!relative(work,stageRoot).startsWith('..')&&!isAbsolute(relative(work,stageRoot)),'isolated stage required');
  const manifest=JSON.parse(await readFile(join(stageRoot,'npc-import-manifest.json'),'utf8'));
  const paths=[...Object.keys(manifest.filesSha256),'npc-import-manifest.json'].sort(),stageFiles=[];
  for(const path of paths) {
    const physical=join(stageRoot,path),facts=await lstat(physical),actual=await realpath(physical);
    need(facts.isFile()&&!facts.isSymbolicLink()&&relative(stageRoot,actual)&&!relative(stageRoot,actual).startsWith('..')&&!isAbsolute(relative(stageRoot,actual)),'regular contained source file');
    stageFiles.push({path,body:(await readFile(actual)).toString('base64')});
  }
  return stageFiles;
}
/** Historical route: the reviewed adoption text, the frozen M86 package and an isolated DR-01 stage. */
export async function collectNpcInputs({stage=resolve(ROOT,'.work/m87-dr01/first-v4/[FSDB]adventure'),
  baseline=resolve(ROOT,'.work/m8.6-dr07/audit-cXHyo6/staging/installation-bundle.json'),gameRoot=ROOT}={}) {
  const stageFiles=await collectStageFiles(stage);
  const baselineText=await readFile(baseline,'utf8'),adoptionText=await readFile(resolve(gameRoot,'design/references/M8.7-ADOPTION-REGISTRY.json'),'utf8');
  need(sha256Hex(Buffer.from(baselineText))===PINS.baseline,'M86 final package pin');
  return {baselineText,adoptionText,stageFiles};
}
async function main(args) {
  need(args.length===2&&['--out','--verify'].includes(args[0])||args.length===5&&args[0]==='--verify'&&args[2]==='--source',
    'usage --out <new .work/file.json> | --verify <file> [--source <complete-skills.json> <m85-base.json>]');
  if(args[0]==='--verify') {
    // Historical route by default (the frozen package pin); the source route proves the package against the
    // complete-skill candidate and the M8.5 base it was composed from.
    const sourceBaseline=args.length===5?{completeCandidate:JSON.parse(await readFile(resolve(args[3]),'utf8')),
      m85BaseText:await readFile(resolve(args[4]),'utf8')}:undefined;
    const bytes=await readFile(resolve(args[1])),d=await verifyNpcContent(JSON.parse(bytes),sourceBaseline===undefined?{}:{sourceBaseline});
    console.log(JSON.stringify({maps:d.plans.length,entries:d.entries.length,contentStamp:d.contentStamp,bytes:bytes.length,sha256:sha256Hex(bytes),publishable:false}));return;
  }
  const path=resolve(args[1]),inside=relative(resolve(ROOT,'.work'),path);
  need(inside&&!inside.startsWith('..')&&!isAbsolute(inside),'output must be isolated under .work');
  await mkdir(dirname(path),{recursive:true});
  const actual=await realpath(dirname(path));need(!relative(await realpath(resolve(ROOT,'.work')),actual).startsWith('..'),'output indirection');
  const inputs=await collectNpcInputs(),derived=await deriveNpcContent(inputs),candidate=serializeNpcContent(inputs,derived);
  const bytes=Buffer.from(JSON.stringify(candidate));
  await writeFile(path,bytes,{flag:'wx'});
  console.log(JSON.stringify({maps:derived.plans.length,entries:derived.entries.length,contentStamp:derived.contentStamp,bytes:bytes.length,sha256:sha256Hex(bytes),publishable:false}));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main(process.argv.slice(2));
