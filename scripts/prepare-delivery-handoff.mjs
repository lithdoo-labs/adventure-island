/** Rebuild the historical DR-07 input from its recorded original Content and current worker. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {buildPwaBundle} from '../projects/world-travel/loom-realm/apps/pwa/scripts/build-bundle.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const originalBytes=fs.readFileSync(process.env.M86_HANDOFF_SOURCE??'.work/delivery-inputs/m86-original-installation-bundle.json');
if(sha(originalBytes)!=='2eb372957727aea5b4cc03cc61c2d14cafb5d772bea157ca472dbe8b7e374567')throw Error('historical input mismatch');
const original=JSON.parse(originalBytes),current=JSON.parse(fs.readFileSync('projects/world-travel/dist/staging/adventure-island/installation-bundle.json'));
const {bundleId,...payload}=original;payload.executables=current.executables;
for(const path of ['.work','.work/delivery-handoff','.work/delivery-handoff/staging'])if(fs.existsSync(path)&&fs.lstatSync(path).isSymbolicLink())throw Error('unsafe handoff artifact path');
fs.mkdirSync('.work/delivery-handoff',{recursive:true});fs.writeFileSync('.work/delivery-handoff/payload.json',JSON.stringify(payload));
await buildPwaBundle({bundlePath:'.work/delivery-handoff/payload.json',outputDir:'.work/delivery-handoff/staging',appId:'adventure-island',basePath:'/pwa/adventure-island/'});
fs.writeFileSync('.work/delivery-handoff/input.json',JSON.stringify({originalSha256:sha(originalBytes),currentExecutables:current.executables.map(e=>({module:e.logicalModule,sha256:sha(e.source)})),scope:'Exact recorded M8.6 content and current executable bytes; no content rewriting or gameplay changes.'},null,2));
console.log('Original M8.6 content packaged with current executables');
