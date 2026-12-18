import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';

// Derive the expectation from the historical catalog, independently of the
// production generator. Only the five portrait NPCs and their images retired.
export async function freeMarketCatalogs() {
  const source=execFileSync('git',['show','84d6b873cb6504afe65f15163bbeb595d68fb889:msc/components/ms-npc/src/permissions.mjs'],
    {cwd:new URL('../../',import.meta.url),maxBuffer:8*1024*1024});
  const {NPC_RENDER_CATALOG:original}=await import('data:text/javascript;base64,'+source.toString('base64'));
  const expected=structuredClone(original);
  const {npcStamp}=JSON.parse(await readFile(new URL('../../projects/world-travel/content/test-hub/admission.json',import.meta.url)));
  const [oldStamp,hub]=Object.entries(expected.plans).find(([,plan])=>plan.mapId==='910000000');
  const portraits=['9310070','9310071','9310072','9310073','9310074'];
  const images=new Set(portraits.map(id=>'npc/'+id+'/stand/0'));
  for(const id of portraits) {
    assert.ok(hub.templates.includes(id));
    delete expected.templates[id];
  }
  hub.templates=hub.templates.filter(id=>!portraits.includes(id));
  hub.resources=hub.resources.filter(r=>r.namespace!=='resource.Npc'||!images.has(r.key));
  hub.placements-=portraits.length;
  assert.equal(hub.placements,6);
  assert.equal(hub.resources.length,original.plans[oldStamp].resources.length-5);
  assert.ok(!Object.hasOwn(expected.plans,npcStamp));
  delete expected.plans[oldStamp];
  expected.plans[npcStamp]=hub;
  return {original,expected};
}
