import { NPC_RENDER_CATALOG } from './render-catalog.mjs';
import { declareNpcTarget,reserveNpcTasks,releaseNpcTasks } from './admission.mjs';
import { getNpcFontContext } from './fonts.mjs';
import { paintNpcPrepared } from './paint.mjs';
/** One invisible map task, using the actual Frame font context and global image service. */
export function prepareNpcTargetFrame(frame,request){
  const p=NPC_RENDER_CATALOG.plans[request.planStamp],source=NPC_RENDER_CATALOG.plans[frame._npcSource?.planStamp];
  if(!p||!source||source.mapId!==frame.firstElementChild?._data?.mapId)throw new TypeError('NPC target source/plan mismatch');
  const client=frame._context.resources,owner={},service=frame.getRenderResourceService(),leases=[],texts=[],layers={};let closed=false,cancel;
  const task={id:'npc-resources',mapId:p.mapId,planStamp:request.planStamp,sceneEpoch:request.sceneEpoch,
    resources:p.resources.map(({namespace,key,contentVersion,width,height})=>({resource:{namespace,key,contentVersion},width,height,mime:'image/png'}))};
  const close=()=>{if(closed)return;closed=true;for(const l of leases)l.release();for(const t of texts)t.release();releaseNpcTasks(client,owner);cancel?.();
    for(const c of Object.values(layers))c.width=c.height=0;};
  const ready=(async()=>{
    frame._preparation.check();cancel=declareNpcTarget(client,frame._preparation,task);reserveNpcTasks(client,owner,[task],p.mapId);
    for(const d of task.resources)leases.push(service.acquire(d.resource,{...d,exactSize:true}));
    const bitmaps=await Promise.all(leases.map(l=>l.ready));if(closed)throw new DOMException('NPC target cancelled','AbortError');
    const byKey=new Map(task.resources.map((d,i)=>[`${d.resource.namespace}/${d.resource.key}/${d.resource.contentVersion}`,bitmaps[i]]));
    for(const key of ['body','media','banner','name','marker'])layers[key]=frame.ownerDocument.createElement('canvas');
    const font=getNpcFontContext(frame);
    for(const tid of p.templates){const t=NPC_RENDER_CATALOG.templates[tid],namePlan={...t.namePlan,demoSuffix:p.demo&&tid==='2071000'?p.demo.nameSuffix:null};
      const text=await font.acquire(namePlan);texts.push(text);if(closed){text.release();throw new DOMException('NPC target cancelled','AbortError');}
      const d={...t,bodyClip:{...t.bodyClip,flipX:false},markerClips:NPC_RENDER_CATALOG.markerClips};
      const state={bodyFrame:0,markerSemantic:'none',markerFrame:null,mediaFrame:t.screenPlan?0:null};
      const paint=()=>paintNpcPrepared({data:d,state,bitmaps:byKey,text,layers,ratio:globalThis.devicePixelRatio||1});
      for(let i=0;i<t.bodyClip.frames.length;i++){state.bodyFrame=i;paint();}
      state.bodyFrame=0;
      for(const semantic of ['available','in-progress','ready']){state.markerSemantic=semantic;
        for(let i=0;i<d.markerClips[semantic].frames.length;i++){state.markerFrame=i;paint();}}
      state.markerSemantic='none';state.markerFrame=null;
      if(t.screenPlan)for(let i=0;i<t.screenPlan.media.frames.length;i++){state.mediaFrame=i;paint();}
    }
    for(const c of Object.values(layers))c.width=c.height=0;
    return true;
  })().catch(e=>{close();throw e;});
  return {ready,close};
}
