import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createMapSession, MAP_SESSION_DEFAULT_CONFIG } from '../../systems/adventure-map/map/map-session.mjs';
import { applySceneEpochToRenderRoot } from '../../systems/adventure-map/presentation/field/portal-scene-epoch.mjs';
import { prepareSkillMap } from '../../systems/adventure-map/combat/mob/mob-skill-content.mjs';
import { skillHandoff } from './handoff-domain.mjs';

const required = ['211040101','230040200'];

export async function probeDirections(installed,fields,sets,images,frame) {
  const {chromium}=createRequire(resolve('../../frameworks/loom-realm/apps/pwa/package.json'))('playwright');
  const browser=await chromium.launch();
  const component=installed.content.find(e=>e.key==='ms-skill-visual/ms-skill-visual.browser.js');
  const script=Buffer.from(component.body,'base64').toString();
  const maps=await Promise.all(required.map(async id=>{
    const i=fields.findIndex(f=>f.mapId===id),field=fields[i];
    return {field:{...field,mobPlan:await prepareSkillMap(field.mobPlan)},frames:[...sets[i].manifest].map(frame)};
  }));
  const png=Object.fromEntries(maps.flatMap(m=>m.frames.map(f=>{
    const key=f.resource.namespace+'\0'+f.resource.key;
    return [key,images.get(key).body];
  })));
  const results=[];
  try {
    for(const [source,target] of [maps,[...maps].reverse()]){
      const page=await browser.newPage();
      let notify;
      await page.exposeFunction('handoffResult',data=>notify?.({
        source:{subsystemKey:'adventure-map'},type:'skill.handoff',channel:'adventure.skill-handoff',
        payload:{domainId:'test-resource-domain',targetKey:'player:adventure:skill-resources',data},
      }));
      await page.addScriptTag({content:script});
      await page.evaluate(bytes=>{
        window.owners=new Map();
        window.context={
          resources:{async resource(_db,ns,key,contentVersion){
            if(window.failKey===key)throw Error('injected read failure');
            const body=atob(bytes[ns+'\0'+key]);
            return {contentVersion,mime:'image/png',bytes:Uint8Array.from(body,ch=>ch.charCodeAt(0))};
          }},
          emitCustomEvent(_name,data,options){
            if(options.channel==='adventure.skill-handoff' && !options.broadcast)window.handoffResult(data);
          },
        };
        window.mount=({epoch,mapId,from,token,frames})=>{
          const el=document.createElement('ms-skill-resources');
          el.setAttribute('handoff-map',mapId);el.setAttribute('handoff-epoch',String(epoch));
          if(token){el.setAttribute('handoff-from',from);el.setAttribute('handoff-token',token);}
          el.receiveRenderContext(window.context);el.receiveRenderData({resources:frames});
          window.owners.set(epoch,el);document.body.append(el);
        };
        window.drop=epoch=>{window.owners.get(epoch)?.remove();window.owners.delete(epoch);};
        window.service=()=>globalThis[Symbol.for('adventure-island.render-resources.v1')].clients.get(window.context.resources);
        window.fact=epoch=>{
          const lease=window.owners.get(epoch)._lease;
          return {keys:[...lease.owner.cache.keys()].sort(),refs:window.service().diagnostics().refs,...lease.diagnostics()};
        };
      },png);
      const session=createMapSession(MAP_SESSION_DEFAULT_CONFIG);
      const stage=async(field,epoch)=>session.prepare(field,applySceneEpochToRenderRoot(field.root,epoch),
        field.fieldState.player,epoch,epoch*20,session.active?.runtime,
        {playerId:'player:adventure',playerSessionToken:'handoff',sceneEpoch:epoch,contextRevision:0},
        await session.prepareSkillSeed(field.mobPlan));
      const sourceId=source.field.mapId,targetId=target.field.mapId;
      const src=session.nextEpoch();
      await page.evaluate(data=>mount(data),{epoch:src,mapId:sourceId,frames:source.frames});
      await page.waitForFunction(epoch=>owners.get(epoch).getAttribute('data-resource-state')==='ready',src);
      session.publish(await stage(source.field,src),()=>{});
      const original=session.active;
      const before=await page.evaluate(e=>fact(e),src);
      const keys=frames=>frames.map(f=>[f.resource.namespace,f.resource.key,f.resource.contentVersion].join('\0')).sort();
      assert.deepEqual(before.keys,keys(source.frames));
      assert.equal(before.refs,before.entries);
      const sourceKeys=new Set(before.keys);
      const exclusive=target.frames.find(f=>!sourceKeys.has(keys([f])[0]));
      const scope={events:{async subscribe(_channels,fn){
        notify=fn;
        return {closed:new Promise(()=>{}),close(){notify=null;}};
      }}};
      const result={from:sourceId,to:targetId,sourceImages:before.entries};
      for(const failure of ['read','replace','none']){
        const epoch=session.nextEpoch();
        await page.evaluate(k=>{window.failKey=k;},failure==='read'?exclusive.resource.key:null);
        let removed=Promise.resolve(), mounting;
        const domain=await skillHandoff.prepare(scope,token=>{
          mounting=page.evaluate(data=>mount(data),{epoch,mapId:targetId,from:sourceId,token,frames:target.frames});
          return {close(){removed=page.evaluate(e=>drop(e),epoch);}};
        },new AbortController().signal);
        await mounting;
        if(failure==='read')assert.equal(domain,null);
        else{
          assert.ok(domain,'target preparation must acknowledge ready');
          const both=await page.evaluate(e=>fact(e),epoch);
          assert.deepEqual(both.keys,[...new Set([...before.keys,...keys(target.frames)])].sort());
          assert.equal(both.refs,both.entries);
          assert.equal(both.maxEntries,320);
          const candidate=await stage(target.field,epoch);
          if(failure==='replace'){
            assert.throws(()=>session.publish(candidate,()=>{throw Error('injected render replace');}),/injected render replace/);
            domain.close();
          }else{
            session.publish(candidate,()=>{});
            await page.evaluate(e=>drop(e),src);
            assert.equal(session.active.runtime.plan.mapId,targetId);
            const after=await page.evaluate(e=>fact(e),epoch);
            assert.deepEqual(after.keys,keys(target.frames));
            assert.equal(after.maxEntries,256);
            assert.equal(after.refs,after.entries);
            result.overlapImages=both.entries;result.targetImages=after.entries;
            result.sourceOnlyReleased=both.entries-after.entries;
            domain.close();
          }
        }
        await removed;
        if(failure!=='none'){
          assert.equal(session.active,original);
          const rollback=await page.evaluate(e=>fact(e),src);
          assert.deepEqual(rollback.keys,before.keys);
          assert.equal(rollback.maxEntries,256);
          assert.equal(rollback.refs,before.refs);
          assert.equal(rollback.leases,1);
          result[failure+'RollbackImages']=rollback.entries;
        }
      }
      result.finalReferences=await page.evaluate(()=>service().diagnostics().refs);
      assert.equal(result.finalReferences,0);
      results.push(result);session.close(1000);await page.close();
    }
    return {browser:browser.version(),directions:results};
  }finally{await browser.close();}
}
