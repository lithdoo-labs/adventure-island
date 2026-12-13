import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SKILL_PRELOAD_LIMITS } from '../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs';
import { RENDER_RESOURCE_DEFAULTS } from '../../../src/presentation/components/ms-field/src/render-resource-service.mjs';

const file=new URL('../design/references/M8.6-DR07-COSTS.json',import.meta.url);
const report=JSON.parse(await readFile(file));
const pairs=report.pairs.map(row=>Object.fromEntries(report.pairColumns.map((key,i)=>[key,row[i]])));
const maps=new Map(report.maps.map(map=>[map.mapId,map]));

test('every unordered map pair includes both owners and deduplicates only their images',()=>{
  assert.equal(maps.size,122);
  const ids=[...maps.keys()].sort();
  const expected=ids.flatMap((a,i)=>ids.slice(i).map(b=>a+'/'+b));
  assert.deepEqual(pairs.map(p=>p.a+'/'+p.b),expected);
  for(const pair of pairs){
    const a=maps.get(pair.a),b=maps.get(pair.b);
    for(const key of ['images','raw','rgba']){
      assert.ok(pair[key]>=Math.max(a.scene[key],b.scene[key]) && pair[key]<=a.scene[key]+b.scene[key]);
      if(a===b)assert.equal(pair[key],a.scene[key]);
    }
    assert.equal(pair.renderNodes,a.render.renderNodes+b.render.renderNodes);
    assert.equal(pair.dataBytes,a.render.dataBytes+b.render.dataBytes);
    for(const [i,ratio] of [1,2,4].entries()){
      for(const key of ['retained','preparation','scratch','canvases'])
        assert.equal(pair[key+ratio],a.canvas[i][key]+b.canvas[i][key]);
      assert.equal(Boolean(pair['rejected'+ratio]),Boolean(a.canvas[i].rejections.length||b.canvas[i].rejections.length));
    }
  }
});

test('all skill-cache overflows are listed once, with the failing lease and release/retry evidence',()=>{
  const cap=SKILL_PRELOAD_LIMITS.maxResources;
  const over=pairs.filter(p=>p.skillImages>cap);
  assert.deepEqual(report.issues.map(i=>i.mapId),over.map(p=>p.a+'/'+p.b));
  for(const [i,p] of over.entries()){
    const row=report.issues[i];
    assert.equal(row.actual,Math.max(row.activeFromA,row.activeFromB));
    assert.equal(row.excess,p.skillImages-cap);
    assert.equal(row.manifestExcess,Math.max(0,p.manifestImages-cap));
    assert.equal(row.rejectionAndRecovery,row.manifestExcess?'two-manifests':'with-source-ordinary-envelope');
  }
  assert.ok(pairs.every(p=>p.skillRGBA<=SKILL_PRELOAD_LIMITS.maxBytes && p.rgba<=RENDER_RESOURCE_DEFAULTS.maxDecodedBytes
    && p.raw<=RENDER_RESOURCE_DEFAULTS.maxRawBytes));
  assert.equal(report.manifestProbe.images,Math.max(...pairs.map(p=>p.manifestImages)));
  assert.equal(report.manifestProbe.rejected,true);
});

test('browser installation and cold, warm and released leases agree with measured payload and union',()=>{
  const {installation,browser,probe}=report;
  assert.equal(installation.conservativeInstallationBytes,installation.contentBytes+installation.gameEntryBytes+
    installation.launchManifestBytes+installation.executableBytes.reduce((n,e)=>n+e.bytes,0));
  assert.equal(browser.state,'complete');
  assert.equal(browser.maps,maps.size);
  assert.equal(browser.contentIndexEntries,installation.contentCount+1);
  assert.equal(browser.executables,installation.executableCount);
  const peak=pairs.find(p=>p.a===probe.maps[0]&&p.b===probe.maps[1]);
  assert.equal(probe.overlap.retainedRgba,peak.rgba);
  assert.equal(probe.overlap.decodes,peak.images);
  assert.equal(probe.hot.decodes,probe.overlap.decodes);
  assert.equal(probe.hot.reads,probe.overlap.reads);
  assert.equal(probe.released.refs,0);
  assert.equal(probe.released.retainedRgba,0);
});
