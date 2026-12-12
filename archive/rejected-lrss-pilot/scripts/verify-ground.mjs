import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python',['-X','utf8','-m','unittest','discover','-s','tests','-v'],{cwd:root,stdio:'inherit'});
await mkdir(resolve(root,'.work'),{recursive:true});
const directory=await mkdtemp(resolve(root,'.work/lrss-ground-check-'));
execFileSync(process.execPath,['scripts/build-ground-content.mjs',directory],{cwd:root,stdio:'inherit'});
const output=execFileSync(process.execPath,['--test','--test-reporter=tap','tests/runtime.test.mjs'],{
  cwd:root,encoding:'utf8',env:{...process.env,LRSS_CONTENT_DIR:directory}});
await writeFile(resolve(directory,'runtime-tests.log'),output);
execFileSync(process.execPath,['examples/ground-demo.mjs',directory],{cwd:root,stdio:'inherit'});
const report={status:'passed',runtimeTests:Number(output.match(/# tests (\d+)/)?.[1]),
  demo:JSON.parse(await readFile(resolve(directory,'demo-trace.json'),'utf8')).status,
  contentDirectory:directory};
await writeFile(resolve(directory,'verification.json'),JSON.stringify(report,null,2)+'\n');
await writeFile(resolve(root,'.work/lrss-latest.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
