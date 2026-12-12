import {execFileSync} from 'node:child_process';
import {mkdir,writeFile,readdir} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadGroundContent} from '../src/adapters/exported-content.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),output=resolve(process.argv[2]??'.work/lrss-ground-v0');
const inside=relative(resolve(root,'.work'),output);
if(!inside||inside.startsWith('..')||isAbsolute(inside))throw Error('Output must be a dedicated .work directory');
try{if((await readdir(output)).length)throw Error('Output must be empty');}catch(error){if(error.code!=='ENOENT')throw error;}
await mkdir(output,{recursive:true});
for(const kind of ['map','morph','player'])execFileSync('python',['-X','utf8',`scripts/export-${kind}-content.py`,'--output',resolve(output,kind)],{cwd:root,stdio:'inherit'});
const content=await loadGroundContent(output);
await writeFile(resolve(output,'runtime-input.json'),JSON.stringify(content,null,2)+'\n');
console.log(JSON.stringify({output,maps:Object.keys(content.maps),bodies:Object.keys(content.bodies),skills:Object.keys(content.playerSkills)}));
