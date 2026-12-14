import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const name of ['cms-actor','ms-avatar','ms-mob','ms-npc','ms-skill-visual','ms-field','ms-viewport','ms-audio']){
  const run=spawnSync(process.execPath,[`src/presentation/components/${name}/scripts/build.mjs`,...process.argv.slice(2)],{cwd:root,stdio:'inherit'});
  if(run.error)throw run.error;if(run.status!==0)process.exit(run.status??1);
}
