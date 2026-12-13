import { sceneEventFromOwnerPublication } from '../presentation/scene-presentation-gate.mjs';
/** Owner-only preparation acknowledgement, never a NPC interaction/display-input channel. */
export async function prepareNpcTarget(scope,domain,plan,sceneEpoch,signal){
  if(!plan.npcPlan)return {close(){}};
  const token=crypto.randomUUID();let finish;
  const promise=new Promise(r=>finish=r);
  const subscription=await scope.events.subscribe(['adventure.npc-preparation'],event=>{
    const e=sceneEventFromOwnerPublication(event);
    if(e?.channel==='adventure.npc-preparation'&&e.name==='npc.preparation'&&e.source.targetKey==='viewport:frame'&&e.data?.token===token)
      finish(e.data.state==='ready');
  });
  const abort=()=>finish(false);signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,30000);
  subscription.closed.then(abort,abort);
  const close=()=>{try{domain.update({nodes:[{key:'viewport:frame',data:{set:{npcPreparation:null}}}]});}catch{/* closed Frame */}};
  try{
    if(signal.aborted)return null;
    domain.update({nodes:[{key:'viewport:frame',data:{set:{npcPreparation:{token,planStamp:plan.npcPlan.compatibilityStamp,sceneEpoch}}}}]});
    if(await promise&&!signal.aborted)return {close};close();return null;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);subscription.close();}
}
