/** Run against an isolated import_helios_reactor.py output. No network or served files. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {launchChromium} from '../../../../src/presentation/components/ms-field/test/harness.mjs';
import {validateFieldTree} from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import {readReactorTemplate} from '../../../../src/content/map/reactor.mjs';
import {reactorDrawable} from '../../../../src/presentation/projection/map-adapter/reactor.mjs';
import {avatarSortKey} from '../../../../src/content/map/depth.mjs';
import {projectAdventureMapFieldScene} from '../../systems/adventure-map/content-build/field-static-projection.mjs';

const [, , source, gameRoot = fileURLToPath(new URL('../../', import.meta.url))] = process.argv;
const record = JSON.parse(await readFile(join(source,'[struct]map.Reactor','reactor.2208004.json')));
const template = readReactorTemplate(record);
const pages = {};
for (const frame of template.sprites) {
  const bytes = await readFile(join(source,'[resource]Map',frame.key+'.png'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), frame.sha256);
  pages[frame.key] = bytes.toString('base64');
}
const browser = await launchChromium();
try {
  const page = await browser.newPage();
  await page.addScriptTag({path:fileURLToPath(new URL('../../../../src/presentation/components/ms-field/browser/ms-field.browser.js',import.meta.url))});
  for (const instance of template.instances) {
    const order = instance.mapId === '222020100' ? 24 : 2;
    const reactors = [reactorDrawable(template,instance,{sortKey:avatarSortKey(3,order)-1, sourceOrder:0, state:1})];
    const {root} = await projectAdventureMapFieldScene({gameRoot,mapId:instance.mapId,viewport:{width:1000,height:700},reactors});
    const checked = validateFieldTree(root);
    assert.ok(checked.ok,JSON.stringify(checked));
    const node = root.children.find(n=>n.tag==='ms-reactor');
    assert.equal(node.key,instance.key);
    const checks = await page.evaluate(async ({node,pages}) => {
      const door = document.createElement(node.tag);
      const reads = [];
      door.receiveRenderContext({resources:{async resource(db,ns,key,contentVersion){
        reads.push(key);
        return {contentVersion,mime:'image/png',bytes:Uint8Array.from(atob(pages[key]),c=>c.charCodeAt(0))};
      }}});
      for (const [k,v] of Object.entries(node.attrs)) door.setAttribute(k,v);
      door.receiveRenderData(node.data);
      document.body.append(door);
      const canvas = door.shadowRoot.querySelector('canvas');
      const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
      for (let i=0;i<200 && door.getRenderPreparation().state!=='ready';i++) await wait(10);
      if (door.getRenderPreparation().state!=='ready') throw new Error(JSON.stringify(door.getRenderPreparation()));
      const still = canvas.toDataURL();
      const observed = new Set();
      for (const frameIndex of [6,5,4,3,2,0,1,2,3,4,5,6]) {
        door.receiveRenderData({...node.data,frameIndex});
        observed.add(canvas.toDataURL());
      }
      await wait(650);
      const held = canvas.toDataURL()===still;
      door.remove();
      await wait(0);
      return {reads:reads.length,distinct:observed.size,held,released:door.getRenderPreparation().state==='pending'};
    },{node,pages});
    assert.equal(checks.reads,template.sprites.length);
    assert.ok(checks.distinct >= 5 && checks.held && checks.released,JSON.stringify(checks));
    console.log(instance.mapId,checks);
  }
} finally { await browser.close(); }
