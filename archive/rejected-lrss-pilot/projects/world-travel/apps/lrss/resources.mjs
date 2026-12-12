import {getRenderResourceService} from '../../../../msc/components/ms-field/src/render-resource-service.mjs';

export const resourceId=r=>r.namespace+'/'+r.key;
export async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function loadClientContent(){
  const bootResponse=await fetch('./boot.json',{signal:AbortSignal.timeout(30000)});if(!bootResponse.ok)throw Error('无法读取客户端清单');
  const boot=await bootResponse.json(),response=await fetch('./client-content.json',{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('无法读取游戏内容');
  const bytes=await response.arrayBuffer();
  if(await sha256(bytes)!==boot.contentSha256)throw Error('客户端内容摘要不匹配');
  const payload=JSON.parse(new TextDecoder().decode(bytes));
  if(payload.formatVersion!==1)throw Error('不支持的客户端内容版本');return payload;
}

/** HTTP is a game-side Content adapter; LRSS sees only prepared leases. */
export function createClientResources(payload){
  const owned=new Map(),leases=new Set();
  let disposed=false;
  const client={async resource(_database,namespace,key,version,{signal}={}){
    const r=payload.catalog[namespace+'/'+key];
    if(!r||r.contentVersion!==version)throw Error('未声明的资源版本');
    const signals=[AbortSignal.timeout(30000),...(signal?[signal]:[])];
    const response=await fetch(new URL(r.url,document.baseURI),{signal:AbortSignal.any(signals)});
    if(!response.ok)throw Error(`资源加载失败 (${response.status}): ${namespace}/${key}`);
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==r.bytes||'sha256:'+await sha256(bytes)!==version)throw Error('资源摘要不匹配: '+key);
    return {bytes,mime:'image/png',contentVersion:version};
  }};
  const service=getRenderResourceService(client);
  async function prepare(ids){
    if(disposed)throw Error('资源适配器已关闭');
    const handles=[];let released=false,timer;
    const lease={release(){if(released)return;released=true;leases.delete(lease);
      for(const [id,h] of handles){h.release();const entries=owned.get(id);entries?.delete(h);if(!entries?.size)owned.delete(id);}}};
    leases.add(lease);
    try{
      for(const id of new Set(ids)){
        const r=payload.catalog[id];if(!r)throw Error('未声明的绘制资源: '+id);
        const h=service.acquire(r,{width:r.width,height:r.height,exactSize:true,mime:'image/png'});
        handles.push([id,h]);if(!owned.has(id))owned.set(id,new Set());owned.get(id).add(h);
      }
      await Promise.race([Promise.all(handles.map(([,h])=>h.ready)),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('图片准备超时')),service.config.prepareTimeoutMs);
      })]);
      if(disposed)throw Error('资源适配器已关闭');return lease;
    }catch(error){lease.release();throw error;}finally{clearTimeout(timer);}
  }
  return {client,service,prepare,
    bitmap(r){const id=typeof r==='string'?r:resourceId(r);const handle=owned.get(id)?.values().next().value;
      if(!handle?.bitmap)throw Error('绘制资源尚未准备: '+id);return handle.bitmap;},
    async prepareBody(definition){
      if(payload.runtime.bodies[definition.id]?.resourceStamp!==definition.resourceStamp)throw Error('身体内容版本不匹配');
      const ids=[...(definition.id==='avatar:default'?payload.groups.player:[...payload.groups.morph,...payload.groups.player.filter(id=>!id.startsWith('resource.Avatar/'))]),
        ...payload.groups.combat.filter(id=>id.startsWith('resource.MobSkill/'))];
      return prepare(ids);
    },
    mapIds(definition){
      if(payload.runtime.maps[definition.id]?.compatibilityStamp!==definition.compatibilityStamp)throw Error('地图内容版本不匹配');
      return [...payload.presentation.maps[definition.id].resources,...(definition.slots.length?[...payload.groups.map,...payload.groups.combat]:[])];
    },
    diagnostics(){return {...service.diagnostics(),leases:leases.size,ownedImages:owned.size};},
    dispose(){disposed=true;for(const lease of [...leases])lease.release();service.configure({idleTtlMs:0});},
  };
}
