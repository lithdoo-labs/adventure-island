import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createGameServer} from '../../../projects/world-travel/scripts/test-hub/serve.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),game=resolve(root,'projects/world-travel');
const out=resolve(root,'.work/lrss-audit-20261212');await mkdir(out,{recursive:true});
const {chromium}=createRequire(resolve(game,'loom-realm/apps/pwa/package.json'))('playwright');
const server=createGameServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:1100,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  const url='http://127.0.0.1:'+server.address().port;
  await page.goto(url+'/');await page.waitForFunction(()=>window.__lrss?.diagnostics().ready,null,{timeout:60000});
  await page.locator('#pause').click();
  const state=await page.evaluate(()=>({url:location.pathname,title:document.title,diagnostics:window.__lrss.diagnostics(),
    npcElements:document.querySelectorAll('ms-npc').length,loomrealmViewportElements:document.querySelectorAll('ms-viewport-frame').length}));
  await page.screenshot({path:resolve(out,'actual-default-entry.png')});
  // Keep the physical key down across a completed body command; do not inject state.
  await page.locator('#pause').click();await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(()=>window.__lrss.diagnostics().state.avatar.movement.velocityX<-10);
  await page.keyboard.press('Digit2');
  await page.waitForFunction(()=>window.__lrss.diagnostics().ready);
  await page.waitForFunction(()=>Math.abs(window.__lrss.diagnostics().state.avatar.movement.velocityX)<1);
  const heldBefore=await page.evaluate(()=>window.__lrss.diagnostics().state.avatar.movement);
  await page.waitForFunction(t=>window.__lrss.diagnostics().state.timeMs>=t+500,heldBefore.simulationTimeMs);
  const heldAfter=await page.evaluate(()=>window.__lrss.diagnostics().state.avatar.movement);
  await page.keyboard.up('ArrowLeft');
  const classic=await browser.newPage();const response=await classic.goto(url+'/pwa/adventure-island/');
  await classic.screenshot({path:resolve(out,'classic-entry-404.png')});
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
  const {build}=createRequire(resolve(game,'package.json'))('esbuild');
  const bundled=await build({entryPoints:[resolve(game,'apps/lrss/client.mjs')],outfile:resolve(game,'dist/lrss-client/client.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
  const shipped=await readFile(resolve(game,'dist/lrss-client/client.js'));
  const result={scope:'Audit of actual served entries, not product migration acceptance',browser:browser.version(),
    currentBundleMatchesSource:sha(bundled.outputFiles[0].contents)===sha(shipped),clientSha256:sha(shipped),
    defaultEntry:{path:state.url,title:state.title,mapId:state.diagnostics.state.mapId,hp:state.diagnostics.business.hp,
      mobTemplates:state.diagnostics.state.map.mobs.map(m=>m.templateId),npcElements:state.npcElements,loomrealmViewportElements:state.loomrealmViewportElements},
    classicEntry:{status:response.status(),body:await classic.locator('body').innerText()},errors,
    heldInputAcrossCommand:{physicalKey:'ArrowLeft held throughout',command:'Digit2 (restore Avatar)',before:heldBefore,after:heldAfter,
      lostHeldInput:heldBefore.worldX===heldAfter.worldX&&Math.abs(heldAfter.velocityX)<1},
    screenshots:['actual-default-entry.png','classic-entry-404.png'].map(name=>({path:'.work/lrss-audit-20261212/'+name}))};
  await writeFile(new URL('./browser.json',import.meta.url),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
  await page.evaluate(()=>window.__lrss.close());
}finally{await browser.close();await new Promise(r=>server.close(r));}
