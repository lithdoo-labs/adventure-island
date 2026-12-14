/** NPC reservations only; bitmap ownership remains in the global RenderResourceService. */
const NPC_ADMISSION_SYMBOL=Symbol.for('adventure-island.npc-admission.v1');
const npcAdmissions=globalThis[NPC_ADMISSION_SYMBOL]??new WeakMap();
if(!globalThis[NPC_ADMISSION_SYMBOL])Object.defineProperty(globalThis,NPC_ADMISSION_SYMBOL,{value:npcAdmissions});
function npcAdmissionError(message){throw new TypeError('NPC_RESOURCE_LIMIT '+message);}
function npcUnion(manifests) {
  const unique=new Map();
  // Only skip identical lists. Separate declarations with the same stamp must still agree.
  for(const resources of new Set(manifests.map(m=>m.resources)))for(const d of resources) {
    const r=d.resource,k=`${r?.namespace}/${r?.key}/${r?.contentVersion}`;
    if(!['resource.Npc','resource.NpcUi'].includes(r?.namespace)||!/^sha256:[0-9a-f]{64}$/u.test(r?.contentVersion)
      ||!Number.isSafeInteger(d.width)||!Number.isSafeInteger(d.height)||d.width<1||d.height<1)npcAdmissionError('invalid declaration');
    const old=unique.get(k);if(old&&(old.width!==d.width||old.height!==d.height))npcAdmissionError('conflicting dimensions');unique.set(k,d);
  }
  return {resources:[...unique.values()],images:unique.size,bytes:[...unique.values()].reduce((s,d)=>s+4*d.width*d.height,0)};
}
export function npcAdmissionDiagnostics(client) {
  const r=npcAdmissions.get(client);return {domains:r?.owners.size??0,targetDeclared:Boolean(r?.target),
    images:r?npcUnion([...r.owners.values()]).images:0,bytes:r?npcUnion([...r.owners.values()]).bytes:0};
}
export function declareNpcTarget(client,sourceOwner,{mapId,sceneEpoch,planStamp}) {
  const r=npcAdmissions.get(client),source=r?.owners.get(sourceOwner);
  if(!source||r.target||!Number.isSafeInteger(sceneEpoch)||sceneEpoch<=source.sceneEpoch||mapId===source.mapId||typeof planStamp!=='string')npcAdmissionError('invalid or duplicate target');
  r.target={sourceOwner,mapId,sceneEpoch,planStamp};
  return ()=>{if(r.target?.sourceOwner===sourceOwner)r.target=null;};
}
/** One map task coalesced from its visible actors. Empty scenes reserve nothing. */
export function reserveNpcTasks(client,owner,tasks,mapId) {
  let registry=npcAdmissions.get(client);if(!registry){registry={owners:new Map(),target:null};npcAdmissions.set(client,registry);}
  if(!tasks.length){releaseNpcTasks(client,owner);return {resources:[],images:0,bytes:0};}
  const first=tasks[0];
  if(!/^[0-9]{9}$/u.test(first.mapId)||!Number.isSafeInteger(first.sceneEpoch)||first.sceneEpoch<0||!/^sha256:[0-9a-f]{64}$/u.test(first.planStamp))npcAdmissionError('invalid map identity');
  if(tasks.length>64||tasks.some(t=>t.id!=='npc-resources'||t.mapId!==mapId||t.planStamp!==first.planStamp||t.sceneEpoch!==first.sceneEpoch))npcAdmissionError('mixed map/epoch/task');
  const single=npcUnion(tasks);if(single.images>384||single.bytes>48*1024*1024)npcAdmissionError('single map admission');
  const others=[...registry.owners.entries()].filter(([o])=>o!==owner),existing=registry.owners.get(owner);
  if(existing&&(existing.sceneEpoch!==first.sceneEpoch||existing.planStamp!==first.planStamp))npcAdmissionError('owner must release previous scene');
  if(others.length) {
    const target=registry.target;
    if(others.length!==1||!target||!(target.sourceOwner===others[0][0]&&target.mapId===mapId&&target.sceneEpoch===first.sceneEpoch&&target.planStamp===first.planStamp
      ||target.sourceOwner===owner&&others[0][1].mapId===target.mapId&&first.sceneEpoch<target.sceneEpoch))npcAdmissionError('undeclared/third NPC domain');
  }
  const manifest={...first,resources:single.resources};
  const union=others.length===0?single:npcUnion([...others.map(([,m])=>m),manifest]);if(union.images>512||union.bytes>64*1024*1024)npcAdmissionError('handoff admission');
  registry.owners.set(owner,manifest);return single;
}
export function releaseNpcTasks(client,owner) {
  const r=npcAdmissions.get(client);if(!r)return;r.owners.delete(owner);
  if(r.target?.sourceOwner===owner)r.target=null;
}
