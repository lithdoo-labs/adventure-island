// Build-time bridge only. LRSS runtime never imports the game adapter or FSDB.
import {writeFile, mkdir} from 'node:fs/promises';
import {resolve, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildCanonicalAdventureAvatarContent} from '../../projects/world-travel/scripts/pwa/read-adventure-fsdb.mjs';
import {layoutFrame, placeAnchoredLayers, validateAvatarPlan} from '../../src/presentation/components/cms-actor/src/avatar-model.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const output=resolve(process.argv[2]??'');
const inside=relative(resolve(root,'.work'),output);
if(!inside||inside.startsWith('..')||isAbsolute(inside))throw Error('Output must be under .work');
const built=await buildCanonicalAdventureAvatarContent({includeContactFeedback:false});
const plan=structuredClone(built.plan);
const selected=['stand','walk','jump','prone','climb'];
const names=[...new Set([...selected.map(k=>plan.locomotionActions[k]),'rope','ladder'])];
plan.actions=Object.fromEntries(names.map(k=>[k,plan.actions[k]]));
plan.locomotionActions=Object.fromEntries(selected.map(k=>[k,plan.locomotionActions[k]]));
validateAvatarPlan(plan);
const layoutEvidence=[];
for(const [action,clip] of Object.entries(plan.actions))for(const [index,frame] of clip.frames.entries()){
  const layout=layoutFrame(frame,plan.zOrder);
  if(layout.skipped.length)throw Error('Unresolved body/equipment anchors');
  if(frame.showFace!==false)for(const expression of plan.expression?.frames??[]){
    if(placeAnchoredLayers(expression.layers,layout.anchors).skipped.length)throw Error('Unresolved expression anchors');
  }
  layoutEvidence.push({action,frame:index,layers:layout.positioned.length,anchors:[...layout.anchors.keys()]});
}
await mkdir(resolve(root,'.work'),{recursive:true});
await writeFile(output,JSON.stringify({plan,layoutEvidence,sources:built.sources}));
