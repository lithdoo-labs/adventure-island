import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,ready} from './mob-pwa-shared.mjs';
const directory=new URL('../dist/m83-evidence/underwater-climb/',import.meta.url);
await mkdir(directory,{recursive:true});
const pose=()=>{
  const body=document.querySelector('ms-avatar'),host=body?.parentElement;
  return {map:document.querySelector('ms-scene-view')?._data?.mapId,
    x:Number(host?.getAttribute('world-x')),y:Number(host?.getAttribute('world-y')),
    action:body?.getAttribute('action'),sceneCount:document.querySelectorAll('ms-scene-view').length};
};
for(const mapId of ['230010200','230020200','230030100','230040000']) {
  test(`PWA real water ${mapId}: trusted Up captures, holds and exits via authored pt3`,{timeout:90000},async t=>{
    let source,rope,bootstrapDifference;
    const {page,bundleId}=await setup(t,{originalRoute:true,keepHistory:false,
      transformPayload(payload){
        const entry=payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key===`map${mapId}`);
        source=JSON.parse(Buffer.from(entry.body,'base64'));rope=source.ropeCollisionPlan.segments[0];
        const player={...source.fieldState.player,worldX:rope.x,worldY:(rope.y1+rope.y2)/2,layer:rope.page,zM:0};
        bootstrapDifference={originalMap:'222000000',mapId,player,
          note:'Only bootstrap map/player placement changed. Canonical executable, terrain, ropes, portals, mobs and target plans unchanged.'};
        const fixture={...source,fieldState:{...source.fieldState,player}};
        payload.content.find(e=>e.namespace==='struct.AdventureFieldPlan'&&e.key==='bootstrap').body=Buffer.from(JSON.stringify(fixture)).toString('base64');
      },
      async beforeReady(page){
        await page.waitForSelector('ms-avatar',{state:'attached'});
        // Let the source acquire downward water velocity, then use real input.
        await new Promise(r=>setTimeout(r,100));
        await page.keyboard.down('ArrowUp');
        await page.waitForFunction(()=>['rope','ladder'].includes(document.querySelector('ms-avatar')?.getAttribute('action')),null,{timeout:10000});
        await page.keyboard.up('ArrowUp');
      },
    });
    await ready(page);
    const caught=await page.evaluate(pose);
    assert.equal(caught.map,mapId);assert.ok(['rope','ladder'].includes(caught.action));assert.equal(caught.x,rope.x);
    await new Promise(r=>setTimeout(r,200));
    const held=await page.evaluate(pose);assert.equal(held.y,caught.y,'release keeps rope attachment');
    await page.screenshot({path:new URL(`${mapId}-climb.png`,directory).pathname.replace(/^\/(\w:)/,'$1')});
    await page.keyboard.down('ArrowUp');
    let arrival;
    if(mapId!=='230040000') {
      const exit=source.portalLogicalIndex.entries.find(p=>p.name==='out00');
      await page.waitForFunction(id=>document.querySelector('ms-scene-view')?._data?.mapId===id,String(exit.targetMap),{timeout:15000});
      await page.keyboard.up('ArrowUp');await ready(page);arrival=await page.evaluate(pose);
      assert.equal(arrival.sceneCount,1);
      await new Promise(r=>setTimeout(r,650));
      assert.equal((await page.evaluate(pose)).map,String(exit.targetMap),'arrival must not bounce back');
      await page.screenshot({path:new URL(`${mapId}-arrival.png`,directory).pathname.replace(/^\/(\w:)/,'$1')});
    } else {
      await page.waitForFunction(y=>Number(document.querySelector('ms-avatar')?.parentElement?.getAttribute('world-y'))<y-12,held.y);
      await page.keyboard.up('ArrowUp');arrival=await page.evaluate(pose);assert.equal(arrival.map,mapId);
    }
    await writeFile(new URL(`${mapId}.json`,directory),JSON.stringify({canonicalBundleId:canonical.bundleId,fixtureBundleId:bundleId,
      bootstrapDifference,caught,held,arrival,inputs:'One Up capture press/release, then one continuously held Up; no extra portal key or runtime state injection.'},null,2)+'\n');
  });
}
