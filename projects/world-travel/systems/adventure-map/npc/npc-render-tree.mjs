import { validateWorldItemTree } from '../../../../../src/presentation/components/ms-field/src/validate.mjs';
import { requireMob as need,number,record,freezeDeep } from '../combat/mob/mob-contract.mjs';
/** New RenderNode construction, kept out of the DR03 descriptor/archive identities. */
export function buildNpcRenderNodes(projection,ranks) {
  record(ranks,projection.descriptors.map(d=>d.placementId));
  const nodes=projection.descriptors.map(d=>{
    number(ranks[d.placementId],1,2147483646,true);
    const presentation=d.presentation;
    const body={key:d.binding.bodyKey,tag:'ms-npc',attrs:{'visual-state':d.visualStateAttr},data:d.data,children:[]};
    const host={key:d.binding.hostKey,tag:'ms-world-item',attrs:{'world-x':String(d.worldX),'world-y':String(d.worldY),'stack-rank':String(ranks[d.placementId]),visible:'true'},
      data:{actorVisualId:d.binding.actorVisualId,anchor:'origin',presentation},children:[body]};
    const result=validateWorldItemTree(host);need(result.ok,'NPC subtree: '+result.detail);return host;
  });return freezeDeep(nodes);
}
