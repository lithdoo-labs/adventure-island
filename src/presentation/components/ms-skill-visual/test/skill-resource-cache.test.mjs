import assert from "node:assert/strict";
import test from "node:test";
import { SkillResourceCache, validateSkillResources, SKILL_PRELOAD_LIMITS } from "../src/skill-resource-cache.mjs";
import { validateEffectData } from '../src/validate.mjs';
import { DecodedResourceOwner } from "../../ms-avatar/src/decoded-resource-owner.mjs";

const version = "sha256:" + "a".repeat(64);
const resource = (key, width = 2, height = 3) => ({ width, height,
  resource: { namespace: "resource.Skill", key: String(key), contentVersion: version } });
const resolved = () => ({ contentVersion: version, mime: "image/png", bytes: new Uint8Array([0]) });
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
function fixture(overrides = {}) {
  const images = [];
  const cache = new SkillResourceCache({ resource: overrides.read ?? (async () => resolved()) }, {
    decodeBitmap: overrides.decode ?? (async () => {
      const image = { width: 2, height: 3, closed: 0, close() { this.closed += 1; } };
      images.push(image); return image;
    }),
  });
  return { cache, images };
}

test('atlas slices share one decoded page, account at page size and cannot sample out of bounds',async()=>{
  const {cache,images} = fixture();
  const first={...resource('page',1,1),pageWidth:2,pageHeight:3,sourceX:0,sourceY:0,origin:[0,0],durationMs:50};
  const second={...first,sourceX:1,sourceY:1,height:2};
  const validate = frame=>validateEffectData({clip:{sourceFacing:'left',playback:{mode:'hold'},frames:[frame]}});
  validate(first); validate(second);
  assert.throws(()=>validate({...second,sourceY:2}));
  assert.throws(()=>validate({...first,sourceX:-1}));
  assert.throws(()=>validate({...first,pageWidth:undefined}));
  const lease=cache.createLease();
  lease.retain([first,second]);
  await lease.prepare();
  for(const frame of [first,second]){
    const entry=lease.acquire(frame);
    assert.equal(await entry.promise,images[0]);
    lease.unpin(entry);
  }
  assert.equal(cache.owner.stats().bytes,24);
  assert.equal(images.length,1);
  lease.close();
});

test("prepare more than 64 resources once; repeated bodies/effects reuse decoded images until the final owner leaves", async () => {
  const { cache, images } = fixture();
  const frames = Array.from({ length: 112 }, (_, i) => resource(i));
  const preparation = cache.createLease(); preparation.retain(frames);
  await preparation.prepare();
  assert.equal(cache.owner.stats().entries, 112);
  assert.equal(cache.owner.stats().loading, 0);
  assert.equal(cache.reads, 112); assert.equal(cache.decodes, 112);
  for (let cast = 0; cast < 3; cast++) {
    const body = cache.createLease(); body.retain(frames);
    for (const frame of frames) {
      const entry = body.acquire(frame);
      assert.ok(entry.bitmap, "first draw is already decoded"); body.unpin(entry);
    }
    body.close();
    assert.equal(images.filter((image) => image.closed).length, 0);
  }
  assert.equal(cache.reads, 112); assert.equal(cache.decodes, 112);
  preparation.close();
  assert.equal(cache.owner.cache.size, 0); assert.equal(cache.owner.stats().bytes, 0);
  assert.ok(images.every((image) => image.closed === 0), "unreferenced images stay warm");
  cache.service.configure({ idleTtlMs: 0 });
  assert.ok(images.every((image) => image.closed === 1));
});

test("background preparation admits only two reads at a time", async () => {
  const gate = deferred(); let active = 0, peak = 0;
  const { cache } = fixture({ read: async () => { active++; peak = Math.max(peak, active); await gate.promise; active--; return resolved(); } });
  const lease = cache.createLease(); lease.retain(Array.from({ length: 12 }, (_, i) => resource(i)));
  const pending = lease.prepare();
  await new Promise((r) => setImmediate(r));
  assert.equal(active, SKILL_PRELOAD_LIMITS.concurrency);
  gate.resolve(); await pending; assert.equal(peak, 2); lease.close();
});

test("releasing a preparation owner preserves a live sprite's image and an in-flight paint pin", async () => {
  const { cache, images } = fixture(); const frame = resource("body");
  const prep = cache.createLease(); prep.retain([frame]); await prep.prepare();
  const body = cache.createLease(); body.retain([frame]); const entry = body.acquire(frame);
  prep.close(); assert.equal(images[0].closed, 0);
  body.close(); assert.equal(images[0].closed, 0);
  body.unpin(entry); assert.equal(images[0].closed, 0);
  cache.service.configure({ idleTtlMs: 0 });
  assert.equal(images[0].closed, 1);
  assert.equal(cache.owner.stats().pendingClose, 0);
});

test("cancellation during decode cannot publish or retain a late bitmap", async () => {
  const gate = deferred(), entered = deferred(); let closed = 0;
  const { cache } = fixture({ decode: async () => { entered.resolve(); await gate.promise; return { width: 2, height: 3, close() { closed++; } }; } });
  const lease = cache.createLease(); lease.retain([resource(1)]);
  const pending = lease.prepare(); const rejection = assert.rejects(pending, { name: "AbortError" });
  await entered.promise; lease.close(); gate.resolve(); await rejection;
  assert.equal(closed, 1); assert.equal(cache.owner.cache.size, 0); assert.equal(cache.owner.loadingCount, 0);
});

