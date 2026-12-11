/** Generate the closed Render catalog from the verified DR02 plan export. */
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const proof=JSON.parse(await readFile('design/references/M8.7-DR02-ISOLATED-CONTENT-VERIFICATION.json','utf8'));
const bytes=await readFile(proof.plans.path);if(sha(bytes)!==proof.plans.sha256)throw new Error('unverified NPC plans');
const input=JSON.parse(bytes),templates={},plans={};
for(const p of input) {
  for(const t of p.templates)templates[t.templateId]={bodyClip:t.bodyClip,namePlan:t.namePlan,screenPlan:t.screenPlan};
  plans[p.compatibilityStamp]={mapId:p.mapId,policyStamp:p.policyStamp,templates:p.templates.map(t=>t.templateId),
    demo:p.demo,resources:p.resourceManifest,placements:p.placements.filter(x=>!x.hidden).length};
}
const catalog={templates,plans,markerClips:input.find(p=>p.markerClips).markerClips};
const script='/* Generated from verified DR02 plans; edit scripts/permissions.mjs. */\nfunction npcFreezeCatalog(v){if(v&&typeof v==="object"){Object.values(v).forEach(npcFreezeCatalog);Object.freeze(v);}return v;}\nexport const NPC_RENDER_CATALOG = npcFreezeCatalog('+JSON.stringify(catalog)+');\n';
const output='components/ms-npc/src/permissions.mjs';
if(process.argv.includes('--check')) {if((await readFile(output,'utf8')).replace(/\r\n/gu,'\n')!==script)throw new Error('stale NPC catalog');}
else {await mkdir('components/ms-npc/src',{recursive:true});await writeFile(output,script);}
console.log(JSON.stringify({templates:Object.keys(templates).length,plans:Object.keys(plans).length,bytes:Buffer.byteLength(script),sha256:sha(script)}));
