import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {canonical,setup,travel,ready} from './mob-pwa-shared.mjs';

test('DR-07 published owner-only handshake survives C/X/V, zero layout, Portal and cached return', {timeout:120000},async t=>{
  const {page,pageErrors}=await setup(t,{ids:['222010000','230040410'],keepHistory:false});
  const admission=()=>page.waitForFunction(()=>{const p=document.querySelector('ms-viewport-frame')?.diagnostics().presentation;return p?.accepted&&p.state==='ready';});
  await admission();
  const snapshot=()=>page.evaluate(()=>document.querySelector('ms-viewport-frame').diagnostics().presentation);
  const initial=await snapshot();assert.ok(initial.binding.requestId);assert.equal(initial.binding.sceneEpoch,0);
  await page.keyboard.press('KeyC');await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('data-render-state')==='ready');await page.waitForFunction(()=>!document.querySelector('ms-effect'));
  for(const [key,action] of [['KeyX','demolition'],['KeyV','snatch']]) {
    await page.keyboard.press(key);await page.waitForFunction(action=>document.querySelector('ms-morph')?.getAttribute('action')===action,action);
    await page.waitForFunction(()=>document.querySelector('ms-morph')?.getAttribute('action')==='stand',null,{timeout:15000});await page.waitForFunction(()=>!document.querySelector('ms-effect'));
  }
  await page.keyboard.press('KeyC');await page.waitForFunction(()=>document.querySelector('ms-avatar')?.getAttribute('data-render-state')==='ready');await page.waitForFunction(()=>!document.querySelector('ms-effect'));await admission();
  const skills=await snapshot();assert.equal(skills.binding.bindingId,initial.binding.bindingId);assert.equal(skills.connection,initial.connection);assert.ok(skills.attempt>=initial.attempt);
  await page.evaluate(()=>{const h=document.querySelector('ms-viewport-frame');h.style.width='0px';h.style.height='0px';});
  await page.waitForFunction(()=>document.querySelector('ms-viewport-frame').diagnostics().presentation.state==='loading');
  await page.evaluate(()=>{const h=document.querySelector('ms-viewport-frame');h.style.width='100%';h.style.height='100%';});await admission();const restored=await snapshot();assert.ok(restored.attempt>skills.attempt);
  await travel(page,2);await ready(page);await admission();const second=await snapshot();assert.equal(second.binding.sceneEpoch,1);assert.notEqual(second.binding.bindingId,initial.binding.bindingId);
  await travel(page,3);await ready(page);await admission();const returned=await snapshot();assert.equal(returned.binding.sceneEpoch,2);assert.notEqual(returned.binding.bindingId,second.binding.bindingId);
  assert.equal(returned.registry.active,1);assert.equal(await page.locator('ms-damage-number').count(),0);assert.deepEqual(pageErrors,[]);
  const directory=new URL('../dist/m83-evidence/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('scene-pwa.json',directory),JSON.stringify({scope:'Actual owner-only request/ack channel and retained bindings; live contact remains disabled',bundleId:canonical.bundleId,initial,skills,restored,second,returned,pageErrors},null,2)+'\n');
});