test("failed prefetch does not poison a subsequent visible request", async () => {
  let attempts = 0;
  const { cache } = fixture({ read: async () => { if (++attempts === 1) throw new Error("temporary read failure"); return resolved(); } });
  const lease = cache.createLease(), frame = resource(1); lease.retain([frame]);
  await assert.rejects(lease.prepare(), /temporary/);
  const entry = lease.acquire(frame); await entry.promise; assert.ok(entry.bitmap); lease.unpin(entry);
  assert.equal(attempts, 2); lease.close();
});

test("replacement invalidates an old preparation and drops resources outside all retained manifests", async () => {
  const gate = deferred(); const { cache } = fixture({ read: async () => { await gate.promise; return resolved(); } });
  const lease = cache.createLease(); lease.retain([resource(1)]);
  const old = lease.prepare(), rejection = assert.rejects(old, { name: "AbortError" });
  lease.retain([resource(2)]); const next = lease.prepare(); gate.resolve(); await rejection; await next;
  assert.equal(cache.owner.cache.size, 1);
  assert.ok([...cache.owner.cache.keys()][0].includes("\u00002\u0000")); lease.close();
});

test("count/byte reservations apply to the union of owners, and conflicts fail before loading", () => {
  const { cache } = fixture(); const first = cache.createLease(), second = cache.createLease();
  first.retain(Array.from({ length: 200 }, (_, i) => resource(i)));
  assert.throws(() => second.retain(Array.from({ length: 100 }, (_, i) => resource(i + 200))), /manifest/);
  assert.equal(second.frames.size, 0);
  assert.throws(() => second.retain([resource(0, 3, 3)]), /conflicting/);
  assert.throws(() => validateSkillResources({ resources: [resource("big", 4096, 4096)] }), /byte budget/);
  assert.equal(cache.reads, 0); first.close(); second.close();
});

test("separate resource clients never share bitmaps; Avatar retains its 64-entry default", async () => {
  const a = fixture(), b = fixture();
  const la = a.cache.createLease(), lb = b.cache.createLease();
  la.retain([resource(1)]); lb.retain([resource(1)]); await Promise.all([la.prepare(), lb.prepare()]);
  assert.notEqual(a.images[0], b.images[0]); la.close(); assert.equal(b.images[0].closed, 0); lb.close();
  const avatar = new DecodedResourceOwner({ isConnected: () => true, readResource: async () => resolved(), covers: () => true });
  assert.equal(avatar.stats().maxEntries, 64);
});

test('transient effects reuse admitted pages without rescanning the manifest, but keep full conflict and eviction checks', async () => {
  const {cache} = fixture();
  const manifest = cache.createLease({manifest: true});
  manifest.retain([resource(1), resource(2)]);
  await manifest.prepare();
  let scans = 0;
  const retained = cache._retained.bind(cache);
  cache._retained = (...args) => { scans++; return retained(...args); };
  const effect = cache.createLease();
  effect.retain([resource(1)]);
  effect.retain([resource(2)]);
  effect.close();
  assert.equal(scans, 0);
  assert.equal(cache.owner.stats().entries, 2);
  const another = cache.createLease();
  assert.throws(() => another.retain([resource(1, 4)]), /conflicting/);
  assert.equal(another.frames.size, 0);
  another.retain([resource(3)]);
  await another.prepare();
  assert.equal(cache.owner.stats().entries, 3);
  another.retain([resource(2)]);
  assert.equal(cache.owner.stats().entries, 2);
  manifest.close();
  assert.equal(cache.owner.stats().entries, 1);
  another.close();
  assert.equal(cache.owner.stats().entries, 0);
});

test('damage families follow manifest replacement and handoff while every glyph still matches its version and size',()=>{
  const {cache}=fixture();
  const owner=cache.createLease({manifest:true}), sprite=cache.createLease();
  const glyphs=Array.from({length:21},(_,i)=>({
    ...resource(i), resource:{namespace:'resource.Effect',contentVersion:version,
      key:'basic/NoRed'+(i===20?'0/Miss':Math.floor(i/10)+'/'+i%10)},
  }));
  const [first]=glyphs;
  owner.retain(glyphs);
  sprite.assertDamageManifest([first]);
  sprite.retain([first]);
  sprite.assertDamageManifest([first]);
  assert.throws(()=>sprite.assertDamageManifest([{...first,width:3}]),/outside/);
  const changed={...first,resource:{...first.resource,contentVersion:'sha256:'+'b'.repeat(64)}};
  assert.throws(()=>sprite.assertDamageManifest([changed]),/outside/);
  owner.retain(glyphs.slice(1));
  assert.throws(()=>sprite.assertDamageManifest([first]),/21 glyphs/);
  const handoff=cache.createLease({manifest:true});
  handoff.retain([changed]);
  sprite.assertDamageManifest([changed]);
  assert.throws(()=>sprite.assertDamageManifest([first]),/outside/);
  handoff.close();
  assert.throws(()=>sprite.assertDamageManifest([first]),/21 glyphs/);
  owner.close();
  sprite.close();
});
