import {PLAYER_WORLD_ITEM_KEY} from "../systems/adventure-map/avatar-locomotion.mjs";
import {contactContent,attackContentRecord} from "./contact-content-harness.mjs";
import {createContactRandom,drawContactAmount} from '../systems/adventure-map/contact-random.mjs';
import {validateFieldTree} from '../components/ms-field/src/validate.mjs';
import {applyProjectionPatches} from '../systems/adventure-map/render-node-patches.mjs';
import {seekClipPresentation} from '../components/ms-avatar/src/presentation-timing.mjs';
// Runtime contract tests for the Base → Adventure Map vertical slice
// (issue #62, T1–T3 of docs/implementation/
// 2026-11-06-base-adventure-map-actor-slice-draft.md §5).
//
// T1 — Base lifecycle: Frame params are forwarded verbatim, exactly ONE
//       Controls Producer RenderDomain exists while the child Frame is
//       active, and the producer is closed when the child completes, is
//       cancelled, fails, or throws. Base touches no other scope capability.
// T2 — Map actions: the REAL pinned createControlsConsumer +
//       createDirectionalControlsTracker drive the locomotion/facing mapping
//       (left/right walk + facing, up jump, down stand, release → stand with
//       facing kept, repeated states produce no extra updates) and the
//       Viewport-centered x/y projection on resize.
// T3 — Map failure/cancel: Content unavailability fails with a stable code,
//       Abort cancels, sync projection errors surface as
//       ADVENTURE_INPUT_PROJECTION_FAILED / ADVENTURE_VIEWPORT_PROJECTION_FAILED,
//       init errors map to ADVENTURE_MAP_INIT_FAILED — and every path releases
//       consumer, the Viewport subscription, and the RenderDomain.
//
// The subsystem sources are imported directly (they resolve their pinned
// framework deps through the root workspace); the Controls consumer and the
// directional tracker are the REAL pinned implementations — this file never
// re-implements the held-key state machine.

import assert from "node:assert/strict";
import test from "node:test";

import baseSubsystem from "../systems/base/subsystem.mjs";
import mapSubsystem from "../systems/adventure-map/subsystem.mjs";
import {
  FIELD_PLAN_KEY,
  FIELD_PLAN_NAMESPACE,
} from "../systems/adventure-map/field-plan-model.mjs";
import { FIELD_SCENE_ROOT_KEY } from "../systems/adventure-map/field-scene-runtime.mjs";
import { buildCanonicalAdventureFieldPlanContent } from "../scripts/pwa/read-adventure-field-plan.mjs";
import { fieldPlanContentKey } from "../systems/adventure-map/field-plan-keys.mjs";
import { fileURLToPath } from "node:url";

const repoRootPath = fileURLToPath(new URL("../", import.meta.url));

const canonicalFieldPlan = (await buildCanonicalAdventureFieldPlanContent({ gameRoot: repoRootPath })).plan;
const canonicalTargetFieldPlan = (await buildCanonicalAdventureFieldPlanContent({
  gameRoot: repoRootPath,
  mapId: "222000001",
})).plan;


function controlledBusinessClock(t) {
  let now=0,serial=0;const callbacks=new Map();
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setInterval',(callback,ms)=>{assert.equal(ms,4);callbacks.set(++serial,callback);return serial;});
  t.mock.method(globalThis,'clearInterval',id=>callbacks.delete(id));
  return { get timers(){return callbacks.size;}, advance(ms,batch=20){
    for(let rest=ms;rest>0;){const delta=Math.min(rest,batch);now+=delta;rest-=delta;
      for(const callback of callbacks.values())callback();}
  }};
}
function currentField(h) {
  let roots=h.domain().initialState.roots;
  for(const publication of h.domain().publications) roots=publication.state?.roots ?? applyProjectionPatches(roots,publication.update.nodes ?? []);
  return roots[0].children[0];
}
const outgoingNumbers = root => root.children.filter(n=>n.tag==='ms-damage-number' && n.data.glyphs[0].resource.key.includes('NoRed'));
const incomingNumbers = root => root.children.filter(n=>n.tag==='ms-damage-number' && n.data.glyphs[0].resource.key.includes('NoViolet'));
const targetEffects = root => root.children.filter(n=>n.key.startsWith('attack:'));
const firstMob = root => root.children.find(n=>n.children?.[0]?.tag==='ms-mob' && Number(n.attrs['world-x'])>=-712 && Number(n.attrs['world-x'])<=-668);
function contactMissSeed(t) {
  let seed=0;while(drawContactAmount(createContactRandom({id:'probe',seed})).amount!==0)seed++;
  t.mock.method(globalThis.crypto,'getRandomValues',array=>{array[0]=seed;array[1]=7;return array;});
}

test('M8.4 formal clock: loading rejects new casts; accepted X runs through loading/error, kills and retires',async t=>{
  const plan=await stationaryContactPlan(),clock=controlledBusinessClock(t);contactMissSeed(t);
  plan.fieldState.player.worldX=-740;
  const h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');assert.equal(clock.timers,1);
  pressDirection(h,'west',[]);pressDirection(h,'east',[]);
  assert.equal(currentField(h).children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0].attrs.action,'stand');
  const gate=openContactGate(h);pressDirection(h,'east',[]);gate();
  clock.advance(520);assert.equal(outgoingNumbers(currentField(h)).length,0);
  clock.advance(20);let root=currentField(h);assert.equal(outgoingNumbers(root).length,1);
  assert.equal(outgoingNumbers(root)[0].attrs['elapsed-ms'],'0');assert.equal(firstMob(root).children[0].attrs.action,'hit1');
  assert.equal(firstMob(root).children[0].attrs['elapsed-ms'],'0');assert.equal(targetEffects(root).length,2);
  const targetKey=firstMob(root).key, target=root=>root.children.find(n=>n.key===targetKey);
  gate.error();clock.advance(180);if(h.domain().closed)assert.fail(JSON.stringify(await h.outcome));assert.equal(outgoingNumbers(currentField(h)).length,2);
  clock.advance(160);gate();gate.ready();clock.advance(20);root=currentField(h);
  assert.equal(outgoingNumbers(root).length,3);assert.equal(target(root).children[0].attrs.action,'hit1');
  assert.equal(targetEffects(root).length,2,'three damage lines do not kill');
  assert.equal(incomingNumbers(root).length,0,'X empty body keeps its existing contact exclusion');
  const deadKey=target(root).key;
  clock.advance(900,160);assert.equal(target(currentField(h)).children[0].attrs.action,'hit1');
  // Formal body/reuse admission, not a test-only cast bypass. Keep the existing display gate closed to avoid contact movement.
  gate();clock.advance(2220,160);
  for(let cast=2;cast<=3;cast++) {
    gate.ready();pressDirection(h,'east',[]);gate();
    clock.advance(1780,160);assert.notEqual(target(currentField(h)).children[0].attrs.action,'die1');
    clock.advance(20);root=currentField(h);
    assert.equal(target(root).children[0].attrs.action,cast===3?'die1':'hit1');
    if(cast===3) {assert.equal(targetEffects(root).length,0);assert.equal(target(root).children[0].attrs['elapsed-ms'],'0');}
    else clock.advance(2220,160);
  }
  clock.advance(2000,160);root=currentField(h);
  assert.equal(root.children.some(n=>n.key===deadKey),false);assert.equal(outgoingNumbers(root).length,0);
  assert.equal(h.domain().closed,false);assert.equal(clock.timers,1);
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});assert.equal(clock.timers,0);
});

test('M8.4 formal clock: nonlethal attack and contact share ordered IDs, Morph cancellation keeps the number',async t=>{
  const plan=await stationaryContactPlan(),clock=controlledBusinessClock(t);contactMissSeed(t);
  plan.fieldState.player.worldX=-699;
  const h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);
  const gate=openContactGate(h);pressDirection(h,'north',[]);gate();clock.advance(260);gate.ready();clock.advance(20);
  let root=currentField(h);if(h.domain().closed)assert.fail(JSON.stringify(await h.outcome));
  assert.equal(outgoingNumbers(root).length,3);assert.equal(incomingNumbers(root).length,1);
  assert.equal(outgoingNumbers(root)[0].data.presentation.eventId,'0:1');
  assert.equal(incomingNumbers(root)[0].data.presentation.eventId,'0:4');
  assert.equal(outgoingNumbers(root)[0].attrs['elapsed-ms'],'0');
  gate();clock.advance(740);pressDirection(h,'west',[]);root=currentField(h);
  assert.equal(root.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0].tag,'ms-avatar');
  assert.equal(targetEffects(root).length,0);assert.equal(outgoingNumbers(root).length,3);
  clock.advance(500);assert.equal(outgoingNumbers(currentField(h)).length,0);
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
});

test('M8.4 formal clock: the third V hit kills an overlapping contact candidate before incoming settlement',async t=>{
  const plan=await stationaryContactPlan();plan.fieldState.player.worldX=-699;
  const clock=controlledBusinessClock(t);contactMissSeed(t);
  const h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);
  for(let cast=0;cast<3;cast++) {
    if(cast)gate.ready();pressDirection(h,'north',[]);gate();
    clock.advance(260);if(cast===2)gate.ready();clock.advance(20);
    const root=currentField(h);assert.equal(firstMob(root).children[0].attrs.action,cast===2?'die1':'hit1');
    assert.equal(incomingNumbers(root).length,0);
    if(cast<2)clock.advance(1220,160);
  }
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
});

test('M8.4 formal clock: same-map busy rejection preserves feedback; successful publication clears it without rebuilding mobs',async t=>{
  const plan=await stationaryContactPlan();plan.fieldState.player.worldX=-699;
  const clock=controlledBusinessClock(t),h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'north',[]);gate();
  clock.advance(280);const before=currentField(h),mobKeys=before.children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>n.key);
  assert.equal(outgoingNumbers(before).length,3);pressDirection(h,'up',[]);
  assert.deepEqual(outgoingNumbers(currentField(h)),outgoingNumbers(before));assert.equal(targetEffects(currentField(h)).length,6);
  clock.advance(720,160);pressDirection(h,'up',[]);const after=currentField(h);
  assert.equal(outgoingNumbers(after).length,0);assert.equal(targetEffects(after).length,0);
  assert.equal(after.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).attrs['world-x'],'-680');
  assert.deepEqual(after.children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>n.key),mobKeys);
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
});

test('M8.4 formal clock: failed same-map publication retains the last published outgoing number and source scene',async t=>{
  const plan=await stationaryContactPlan();plan.fieldState.player.worldX=-699;
  const clock=controlledBusinessClock(t),h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'north',[]);gate();
  clock.advance(1000,160);const before=currentField(h);assert.equal(outgoingNumbers(before).length,3);
  h.domain().replace=()=>{throw Error('M84 same-map publication rejected');};pressDirection(h,'up',[]);
  assert.equal((await h.outcome).type,'failed');assert.deepEqual(currentField(h),before);
});

test('M8.4 formal clock: 16 business ticks in two capped drains equal sixteen single-tick drains',async t=>{
  const plan=await stationaryContactPlan();plan.fieldState.player.worldX=-740;
  const clock=controlledBusinessClock(t),roots=[];
  for(const batch of [20,160]) {
    const h=startMapFrame({content:createContentHarness({fieldPlan:plan})});t.after(()=>h.frame.abort());
    await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'east',[]);gate();
    clock.advance(500);clock.advance(320,batch);roots.push(currentField(h));
    h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
  }
  assert.deepEqual(roots[0],roots[1]);
});

test('M8.4 formal Portal: preparation preserves the advancing source; commit caches its latest hit/count/RNG and return has fresh keys',async t=>{
  const a=await stationaryContactPlan(),[,b]=await mobTravelPlans();a.fieldState.player.worldX=-740;
  a.portalLogicalIndex={formatVersion:1,mapId:a.mapId,entries:[{sourceOrder:0,name:'test',type:3,x:-740,y:-255,
    targetMap:Number(b.mapId),targetName:'test',enabled:true}]};
  b.portalLogicalIndex.entries[0].targetMap=Number(a.mapId);
  let releaseTarget;const content=createContentHarness({fieldPlan:a,targetFieldPlan:b}),record=content.record,group=content.group;
  content.record=async (...args)=>args[2]===fieldPlanContentKey(b.mapId)
    ? new Promise(resolve=>{releaseTarget=()=>resolve({value:b});})
    : args[2]===fieldPlanContentKey(a.mapId)?{value:a}:record(...args);
  content.group=async (...args)=>{const r=await group(...args);return args[1]==='group.skill.Level'
    ?{rows:r.rows.map(row=>({...row,properties:{...row.properties,time:0.74}}))}:r;};
  const clock=controlledBusinessClock(t),h=startMapFrame({content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'east',[]);gate();
  clock.advance(740,160);assert.equal(outgoingNumbers(currentField(h)).length,2);
  const original=firstMob(currentField(h));pressDirection(h,'up',[]);await waitFor(()=>releaseTarget,'deferred target');
  gate.ready();pressDirection(h,'west',[]);pressDirection(h,'east',[]);
  assert.equal(currentField(h).children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0].attrs.action,'stand','preparing drops new attack');
  gate();clock.advance(200,160);const source=currentField(h),sourceMob=firstMob(source);
  assert.equal(source.data.mapId,a.mapId);assert.equal(outgoingNumbers(source).length,2);
  assert.equal(sourceMob.children[0].attrs['elapsed-ms'],'220');
  releaseTarget();await waitFor(()=>currentField(h).data.mapId===b.mapId,'cross-map publication');
  assert.equal(outgoingNumbers(currentField(h)).length,0);assert.equal(targetEffects(currentField(h)).length,0);
  pressDirection(h,'up',[]);await waitFor(()=>currentField(h).data.mapId===a.mapId,'cached return');
  const returned=firstMob(currentField(h));
  const returnedTarget=()=>currentField(h).children.find(n=>n.key===returned.key);assert.notEqual(returned.key,original.key);
  assert.equal(returned.children[0].attrs.action,'hit1');assert.equal(returned.children[0].attrs['elapsed-ms'],'220');
  assert.equal(returned.attrs['world-x'],sourceMob.attrs['world-x']);
  assert.equal(outgoingNumbers(currentField(h)).length,0);
  pressDirection(h,'west',[]);const nextGate=openContactGate(h);pressDirection(h,'east',[]);nextGate();clock.advance(540,160);
  assert.equal(returnedTarget().children[0].attrs.action,'hit1','two damage nodes in the cancelled source cast count as one skill');
  assert.equal(outgoingNumbers(currentField(h)).length,1);
  const returnedNumber=outgoingNumbers(currentField(h))[0];
  assert.equal(returnedNumber.data.presentation.eventId,'2:3','the shared sequence is not reset by map travel');
  assert.equal(returnedNumber.data.glyphs.map(g=>g.resource.key.split('/').at(-1)).join(''),'131','the cached RNG resumes at its third draw');
  clock.advance(200,160);assert.equal(returnedTarget().children[0].attrs.action,'hit1');
  clock.advance(3280,160);pressDirection(h,'west',[]);nextGate.ready();pressDirection(h,'east',[]);nextGate();clock.advance(720,160);
  assert.notEqual(returnedTarget().children[0].attrs.action,'die1');
  clock.advance(20);assert.equal(returnedTarget().children[0].attrs.action,'die1','third positive cast settles on Morph cancellation');
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
});

test('M8.4 formal Portal: failed target preparation keeps source damage and numbers; abort ignores a late successful target',async t=>{
  const a=await stationaryContactPlan(),[,b]=await mobTravelPlans();a.fieldState.player.worldX=-699;
  a.portalLogicalIndex={formatVersion:1,mapId:a.mapId,entries:[{sourceOrder:0,name:'test',type:3,x:-699,y:-255,
    targetMap:Number(b.mapId),targetName:'test',enabled:true}]};
  let finish;const content=createContentHarness({fieldPlan:a}),record=content.record;
  content.record=async (...args)=>args[2]===fieldPlanContentKey(b.mapId)?new Promise(resolve=>{finish=resolve;}):record(...args);
  const clock=controlledBusinessClock(t),h=startMapFrame({content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M84 scene');pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'north',[]);gate();
  clock.advance(1000,160);pressDirection(h,'up',[]);await waitFor(()=>finish,'deferred target');clock.advance(100);
  const before=currentField(h);finish({value:{...b,mobPlan:undefined}});await settle();await settle();
  assert.equal(h.domain().closed,false);assert.deepEqual(currentField(h),before);assert.equal(outgoingNumbers(before).length,3);
  finish=null;pressDirection(h,'up',[]);await waitFor(()=>finish,'second target');
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});const publications=h.domain().publications.length;
  finish({value:b});await settle();assert.equal(h.domain().publications.length,publications);
});

test('M8.4 formal clock: Morph deadline wins an X hit-node tie without a roll or target feedback',async t=>{
  const plan=await stationaryContactPlan(),clock=controlledBusinessClock(t);
  const content=createContentHarness({fieldPlan:plan}),group=content.group;
  content.group=async (...args)=>{const result=await group(...args);return args[1]==='group.skill.Level'
    ? {rows:result.rows.map(row=>({...row,properties:{...row.properties,time:0.54}}))}:result;};
  const h=startMapFrame({content});t.after(()=>h.frame.abort());await waitFor(()=>h.domain(),'M84 scene');
  pressDirection(h,'west',[]);const gate=openContactGate(h);pressDirection(h,'east',[]);gate();
  clock.advance(540,160);const root=currentField(h);
  assert.equal(outgoingNumbers(root).length,0);assert.equal(targetEffects(root).length,0);
  assert.equal(firstMob(root).children[0].attrs.action,'stand');
  assert.equal(root.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0].tag,'ms-avatar');
  clock.advance(1600,160);assert.equal(outgoingNumbers(currentField(h)).length,0);
  h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
});
// --- Shared fakes -----------------------------------------------------------

function createDomainHarness({ failOnAttr = null, failReplace = false } = {}) {
  const domains = [];
  const createRenderDomain = (state) => {
    const keys=nodes=>new Set(nodes.flatMap(n=>[n.key,...keys(n.children ?? [])]));
    let liveKeys=keys(state.roots);const consumed=new Set();
    const domain = {
      initialState: state,
      updates: [],
      replacements: [],
      publications: [],
      closed: false,
      update(update) {
        if (domain.closed) throw new Error("update after close");
        const set = update.nodes?.[0]?.attrs?.set ?? {};
        if (failOnAttr !== null && Object.hasOwn(set, failOnAttr)) {
          throw new Error(`projection failed while setting ${failOnAttr}`);
        }
        domain.updates.push(update);
        domain.publications.push({ update });
      },
      replace(state) {
        if (domain.closed) throw new Error("replace after close");
        if (failReplace) throw new Error("replace rejected");
        const nextKeys=keys(state.roots);
        for(const key of nextKeys)assert.ok(liveKeys.has(key)||!consumed.has(key),`consumed Render key reintroduced: ${key}`);
        for(const key of liveKeys)if(!nextKeys.has(key))consumed.add(key);
        liveKeys=nextKeys;
        domain.replacements.push(state);
        domain.publications.push({ state });
      },
      emit() {},
      close() { domain.closed = true; },
    };
    domains.push(domain);
    return domain;
  };
  return { domains, createRenderDomain };
}

function createViewportHarness(initial = { width: 800, height: 600 }) {
  const listeners = new Set();
  const unsubscribed = [];
  const viewport = {
    current: initial,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        unsubscribed.push(true);
      };
    },
  };
  return {
    viewport,
    notify(value) {
      viewport.current = value;
      for (const listener of [...listeners]) listener(value);
    },
    get listenerCount() { return listeners.size; },
    get unsubscribeCount() { return unsubscribed.length; },
  };
}

/** Fake PresentationEventClient wired to the REAL pinned Controls consumer. */
function createPresentationEventsHarness() {
  const listeners = [];
  const client = {
    createListener({ channels }) {
      const handlers = new Map();
      const listener = {
        channels: [...channels],
        handlers,
        closed: false,
        on(channel, handler) {
          handlers.set(channel, handler);
          return () => handlers.delete(channel);
        },
        setChannels(next) { listener.channels = [...next]; },
        close() {
          listener.closed = true;
          handlers.clear();
        },
      };
      listeners.push(listener);
      return listener;
    },
  };
  return {
    client,
    listeners,
    /** Dispatch one Presentation Event the way the projector would. */
    dispatch(channel, name, data) {
      for (const listener of listeners) {
        if (listener.closed) continue;
        const handler = listener.handlers.get(channel);
        if (typeof handler === "function") handler({ channel, name, data, source: {} });
      }
    },
  };
}

function createContentHarness({
  recordError = null,
  fieldPlan = canonicalFieldPlan,
  targetFieldPlan = canonicalTargetFieldPlan,
} = {}) {
  const calls = [];
  const content = {
    calls,
    async record(databasePath, namespace, key, options) {
      calls.push({ databasePath, namespace, key, options });
      if (databasePath !== "adventure") throw new Error(`unexpected database ${databasePath}`);
      if (recordError !== null) throw recordError;
      if (attackContentRecord(namespace,key)) return attackContentRecord(namespace,key);
      if (namespace === FIELD_PLAN_NAMESPACE && key === FIELD_PLAN_KEY) {
        return Object.freeze({ value: fieldPlan });
      }
      if (namespace === FIELD_PLAN_NAMESPACE && key === fieldPlanContentKey(targetFieldPlan.mapId)) {
        return Object.freeze({ value: targetFieldPlan });
      }
      throw new Error(`unexpected content record ${namespace}/${key}`);
    },
    ...contactContent,
  };
  return content;
}

function createFrame({ params = null } = {}) {
  const controller = new AbortController();
  return {
    id: "test-frame",
    params,
    signal: controller.signal,
    abort: () => controller.abort(),
    call: async () => { throw new Error("unexpected frame.call"); },
  };
}

function denyScopeExtra(capabilities) {
  const used = [];
  const deny = (capability) => () => {
    used.push(capability);
    throw new Error(`unexpected scope capability use: ${capability}`);
  };
  return {
    used,
    scope: Object.freeze({
      signal: new AbortController().signal,
      state: Object.freeze({ read: deny("state"), subscribe: deny("state") }),
      events: Object.freeze({ publish: deny("events"), subscribe: deny("events") }),
      content: Object.freeze({ record: deny("content.record"), group: deny("content.group"), resource: deny("content.resource") }),
      viewport: Object.freeze({ current: null, subscribe: deny("viewport.subscribe") }),
      presentationEvents: Object.freeze({ createListener: deny("presentationEvents.createListener") }),
      ...capabilities,
    }),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
const waitForBusinessTicks = () => new Promise((resolve) => setTimeout(resolve, 50));
async function waitFor(check, label, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(`timed out waiting for ${label}`);
}

function fieldPlanAtPortal(plan = canonicalFieldPlan) {
  return Object.freeze({
    ...plan,
    fieldState: Object.freeze({
      ...plan.fieldState,
      player: Object.freeze({
        ...plan.fieldState.player,
        worldX: -508,
        // Keep the seeded player airborne so initial support snapping does not
        // move the feet to the lower y=333 platform outside the trigger box.
        worldY: 194,
      }),
    }),
  });
}

function fieldPlanAtRopeEntry(plan = canonicalTargetFieldPlan) {
  return Object.freeze({
    ...plan,
    fieldState: Object.freeze({
      ...plan.fieldState,
      player: Object.freeze({
        ...plan.fieldState.player,
        worldX: -51,
        worldY: 514,
        locomotion: "stand",
      }),
    }),
  });
}

function fieldPlanAtRopeExit(plan = canonicalTargetFieldPlan) {
  return Object.freeze({
    ...plan,
    fieldState: Object.freeze({
      ...plan.fieldState,
      player: Object.freeze({
        ...plan.fieldState.player,
        worldX: -51,
        worldY: -450,
        locomotion: "climb",
      }),
    }),
  });
}

function contentReadError(code) {
  const error = new Error(code);
  error.name = "ContentReadError";
  error.code = code;
  return error;
}

// ---------------------------------------------------------------------------
// T1 — Base lifecycle
// ---------------------------------------------------------------------------

test("T1: Base forwards params verbatim through exactly one Controls Producer and closes it on child completion", async () => {
  const domains = [];
  const guard = denyScopeExtra({
    createRenderDomain: (state) => {
      domains.push({ state, closed: false });
      return { update() {}, replace() {}, emit() {}, close() { domains.at(-1).closed = true; } };
    },
  });
  const observed = [];
  const params = { stage: 1, note: "forward-me" };
  const frame = createFrame({ params });
  frame.call = async (subsystem, forwarded) => {
    observed.push({ subsystem, forwarded });
    assert.equal(domains.length, 1, "exactly one Controls Producer while the child Frame is active");
    assert.equal(domains[0].closed, false, "the producer stays open while the child Frame is active");
    return Object.freeze({ type: "completed", value: { ok: true } });
  };

  const outcome = await baseSubsystem(guard.scope).frame(frame);

  assert.deepEqual(observed, [{ subsystem: "adventure-map", forwarded: params }], "params must be forwarded verbatim");
  assert.equal(observed[0].forwarded, params, "the params OBJECT is forwarded, not a copy");
  assert.deepEqual(outcome, { type: "completed", value: { ok: true } });
  assert.equal(domains.length, 1, "Base never creates a second Producer");
  assert.equal(domains[0].closed, true, "the Producer is closed after the child completes");
  assert.deepEqual(guard.used, [], "Base touches no scope capability besides createRenderDomain/frame.call");
  assert.deepEqual(
    domains[0].state,
    {
      zIndex: 0,
      roots: [{
        key: "game-controls-input",
        tag: "game-controls-input",
        attrs: {},
        data: {},
        children: [],
      }],
    },
    "the single root is the unified Controls component at zIndex 0",
  );
});

test("T1: Base closes the Controls Producer when the child is cancelled, fails, or throws", async () => {
  for (const [label, childOutcome, expectRejection] of [
    ["cancelled", Object.freeze({ type: "cancelled" }), false],
    ["failed", Object.freeze({ type: "failed", error: { code: "CHILD_FAILED" } }), false],
    ["thrown", null, true],
  ]) {
    const domains = [];
    const guard = denyScopeExtra({
      createRenderDomain: (state) => {
        domains.push({ state, closed: false });
        return { update() {}, replace() {}, emit() {}, close() { domains.at(-1).closed = true; } };
      },
    });
    const frame = createFrame();
    frame.call = async () => {
      if (expectRejection) throw new Error("child exploded");
      return childOutcome;
    };
    const definition = baseSubsystem(guard.scope);
    if (expectRejection) {
      await assert.rejects(() => definition.frame(frame), /child exploded/, `${label}: the child error propagates`);
    } else {
      assert.deepEqual(await definition.frame(frame), childOutcome, `${label}: the child outcome is returned as-is`);
    }
    assert.equal(domains.length, 1, `${label}: still exactly one Producer`);
    assert.equal(domains[0].closed, true, `${label}: the Producer is closed in the finally block`);
  }
});

test("T1: each new Base Frame activation owns a fresh single Producer", async () => {
  const created = [];
  const guard = denyScopeExtra({
    createRenderDomain: (state) => {
      const domain = { state, closed: false, update() {}, replace() {}, emit() {}, close() { domain.closed = true; } };
      created.push(domain);
      return domain;
    },
  });
  const definition = baseSubsystem(guard.scope);
  for (let index = 0; index < 2; index += 1) {
    const frame = createFrame({ params: index });
    frame.call = async () => Object.freeze({ type: "completed", value: index });
    assert.deepEqual(await definition.frame(frame), { type: "completed", value: index });
  }
  assert.equal(created.length, 2, "one Producer per Frame activation");
  assert.ok(created.every((domain) => domain.closed), "every Producer is closed");
});

// ---------------------------------------------------------------------------
// T2 — Adventure Map static Field scene and camera projection
// ---------------------------------------------------------------------------

function createSessionEventHarness() {
  const listeners = [];
  return {
    listeners,
    client: Object.freeze({
      publish() {},
      subscribe(channels, listener) {
        const entry = { channels: [...channels], listener, closed: false };
        listeners.push(entry);
        return {
          close() { entry.closed = true; },
          closed: Promise.resolve({ reason: "closed" }),
        };
      },
    }),
    dispatch(channel, type, payload) {
      for (const entry of listeners) {
        if (entry.closed || !entry.channels.includes(channel)) continue;
        entry.listener({ channel, type, payload, source: { subsystemKey: "adventure-map" } });
      }
    },
  };
}

function startMapFrame({ content, viewport, events, sessionEvents, domains, failOnAttr, params } = {}) {
  const domainHarness = domains ?? createDomainHarness({ failOnAttr });
  const viewportHarness = viewport ?? createViewportHarness();
  const eventsHarness = events ?? createPresentationEventsHarness();
  const sessionHarness = sessionEvents ?? createSessionEventHarness();
  const contentHarness = content ?? createContentHarness();
  const frame = createFrame();
  if (params !== undefined) frame.params = params;
  const scope = Object.freeze({
    signal: new AbortController().signal,
    state: Object.freeze({ read() { throw new Error("no state"); }, subscribe() { throw new Error("no state"); } }),
    events: sessionHarness.client,
    content: contentHarness,
    viewport: viewportHarness.viewport,
    presentationEvents: eventsHarness.client,
    createRenderDomain: domainHarness.createRenderDomain,
  });
  return {
    frame,
    outcome: mapSubsystem(scope).frame(frame),
    domains: domainHarness.domains,
    domain: () => domainHarness.domains.find((domain) => domain.initialState.roots[0].tag === "ms-viewport-frame"),
    viewportHarness,
    eventsHarness,
    sessionHarness,
    contentHarness,
  };
}

/** Press a direction through the REAL consumer: fresh state + down event. */
function pressDirection(harness, button, held) {
  harness.eventsHarness.dispatch("controls.state", "input.state", { down: held ?? [button] });
  harness.eventsHarness.dispatch("controls.event", "input.event", { action: "down", button, repeat: false });
}

function openContactGate(h) {
  const binding=(h.domain().replacements.at(-1) ?? h.domain().initialState).roots[0].data.presentation;
  const send=(type,data)=>h.sessionHarness.dispatch('adventure.scene',type,{domainId:'field',targetKey:'viewport:frame',data});
  send('scene.presentation.request',{...binding,requestId:'runtime-test'});
  const acknowledged=h.domain().updates.flatMap(u=>u.nodes).filter(n=>n.data?.set?.presentation).at(-1)?.data.set.presentation;
  assert.ok(acknowledged?.requestId);
  const status={...acknowledged,connection:1,attempt:0,sequence:1,state:'loading'};
  send('scene.presentation',status);send('scene.presentation',{...status,sequence:2,state:'ready'});
  let sequence=2,attempt=0;
  const close=()=>send('scene.presentation',{...status,attempt:++attempt,sequence:++sequence,state:'loading'});
  close.ready=()=>send('scene.presentation',{...status,attempt,sequence:++sequence,state:'ready'});
  close.error=()=>send('scene.presentation',{...status,attempt,sequence:++sequence,state:'error'});
  return close;
}

async function stationaryContactPlan() {
  const {buildCanonicalAdventureMapSimulationPlanContent:buildMob}=await import('../scripts/pwa/read-adventure-map-simulation-plan.mjs');
  const {plan:mobPlan}=await buildMob({mapId:'200030000'});
  const {plan}=await buildCanonicalAdventureFieldPlanContent({mapId:'200030000',mobPlan});
  return {...plan,fieldState:{...plan.fieldState,player:{...plan.fieldState.player,worldX:-690,worldY:-265,layer:3,zM:15}},
    portalLogicalIndex:{formatVersion:1,mapId:plan.mapId,entries:[
      {sourceOrder:0,name:'contact',type:1,x:-690,y:-255,targetMap:200030000,targetName:'arrival',enabled:true},
      {sourceOrder:1,name:'arrival',type:3,x:-680,y:-255,targetMap:200030000,targetName:'contact',enabled:false},
    ]}};
}

test('M8.3 live handshake admits one real contact; loading still ages and retires the published number',async t=>{
  let seed=0;while(drawContactAmount(createContactRandom({id:'probe',seed})).amount!==200)seed++;
  t.mock.method(globalThis.crypto,'getRandomValues',array=>{array[0]=seed;array[1]=7;return array;});
  const plan=await stationaryContactPlan(),h=startMapFrame({content:createContentHarness({fieldPlan:plan,targetFieldPlan:plan})});
  t.after(()=>h.frame.abort());await waitFor(()=>h.domain(),'contact scene');
  const replace=h.domain().replace;
  h.domain().replace=tree=>{const result=validateFieldTree(tree.roots[0].children[0]);assert.equal(result.ok,true,JSON.stringify(result));replace(tree);};
  await waitForBusinessTicks();assert.equal(h.domain().replacements.length,0,'no trusted ready, no hit');
  const closeGate=openContactGate(h);
  await waitFor(()=>h.domain().replacements.some(r=>r.roots[0].children[0].children.some(n=>n.tag==='ms-damage-number')),'real contact');
  const hit=h.domain().replacements.at(-1).roots[0].children[0];
  const number=hit.children.find(n=>n.tag==='ms-damage-number');
  assert.equal(number.data.glyphs.length,3);assert.ok(Number(number.attrs['elapsed-ms'])>=20);
  const hurtBody=hit.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0];
  assert.equal(hurtBody.attrs.expression,'hit');assert.equal(hurtBody.attrs.action,'jump');
  assert.equal(hurtBody.attrs['elapsed-ms'],number.attrs['elapsed-ms'],'impulse begins the new locomotion clock in this tick');
  const anchor={x:number.attrs['world-x'],y:number.attrs['world-y']};closeGate();
  await waitFor(()=>h.domain().replacements.at(-1).roots[0].children[0].children.every(n=>n.tag!=='ms-damage-number'),'number retirement while loading',2000);
  assert.equal(h.domain().replacements.filter(r=>r.roots[0].children[0].children.some(n=>n.tag==='ms-damage-number')).length,1);
  const numberPatches=h.domain().updates.flatMap(u=>u.nodes).filter(n=>n.key===number.key);
  assert.ok(numberPatches.some(n=>Number(n.attrs.set['elapsed-ms'])>20));
  assert.ok(numberPatches.every(n=>!('world-x' in n.attrs.set)&&!('world-y' in n.attrs.set)));
  assert.ok(Number(anchor.y)<-265);h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
  assert.ok(h.sessionHarness.listeners.every(l=>l.closed));
});

test('M8.3 same-map publication clears numbers only on success and carries remaining hit feedback',async t=>{
  let seed=0;while(drawContactAmount(createContactRandom({id:'probe',seed})).amount!==200)seed++;
  t.mock.method(globalThis.crypto,'getRandomValues',array=>{array[0]=seed;array[1]=7;return array;});
  const plan=await stationaryContactPlan();
  for(const fail of [false,true]) {
    const h=startMapFrame({content:createContentHarness({fieldPlan:plan,targetFieldPlan:plan})});t.after(()=>h.frame.abort());
    await waitFor(()=>h.domain(),'contact scene');const closeGate=openContactGate(h);
    await waitFor(()=>h.domain().replacements.length,'contact');closeGate();
    const hit=h.domain().replacements.at(-1),number=hit.roots[0].children[0].children.find(n=>n.tag==='ms-damage-number');assert.ok(number);
    if(fail)h.domain().replace=()=>{throw Error('same-map publication failed');};
    pressDirection(h,'up',['up']);
    if(fail) {
      const result=await h.outcome;assert.equal(result.type,'failed');assert.match(result.error.message,/same-map publication failed/);
      assert.equal(h.domain().replacements.at(-1),hit);
    } else {
      const arrived=h.domain().replacements.at(-1).roots[0].children[0];
      assert.ok(arrived.children.every(n=>n.tag!=='ms-damage-number'));
      assert.equal(arrived.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).children[0].attrs.expression,'hit');
      h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
    }
  }
});

test("a missing viewport sample still opens the map scene", async (t) => {
  const harness = startMapFrame({ viewport: createViewportHarness(null) });
  t.after(() => harness.frame.abort());
  await settle();

  assert.equal(harness.domains.length, 2, "map startup must not abort before the first viewport sample");
  const scene = harness.domain().initialState.roots[0].children[0];
  assert.equal(scene.tag, "ms-scene-view");
  assert.match(scene.attrs["camera-x"], /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/);
  assert.match(scene.attrs["camera-y"], /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/);
  assert.equal(scene.attrs.visible, "true");

  harness.viewportHarness.notify({ width: 800, height: 600 });
  await settle();
  const camera = [...harness.domain().updates]
    .reverse()
    .flatMap((update) => update.nodes ?? [])
    .find((node) => node.key === FIELD_SCENE_ROOT_KEY);
  assert.equal(camera?.attrs?.set?.["camera-x"], "-492");
  assert.equal(camera?.attrs?.set?.["camera-y"], "-107");
});

test("skill preparation is published before the first cast and stays outside moving scene replacements", async (t) => {
  const { buildCanonicalAdventureSkillContent } = await import("../scripts/pwa/read-adventure-skill-content.mjs");
  const { entries } = await buildCanonicalAdventureSkillContent();
  const content = createContentHarness();
  Object.assign(content,contactContent);
  const harness = startMapFrame({ content });
  t.after(() => harness.frame.abort());
  await waitFor(() => harness.domains.length === 2, "skill resource domain");
  const preparation = harness.domains[0];
  assert.equal(preparation.initialState.roots[0].tag, "ms-skill-resources");
  assert.ok(preparation.initialState.roots[0].data.resources.length > 64);
  pressDirection(harness, "west", []);
  assert.ok(harness.domain().replacements.length > 0, "C changes the scene body");
  assert.equal(preparation.replacements.length, 0);
  assert.equal(preparation.updates.length, 0);
  harness.frame.abort(); await harness.outcome;
  assert.equal(preparation.closed, true);
  assert.equal(harness.domain().closed, true);
});

test("T2: the Map projects the static Field scene and reprojects camera on resize", async (t) => {
  const harness = startMapFrame();
  t.after(() => harness.frame.abort());
  const outcome = harness.outcome;
  await settle();

  assert.equal(harness.domains.length, 2);
  const frameRoot = harness.domain().initialState.roots[0];
  assert.equal(frameRoot.tag, "ms-viewport-frame");
  assert.equal(frameRoot.key, "viewport:frame");
  const root = frameRoot.children[0];
  assert.equal(root.key, FIELD_SCENE_ROOT_KEY);
  assert.equal(root.tag, "ms-scene-view");
  assert.equal(root.attrs["camera-x"], "-492");
  assert.equal(root.attrs["camera-y"], "-107");
  assert.ok(root.children.length > 200, "the Field root carries the full map Paint Unit tree");
  const initialPlayer = root.children.find((child) => child.key === "player:adventure");
  const playerIndex = root.children.findIndex((child) => child.key === "player:adventure");
  assert.ok(initialPlayer);
  assert.equal(initialPlayer.attrs["world-y"], "243", "the first snapshot uses authoritative ground contact");
  assert.equal(playerIndex, 154, "spawn stays between the same paint units");
  assert.equal(initialPlayer.attrs["stack-rank"], "771", "stable rank for that foothold slot");
  assert.equal(harness.eventsHarness.listeners.length, 1, "exactly one Controls consumer listener");
  assert.deepEqual(harness.eventsHarness.listeners[0].channels, ["controls.state", "controls.event"]);

  const attrsOfUpdate = (index) => {
    const update = index === -1 ? harness.domain().updates.at(-1) : harness.domain().updates[index];
    return update?.nodes?.[0]?.attrs?.set ?? {};
  };
  const latestAttrsFor = (key) => [...harness.domain().updates]
    .reverse()
    .flatMap((update) => update.nodes ?? [])
    .find((node) => node.key === key)?.attrs?.set ?? {};

  const updatesBeforeInput = harness.domain().updates.length;
  pressDirection(harness, "left");
  assert.equal(
    harness.domain().updates.length,
    updatesBeforeInput,
    "Controls callbacks update intent but never advance the business simulation",
  );
  await waitForBusinessTicks();
  assert.ok(
    harness.domain().updates.length > updatesBeforeInput,
    "the fixed business clock projects locomotion/facing from authoritative Movement",
  );
  const avatarUpdate = harness.domain().updates.flatMap((update) => update.nodes ?? [])
    .find((node) => node.key === "player:adventure:avatar");
  assert.ok(avatarUpdate, "controls input must update the nested ms-avatar node");
  harness.eventsHarness.dispatch("controls.state", "input.state", { down: [] });
  await waitForBusinessTicks();
  pressDirection(harness, "south");
  await waitForBusinessTicks();
  assert.ok(harness.domain().updates.flatMap((update) => update.nodes ?? []).some((node) => (
    node.key === "player:adventure:avatar"
      && node.attrs?.set?.action === "jump"
  )), "south must select the projected jump action");

  harness.eventsHarness.dispatch("controls.state", "input.state", { down: [] });
  await waitForBusinessTicks();
  const latestWorldX = [...harness.domain().updates]
    .reverse()
    .flatMap((update) => update.nodes ?? [])
    .find((node) => node.key === "player:adventure" && node.attrs?.set?.["world-x"] !== undefined)
    ?.attrs.set["world-x"] ?? initialPlayer.attrs["world-x"];
  harness.viewportHarness.notify({ width: 1000, height: 600 });
  const resized = latestAttrsFor(FIELD_SCENE_ROOT_KEY);
  assert.equal(resized["camera-y"], undefined, "logical height stays 600, so the held look point does not change camera-y");
  assert.ok(
    Math.abs(Number(resized["camera-x"]) - (Number(latestWorldX) - 500)) <= 28,
    "camera-x stays within the 28px follow hold of the adapted logical width",
  );
  harness.viewportHarness.notify({ width: 990, height: 600 });
  const widthOnlyAttrs = latestAttrsFor(FIELD_SCENE_ROOT_KEY);
  assert.equal(widthOnlyAttrs["camera-y"], undefined, "width-only resize updates camera-x only");
  assert.ok(Number.isFinite(Number(widthOnlyAttrs["camera-x"])), "width-only resize must still project camera-x");

  const cameraUpdatesBefore = harness.domain().updates.filter((update) => (
    update.nodes?.some((node) => node.key === FIELD_SCENE_ROOT_KEY)
  )).length;
  harness.viewportHarness.notify(null);
  harness.viewportHarness.notify({ width: 0, height: 100 });
  const cameraUpdatesAfter = harness.domain().updates.filter((update) => (
    update.nodes?.some((node) => node.key === FIELD_SCENE_ROOT_KEY)
  )).length;
  assert.equal(cameraUpdatesAfter, cameraUpdatesBefore, "null/zero viewports do not project camera state");
  await settle();

  for (const update of harness.domain().updates) {
    for (const node of update.nodes ?? []) {
      const key = node.key;
      const backViewOnly = typeof key === "string"
        && key.startsWith("back:map")
        && node.attrs?.set
        && Object.keys(node.attrs.set).every((name) => name === "view-x" || name === "view-y");
      const backLayoutOnly = typeof key === "string"
        && key.startsWith("back:map")
        && node.data?.set
        && Object.keys(node.data.set).length === 1
        && Object.prototype.hasOwnProperty.call(node.data.set, "layout");
      const objLayoutOnly = typeof key === "string"
        && key.startsWith("obj:")
        && node.data?.set
        && Object.keys(node.data.set).length === 1
        && Object.prototype.hasOwnProperty.call(node.data.set, "layout");
      assert.ok(
        key === FIELD_SCENE_ROOT_KEY
          || key === "player:adventure:avatar"
          || key === "player:adventure"
          || backViewOnly
          || backLayoutOnly
          || objLayoutOnly,
        `updates must target camera, world position, avatar, or bounded layout/view attrs only (saw ${key})`,
      );
      if (node.data?.set) {
        assert.equal(node.data.set.image, undefined, "layout relayout must not resend Content identity");
        assert.equal(node.data.set.frames, undefined, "layout relayout must not resend Obj frames");
      }
    }
  }

  harness.frame.abort();
  assert.deepEqual(await outcome, { type: "cancelled" });
  assert.equal(harness.domain().closed, true);
  assert.equal(harness.viewportHarness.unsubscribeCount, 1);
  assert.equal(harness.eventsHarness.listeners[0].closed, true);
});

test("a 1920x1080 screen adapts inside ms-viewport-frame and follows viewport.resolution", async (t) => {
  const harness = startMapFrame({ viewport: createViewportHarness({ width: 1920, height: 1080 }) });
  t.after(() => harness.frame.abort());
  await settle();

  const frameRoot = harness.domain().initialState.roots[0];
  assert.equal(frameRoot.tag, "ms-viewport-frame");
  const scene = frameRoot.children[0];
  assert.equal(scene.tag, "ms-scene-view");
  assert.equal(scene.attrs["camera-x"], "-732");
  assert.equal(scene.attrs["camera-y"], "-210");

  harness.sessionHarness.dispatch("viewport.resolution", "viewport.resolution", {
    domainId: "field",
    targetKey: "viewport:frame",
    data: { width: 640, height: 480 },
  });
  const camera = [...harness.domain().updates]
    .reverse()
    .flatMap((update) => update.nodes ?? [])
    .find((node) => node.key === FIELD_SCENE_ROOT_KEY)?.attrs?.set ?? {};
  assert.equal(camera["camera-y"], "-47");
  assert.equal(camera["camera-x"], "-412");

  const updatesBefore = harness.domain().updates.length;
  harness.sessionHarness.dispatch("viewport.resolution", "viewport.resolution", {
    domainId: "field",
    targetKey: "viewport:frame",
    data: { width: 640, height: 480 },
  });
  harness.sessionHarness.dispatch("viewport.resolution", "viewport.noise", {
    domainId: "field",
    targetKey: "viewport:frame",
    data: { width: 1280, height: 720 },
  });
  assert.equal(harness.domain().updates.length, updatesBefore, "an unchanged or mistyped resolution does not relayout");

  harness.frame.abort();
  assert.deepEqual(await harness.outcome, { type: "cancelled" });
});

test("M6: state-before-event Up edge performs one atomic cross-map replace", async (t) => {
  const harness = startMapFrame({
    content: createContentHarness({ fieldPlan: fieldPlanAtPortal() }),
  });
  t.after(() => harness.frame.abort());
  await settle();

  pressDirection(harness, "up", ["up"]);
  const replacement = await waitFor(
    () => harness.domain().replacements[0],
    "cross-map RenderDomain.replace",
  );
  const root = replacement.roots[0].children[0];
  assert.equal(replacement.roots[0].tag, "ms-viewport-frame");
  assert.equal(root.data.mapId, "222000001");
  assert.match(root.key, /^scene:map222000001:e1$/u);
  const player = root.children.find((child) => child.key === "player:adventure");
  assert.equal(player.attrs["world-x"], "22", "arrival uses the target st00 x coordinate");
  assert.equal(harness.domain().replacements.length, 1, "one Up edge commits exactly once");

  harness.frame.abort();
  assert.deepEqual(await harness.outcome, { type: "cancelled" });
});

test("M7.3: Up while falling onto the shaft rope enters authoritative climb", async (t) => {
  const plan = fieldPlanAtRopeEntry();
  const harness = startMapFrame({
    content: createContentHarness({ fieldPlan: plan, targetFieldPlan: plan }),
  });
  t.after(() => harness.frame.abort());
  await settle();

  harness.eventsHarness.dispatch("controls.state", "input.state", { down: ["up", "south"] });
  const avatarUpdate = await waitFor(
    () => harness.domain().updates
      .flatMap((update) => update.nodes ?? [])
      .find((node) => node.key === "player:adventure:avatar" && node.attrs?.set?.action === "rope"),
    "rope locomotion projection",
    5_000,
  );
  assert.equal(avatarUpdate.attrs.set.action, "rope");
  const yUpdates = harness.domain().updates
    .flatMap((update) => update.nodes ?? [])
    .filter((node) => node.key === "player:adventure" && node.attrs?.set?.["world-y"] !== undefined);
  const latestY = Number(yUpdates.at(-1)?.attrs?.set?.["world-y"]);
  assert.ok(latestY <= 474, `the grab keeps a height inside the rope, got ${latestY}`);
  assert.equal(harness.domain().replacements.length, 0, "rope entry updates the player carrier, not the scene tree");

  harness.eventsHarness.dispatch("controls.state", "input.state", { down: [] });
  await waitForBusinessTicks();
  const settledY = Number(harness.domain().updates
    .flatMap((update) => update.nodes ?? [])
    .filter((node) => node.key === "player:adventure" && node.attrs?.set?.["world-y"] !== undefined)
    .at(-1)?.attrs?.set?.["world-y"]);
  pressDirection(harness, "up", ["up"]);
  const climbUpdate = await waitFor(
    () => harness.domain().updates
      .flatMap((update) => update.nodes ?? [])
      .find((node) => node.key === "player:adventure" && Number(node.attrs?.set?.["world-y"]) < settledY),
    "rope upward movement",
  );
  assert.ok(Number(climbUpdate.attrs.set["world-y"]) < settledY);
  assert.equal(harness.domain().replacements.length, 0, "Up climbs until a portal is actually in range");
});

test("M7.3: a fresh Up edge in the out00 rope band commits B to A", async (t) => {
  const source = fieldPlanAtRopeExit();
  const content = createContentHarness({ fieldPlan: source, targetFieldPlan: canonicalFieldPlan });
  const baseRecord = content.record.bind(content);
  let bootstrapReads = 0;
  content.record = async (databasePath, namespace, key, options) => {
    if (namespace === FIELD_PLAN_NAMESPACE && key === FIELD_PLAN_KEY) {
      bootstrapReads += 1;
      return Object.freeze({ value: bootstrapReads === 1 ? source : canonicalFieldPlan });
    }
    return baseRecord(databasePath, namespace, key, options);
  };
  const harness = startMapFrame({
    content,
  });
  t.after(() => harness.frame.abort());
  await settle();

  pressDirection(harness, "up", ["up"]);
  const replacement = await waitFor(
    () => harness.domain().replacements[0],
    "out00 B-to-A scene replacement",
  );
  const root = replacement.roots[0].children[0];
  assert.equal(replacement.roots[0].tag, "ms-viewport-frame");
  assert.equal(root.data.mapId, "222000000");
  const player = root.children.find((child) => child.key === "player:adventure");
  assert.equal(player.attrs["world-x"], "-508");
  assert.equal(player.attrs["world-y"], "234", "arrival is the in00 anchor minus 10");
  assert.equal(harness.domain().replacements.length, 1);
  assert.equal(bootstrapReads, 2, "the return edge reloads the canonical bootstrap record");
});

test("M6: failed prepare keeps source movement monotonic instead of rewinding a stale snapshot", async (t) => {
  let rejectTarget;
  const content = createContentHarness({ fieldPlan: fieldPlanAtPortal() });
  const baseRecord = content.record.bind(content);
  content.record = async (databasePath, namespace, key, options) => {
    if (key === fieldPlanContentKey("222000001")) {
      return new Promise((_resolve, reject) => { rejectTarget = reject; });
    }
    return baseRecord(databasePath, namespace, key, options);
  };
  const harness = startMapFrame({ content });
  t.after(() => harness.frame.abort());
  await settle();

  pressDirection(harness, "left", ["left"]);
  pressDirection(harness, "up", ["left", "up"]);
  await waitFor(() => rejectTarget, "pending target FieldPlan read");
  await waitForBusinessTicks();
  rejectTarget(Object.assign(new Error("target plan unavailable"), { name: "ContentReadError", code: "CONTENT_UNAVAILABLE" }));
  await settle();
  await waitForBusinessTicks();

  const xs = harness.domain().updates
    .flatMap((update) => update.nodes ?? [])
    .filter((node) => node.key === "player:adventure" && node.attrs?.set?.["world-x"] !== undefined)
    .map((node) => Number(node.attrs.set["world-x"]));
  assert.ok(xs.length >= 2, `movement must continue while prepare is pending and after it fails: ${JSON.stringify(xs)}`);
  for (let index = 1; index < xs.length; index += 1) {
    assert.ok(xs[index] <= xs[index - 1], `source movement rewound at ${xs[index - 1]} -> ${xs[index]}`);
  }
  assert.equal(harness.domain().replacements.length, 0, "failed prepare never replaces the source scene");
});

test("M6: frame cancellation aborts an in-flight target FieldPlan read", async () => {
  let targetReadStarted = false;
  let targetReadAborted = false;
  const content = createContentHarness({ fieldPlan: fieldPlanAtPortal() });
  const baseRecord = content.record.bind(content);
  content.record = async (databasePath, namespace, key, options) => {
    if (key === fieldPlanContentKey("222000001")) {
      targetReadStarted = true;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => {
          targetReadAborted = true;
          reject(contentReadError("CONTENT_CANCELLED"));
        }, { once: true });
      });
    }
    return baseRecord(databasePath, namespace, key, options);
  };
  const harness = startMapFrame({ content });
  await settle();
  pressDirection(harness, "up", ["up"]);
  await waitFor(() => targetReadStarted, "target FieldPlan read");

  harness.frame.abort();
  assert.deepEqual(await harness.outcome, { type: "cancelled" });
  await waitFor(() => targetReadAborted, "target FieldPlan abort");
  assert.equal(harness.domain().replacements.length, 0);
});

test("M6: replace failure preserves the source scene and reports the stable transaction code", async () => {
  const domains = createDomainHarness({ failReplace: true });
  const harness = startMapFrame({
    domains,
    content: createContentHarness({ fieldPlan: fieldPlanAtPortal() }),
  });
  await settle();
  pressDirection(harness, "up", ["up"]);

  const failure = await harness.outcome;
  assert.equal(failure.type, "failed");
  assert.equal(failure.error.code, "ADVENTURE_PORTAL_SCENE_REPLACE_FAILED");
  assert.equal(harness.domain().initialState.roots[0].children[0].data.mapId, "222000000");
  assert.equal(harness.domain().replacements.length, 0, "a rejected replace cannot install the target tree");
  assert.equal(harness.domain().closed, true);
});

// ---------------------------------------------------------------------------
// T3 — Adventure Map failure and cancellation paths
// ---------------------------------------------------------------------------

test("T3: missing FieldPlan Content fails with the stable field-unavailable code", async () => {
  const harness = startMapFrame({
    content: createContentHarness({ recordError: contentReadError("CONTENT_NOT_FOUND") }),
  });
  const failure = await harness.outcome;
  assert.equal(failure.type, "failed");
  assert.equal(failure.error.code, "ADVENTURE_FIELD_CONTENT_UNAVAILABLE");
  assert.equal(harness.domains.length, 0);
});

test("T3: cancellation and initialization failures release every resource", async () => {
  const activeHarness = startMapFrame();
  activeHarness.frame.abort();
  assert.deepEqual(await activeHarness.outcome, { type: "cancelled" });

  const createRenderDomain = () => { throw new Error("renderer refused"); };
  const frame = createFrame();
  const scope = Object.freeze({
    signal: new AbortController().signal,
    state: {}, events: {},
    content: createContentHarness(),
    viewport: createViewportHarness().viewport,
    presentationEvents: createPresentationEventsHarness().client,
    createRenderDomain,
  });
  const domainFailure = await mapSubsystem(scope).frame(frame);
  assert.equal(domainFailure.type, "failed");
  assert.equal(domainFailure.error.code, "ADVENTURE_MAP_INIT_FAILED", "mid-initialization throw maps to the init failure code");
});

test("T3: a Viewport projection failure uses its own stable code", async () => {
  const domains = createDomainHarness({ failOnAttr: "camera-y" });
  const harness = startMapFrame({ domains });
  const outcome = harness.outcome;
  await settle();
  harness.viewportHarness.notify({ width: 1280, height: 480 });
  const failure = await outcome;
  assert.equal(failure.type, "failed");
  assert.equal(failure.error.code, "ADVENTURE_VIEWPORT_PROJECTION_FAILED");
  assert.equal(harness.domain().closed, true);
  assert.equal(harness.viewportHarness.unsubscribeCount, 1);
  assert.equal(harness.eventsHarness.listeners[0].closed, true);
});


async function mobTravelPlans() {
  const { buildCanonicalAdventureMapSimulationPlanContent } = await import("../scripts/pwa/read-adventure-map-simulation-plan.mjs");
  const { createMovementStateForMap } = await import("../systems/adventure-map/movement-step.mjs");
  const ids = ["222010000", "222010001"], plans = [];
  for (let i = 0; i < ids.length; i++) {
    const { plan: mobPlan } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId: ids[i] });
    const { plan } = await buildCanonicalAdventureFieldPlanContent({ mapId: ids[i], mobPlan });
    const m = createMovementStateForMap({ ...plan.fieldState.player, platform: plan.fieldState.player.zM,
      mapEnvironment: plan.mapEnvironment, segments: plan.footholdCollisionPlan.segments });
    plans.push({ ...plan, portalLogicalIndex: { formatVersion: 1, mapId: ids[i], entries: [{ sourceOrder: 0,
      name: "test", type: 3, x: m.worldX, y: m.worldY + 10, targetMap: Number(ids[1 - i]), targetName: "test", enabled: true }] } });
  }
  return plans;
}

test("M8.2: published bootstrap portal to the original shaft stays active", async (t) => {
  const { buildCanonicalAdventureMapSimulationPlanContent: buildMob } = await import("../scripts/pwa/read-adventure-map-simulation-plan.mjs");
  const plans = [];
  for (const mapId of ["222000000", "222000001"]) {
    const { plan: mobPlan } = await buildMob({ mapId });
    plans.push((await buildCanonicalAdventureFieldPlanContent({ mapId, mobPlan })).plan);
  }
  const h = startMapFrame({ content: createContentHarness({ fieldPlan: fieldPlanAtPortal(plans[0]), targetFieldPlan: plans[1] }) });
  t.after(() => h.frame.abort()); await waitFor(() => h.domain(), "published bootstrap scene");
  pressDirection(h, "up", ["up"]);
  await waitFor(() => h.domain().closed || h.domain().replacements.length, "original shaft commit");
  if (h.domain().closed) assert.fail(JSON.stringify(await h.outcome));
  await waitForBusinessTicks();
  if (h.domain().closed) assert.fail(JSON.stringify(await h.outcome));
  assert.equal(h.domain().replacements[0].roots[0].children[0].data.mapId, "222000001");
});

test("M8.2: live Subsystem patrols current Mob population and restores A-B-A with fresh render keys", async (t) => {
  const [a, b] = await mobTravelPlans(); let releaseTarget;
  const content = { ...contactContent, record: async (_db, _ns, key) => {
    if (attackContentRecord(_ns,key)) return attackContentRecord(_ns,key);
    if (key === FIELD_PLAN_KEY || key === fieldPlanContentKey(a.mapId)) return { value: a };
    if (key === fieldPlanContentKey(b.mapId)) return new Promise((resolve) => { releaseTarget = () => resolve({ value: b }); });
    throw new Error("unexpected read");
  } };
  const h = startMapFrame({ content, params: { mapStateCache: { maxInactiveMaps: 2, inactiveTtlMs: 10000 } } });
  t.after(() => h.frame.abort()); await waitFor(() => h.domain(), "Mob scene");
  const first = h.domain().initialState.roots[0].children[0].children.filter((n) => n.children?.[0]?.tag === "ms-mob");
  assert.equal(first.length, a.mobPlan.placements.length);
  await waitForBusinessTicks(); pressDirection(h, "up"); await waitFor(() => releaseTarget, "deferred Mob target");
  await waitForBusinessTicks();
  assert.equal(h.domain().replacements.length, 0);
  assert.ok(h.domain().updates.flatMap((u) => u.nodes).some((n) => n.key === first[0].key));
  releaseTarget(); await waitFor(() => h.domain().replacements.length === 1, "Mob cross-map commit");
  const departure = Object.fromEntries(first.map((n) => [n.key, { ...n.attrs }]));
  for (const n of h.domain().updates.flatMap((u) => u.nodes)) if (departure[n.key]) Object.assign(departure[n.key], n.attrs?.set);
  const readsBeforeReturn = h.domain().updates.length;
  await waitForBusinessTicks(); pressDirection(h, "up", []); pressDirection(h, "up", ["up"]);
  await waitFor(() => h.domain().replacements.length === 2, "Mob cached return");
  const returned = h.domain().replacements[1].roots[0].children[0].children.filter((n) => n.children?.[0]?.tag === "ms-mob");
  assert.equal(returned.length, first.length);
  for (let i = 0; i < first.length; i++) {
    assert.notEqual(returned[i].key, first[i].key);
    assert.equal(returned[i].attrs["world-x"], departure[first[i].key]["world-x"]);
    assert.equal(returned[i].attrs["world-y"], departure[first[i].key]["world-y"]);
  }
  assert.ok(h.domain().updates.slice(readsBeforeReturn).flatMap((u) => u.nodes).every((n) => !departure[n.key]));
  assert.ok(h.domain().updates.flatMap((u) => u.nodes).filter((n) => n.key.startsWith("mob:")).every((n) => !n.data));
  h.frame.abort(); assert.deepEqual(await h.outcome, { type: "cancelled" });
});

test("M8.2: malformed target is rejected while unexpected prepare exceptions terminate the Frame", async (t) => {
  const [a, b] = await mobTravelPlans(); let failure = "invalid";
  const content = { ...contactContent, record: async (_db, _ns, key) => {
    if (attackContentRecord(_ns,key)) return attackContentRecord(_ns,key);
    if (key === FIELD_PLAN_KEY) return { value: a };
    if (failure === "invalid") return { value: { ...b, mobPlan: undefined } };
    throw new Error("unexpected programmer failure");
  } };
  const h = startMapFrame({ content }); t.after(() => h.frame.abort());
  await waitFor(() => h.domain(), "Mob scene"); pressDirection(h, "up"); await settle(); await waitForBusinessTicks();
  assert.equal(h.domain().closed, false); assert.equal(h.domain().replacements.length, 0);
  failure = "fatal"; pressDirection(h, "up", []); pressDirection(h, "up", ["up"]);
  const outcome = await h.outcome;
  assert.equal(outcome.type, "failed"); assert.equal(h.domain().closed, true);
});

test("M8.2: a skill body replacement preserves the latest Mob pose and animation phase", async (t) => {
  const [a] = await mobTravelPlans();
  const { buildCanonicalAdventureSkillContent } = await import("../scripts/pwa/read-adventure-skill-content.mjs");
  const { entries } = await buildCanonicalAdventureSkillContent();
  const content = createContentHarness({ fieldPlan: a });
  Object.assign(content,contactContent);
  const h = startMapFrame({ content }); t.after(() => h.frame.abort());
  await waitFor(() => h.domains.length === 2, "Mob and skill scene");
  const mobs = h.domain().initialState.roots[0].children[0].children.filter((n) => n.children?.[0]?.tag === "ms-mob");
  await waitForBusinessTicks();
  pressDirection(h, "west", []);
  assert.ok(h.domain().replacements.length, "skill swaps the player body");
  const latest = new Map(mobs.flatMap((n) => [n, n.children[0]]).map((n) => [n.key, { ...n.attrs }]));
  for (const n of h.domain().updates.flatMap((u) => u.nodes)) if (latest.has(n.key)) Object.assign(latest.get(n.key), n.attrs?.set);
  const replaced = h.domain().replacements.at(-1).roots[0].children[0].children.filter((n) => n.children?.[0]?.tag === "ms-mob");
  assert.equal(replaced.length, mobs.length);
  assert.ok(mobs.some((n) => latest.get(n.children[0].key)["elapsed-ms"] !== n.children[0].attrs["elapsed-ms"]), "phase has advanced before replacement");
  for (const n of replaced.flatMap((n) => [n, n.children[0]])) {
    const expected = { ...latest.get(n.key) }, actual = { ...n.attrs };
    delete expected["stack-rank"]; delete actual["stack-rank"];
    assert.deepEqual(actual, expected, n.key);
  }
});

test('water pt3 runtime: ready gate then one automatic cross-map commit without input', async t => {
  const source=(await buildCanonicalAdventureFieldPlanContent({gameRoot:repoRootPath,mapId:'230030100'})).plan;
  const target=(await buildCanonicalAdventureFieldPlanContent({gameRoot:repoRootPath,mapId:'230030101'})).plan;
  const portal=source.portalLogicalIndex.entries.find(p=>p.name==='out00');
  const plan={...source,fieldState:{...source.fieldState,player:{...source.fieldState.player,worldX:portal.x,worldY:portal.y}}};
  const content=createContentHarness({fieldPlan:plan,targetFieldPlan:target});
  const h=startMapFrame({content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'automatic source');
  await waitForBusinessTicks();
  const targetReads=()=>content.calls.filter(c=>c.key===fieldPlanContentKey(target.mapId)).length;
  assert.equal(targetReads(),0,'loading scene must not start travel');
  openContactGate(h);
  await waitFor(()=>h.domain().replacements.some(r=>r.roots[0].children[0].data.mapId===target.mapId),'automatic target');
  await waitForBusinessTicks();
  assert.equal(targetReads(),1);
  assert.equal(h.domain().replacements.filter(r=>r.roots[0].children[0].data.mapId===target.mapId).length,1);
});

test('water pt3 runtime: failed preparation does not loop or roll back movement; cancellation discards late target', async t => {
  const source=(await buildCanonicalAdventureFieldPlanContent({gameRoot:repoRootPath,mapId:'230030100'})).plan;
  const target=(await buildCanonicalAdventureFieldPlanContent({gameRoot:repoRootPath,mapId:'230030101'})).plan;
  const p=source.portalLogicalIndex.entries.find(p=>p.name==='out00');
  const plan={...source,fieldState:{...source.fieldState,player:{...source.fieldState.player,worldX:p.x,worldY:p.y}}};
  for(const mode of ['failure','cancel']) {
    const content=createContentHarness({fieldPlan:plan,targetFieldPlan:target});
    const original=content.record;let attempts=0,resolve;
    content.record=async(...args)=>{
      if(args[2]!==fieldPlanContentKey(target.mapId))return original(...args);
      attempts++;
      if(mode==='failure')throw contentReadError('CONTENT_NOT_FOUND');
      return new Promise(r=>{resolve=r;});
    };
    const h=startMapFrame({content});t.after(()=>h.frame.abort());
    await waitFor(()=>h.domain(),'automatic source');openContactGate(h);
    await waitFor(()=>attempts===1,'automatic prepare');
    if(mode==='cancel') {h.frame.abort();resolve({value:target});await settle();}
    else {
      const before=h.domain().updates.length;await waitForBusinessTicks();
      assert.ok(h.domain().updates.length>before,'source keeps simulating after read failure');
      assert.equal(attempts,1,'continuous overlap must not retry each tick');
      h.frame.abort();
    }
    assert.equal(h.domain().replacements.length,0);
    assert.deepEqual(await h.outcome,{type:'cancelled'});
  }
});

test('pt3 same-map runtime commits once and suppresses reciprocal arrival overlap', async t => {
  const {createMovementStateForMap}=await import('../systems/adventure-map/movement-step.mjs');
  const player=createMovementStateForMap({...canonicalFieldPlan.fieldState.player,
    mapEnvironment:canonicalFieldPlan.mapEnvironment,segments:canonicalFieldPlan.footholdCollisionPlan.segments});
  const entry={sourceOrder:0,name:'auto',type:3,x:player.worldX,y:player.worldY+10,
    targetMap:Number(canonicalFieldPlan.mapId),targetName:'back',enabled:true};
  const plan={...canonicalFieldPlan,portalLogicalIndex:{formatVersion:1,mapId:canonicalFieldPlan.mapId,
    entries:[entry,{...entry,sourceOrder:1,name:'back',x:player.worldX+200,targetName:'auto'}]}};
  const h=startMapFrame({content:createContentHarness({fieldPlan:plan,targetFieldPlan:plan})});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'same map automatic source');openContactGate(h);
  await waitFor(()=>h.domain().replacements.length,'automatic same map commit');
  await waitForBusinessTicks();assert.equal(h.domain().replacements.length,1);
  const root=h.domain().replacements[0].roots[0].children[0];
  assert.equal(root.data.mapId,plan.mapId);
  assert.equal(Number(root.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).attrs['world-x']),entry.x+200);
});

let m85Sources;
async function m85FormalFixture({cross=false}={}) {
  m85Sources??=Promise.all([
    import('../scripts/pwa/read-mob-ordinary-attack-content.mjs').then(m=>m.buildCanonicalMobOrdinaryAttackContent()),
    import('../scripts/pwa/read-adventure-skill-content.mjs').then(m=>m.buildCanonicalAdventureSkillContent({playerAttackFormat:2})),
  ]);
  const [ordinary,skills]=await m85Sources;
  const player=JSON.parse(skills.entries.find(e=>e.namespace==='struct.AdventurePlayerAttackPlan').bytes);
  const {buildCanonicalAdventureMapSimulationPlanContent:buildMob}=await import('../scripts/pwa/read-adventure-map-simulation-plan.mjs');
  const plans=[];
  for(const mapId of ['200030000',...(cross?['200010000']:[])]){
    const {plan:mobPlan}=await buildMob({mapId,formatVersion:4,ordinaryContent:ordinary});
    plans.push(structuredClone((await buildCanonicalAdventureFieldPlanContent({mapId,mobPlan})).plan));
  }
  const plan=plans[0],target=plans[1]??plan;
  Object.assign(plan.fieldState.player,{worldX:-740,worldY:-265,layer:3,zM:15});
  plan.portalLogicalIndex={formatVersion:1,mapId:plan.mapId,entries:[
    {sourceOrder:0,name:'combat',type:1,x:-740,y:-255,targetMap:Number(target.mapId),targetName:'arrival',enabled:true},
    {sourceOrder:1,name:'arrival',type:3,x:-950,y:-255,targetMap:Number(plan.mapId),targetName:'combat',enabled:false}]};
  if(cross)target.portalLogicalIndex={formatVersion:1,mapId:target.mapId,entries:[
    {sourceOrder:0,name:'arrival',type:3,x:target.fieldState.player.worldX,y:target.fieldState.player.worldY+10,targetMap:Number(plan.mapId),targetName:'combat',enabled:true}]};
  const base=createContentHarness({fieldPlan:plan,targetFieldPlan:target});
  const content={...base,async record(db,ns,key,options){
    if(ns==='struct.AdventureMobOrdinaryAttackPlan'&&key==='m85.mob-ordinary-attack')return {value:ordinary.plan};
    if(ns==='struct.AdventurePlayerAttackPlan'&&key==='m85.player-attack')return {value:player};
    if(ns===FIELD_PLAN_NAMESPACE&&key===fieldPlanContentKey(plan.mapId))return {value:plan};
    return base.record(db,ns,key,options);
  }};return {plan,target,content};
}
const ordinaryNodes=root=>root.children.filter(n=>n.key.startsWith('ordinary:'));

for (const formatVersion of [3, 4]) for (const morph of (formatVersion === 4 ? [false, true] : [true])) {
  for (const [action, x] of [['ladder', -84], ['rope', -102]]) {
    test(`issue #73: v${formatVersion} formal ${morph ? 'morph' : 'avatar'} ${action} advances, holds and resumes its own clip`, async t => {
      const existing = await m85FormalFixture();
      const [ordinary] = await m85Sources;
      const {buildCanonicalAdventureMapSimulationPlanContent:buildMob}=await import('../scripts/pwa/read-adventure-map-simulation-plan.mjs');
      const {plan:mobPlan}=await buildMob({mapId:'200082200',formatVersion,...(formatVersion===4?{ordinaryContent:ordinary}:{})});
      const plan=structuredClone((await buildCanonicalAdventureFieldPlanContent({mapId:'200082200',mobPlan})).plan);
      Object.assign(plan.fieldState.player,{worldX:x,worldY:-1542});
      const content={...existing.content,async record(db,ns,key,options){
        if(ns===FIELD_PLAN_NAMESPACE && (key===FIELD_PLAN_KEY || key===fieldPlanContentKey(plan.mapId)))return {value:plan};
        return existing.content.record(db,ns,key,options);
      }};
      const clock=controlledBusinessClock(t),h=startMapFrame({content});t.after(()=>h.frame.abort());
      await waitFor(()=>h.domain(),'issue #73 scene');openContactGate(h);
      const player=()=>currentField(h).children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY);
      const body=()=>player().children[0];
      if(morph)pressDirection(h,'west',[]);
      assert.equal(body().tag,morph?'ms-morph':'ms-avatar');
      const direction=action==='ladder'?'up':'down';
      if(action==='ladder'){
        pressDirection(h,'south',['up','south']);clock.advance(20);
      }
      pressDirection(h,direction,[direction]);
      for(let i=0;i<150 && body().attrs.action!==action;i++){
        clock.advance(20);
        if(h.domain().closed)assert.fail(JSON.stringify(await h.outcome));
      }
      assert.equal(body().attrs.action,action,'authoritative movement selects the correct climb clip');
      const clip=morph?body().data.actions[action]:body().children.find(n=>n.tag==='ms-action'&&n.attrs.name===action).data.clip;
      const entryY=Number(player().attrs['world-y']);clock.advance(160);
      assert.ok(direction==='up'?Number(player().attrs['world-y'])<entryY:Number(player().attrs['world-y'])>entryY);
      assert.equal(body().attrs.action,action);
      const elapsed=Number(body().attrs['elapsed-ms']);assert.ok(elapsed>0);
      assert.equal(Number(body().attrs['frame-index']),seekClipPresentation(clip,elapsed).frameIndex);
      h.eventsHarness.dispatch('controls.state','input.state',{down:[]});
      const paused={y:player().attrs['world-y'],elapsed:body().attrs['elapsed-ms'],frame:body().attrs['frame-index']};
      clock.advance(400);
      assert.deepEqual({y:player().attrs['world-y'],elapsed:body().attrs['elapsed-ms'],frame:body().attrs['frame-index']},paused);
      pressDirection(h,direction,[direction]);clock.advance(160);
      assert.equal(body().attrs.action,action);
      assert.equal(Number(body().attrs['elapsed-ms']),elapsed+160);
      assert.equal(Number(body().attrs['frame-index']),seekClipPresentation(clip,elapsed+160).frameIndex);
      assert.equal(validateFieldTree(currentField(h)).ok,true);
      h.frame.abort();assert.deepEqual(await h.outcome,{type:'cancelled'});
    });
  }
}

function startM85PlayerHit(h,clock){
  const gate=openContactGate(h);pressDirection(h,'west',[]);pressDirection(h,'north',[]);clock.advance(280);
  assert.ok(outgoingNumbers(currentField(h)).length>0,'real V positive grants aggro');return gate;
}
function untilM85Source(h,clock){
  for(let i=0;i<150&&!ordinaryNodes(currentField(h)).some(n=>n.key.includes(':effect'));i++){
    clock.advance(20);if(h.domain().closed)break;
  }
  assert.equal(h.domain().closed,false,'formal v4 frame stays active');
  const effect=ordinaryNodes(currentField(h)).find(n=>n.key.includes(':effect'));assert.ok(effect,'ordinary source effect from positive-player aggro');return effect;
}

test('M8.5 formal Controls/clock: positive V grants aggro, ordinary runs through loading, Retry shows current state and unified incoming',async t=>{
  const fixture=await m85FormalFixture(),clock=controlledBusinessClock(t),h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M85 initialized');clock.advance(160);assert.equal(ordinaryNodes(currentField(h)).length,0);
  const gate=startM85PlayerHit(h,clock),source=untilM85Source(h,clock);
  const body=currentField(h).children.find(n=>n.children?.[0]?.tag==='ms-mob'&&n.children[0].attrs.action.startsWith('attack'));
  assert.ok(body);const bodyKey=body.key,age=Number(body.children[0].attrs['elapsed-ms']);
  gate();clock.advance(20);const continued=currentField(h).children.find(n=>n.key===bodyKey);
  assert.ok(Number(continued.children[0].attrs['elapsed-ms'])>age);
  clock.advance(1600,160);assert.equal(incomingNumbers(currentField(h)).length,0,'closed admission consumes release without a random result');
  assert.ok(!ordinaryNodes(currentField(h)).some(n=>n.key===source.key),'expired source effect stays gone');
  gate.ready();
  for(let i=0;i<300&&!ordinaryNodes(currentField(h)).some(n=>n.key.includes(':hit:'));i++){clock.advance(20);if(h.domain().closed)break;}
  assert.equal(h.domain().closed,false);const root=currentField(h);assert.ok(ordinaryNodes(root).some(n=>n.key.includes(':hit:')));
  assert.equal(incomingNumbers(root).length,1);assert.equal(validateFieldTree(root).ok,true);
  h.frame.abort();await h.outcome;assert.equal(clock.timers,0);assert.ok(h.domains.every(d=>d.closed));
});

test('M8.5 formal same-map Portal cancels current ordinary visuals and keeps population/body identities',async t=>{
  const fixture=await m85FormalFixture(),clock=controlledBusinessClock(t),h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M85 teleport');startM85PlayerHit(h,clock);untilM85Source(h,clock);
  const before=currentField(h),ids=before.children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>[n.key,n.children[0].key]);
  pressDirection(h,'up',['up']);const after=currentField(h);
  assert.equal(h.domain().closed,false);assert.equal(ordinaryNodes(after).length,0);
  assert.deepEqual(after.children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>[n.key,n.children[0].key]),ids);
  assert.ok(Math.abs(Number(after.children.find(n=>n.key===PLAYER_WORLD_ITEM_KEY).attrs['world-x'])+950)<1);
  clock.advance(20);assert.equal(ordinaryNodes(currentField(h)).length,0,'cancelled releases do not sweep the teleport path');
});

test('M8.5 formal cross-map prepare keeps the current source effect; Frame close rejects a late target plan',async t=>{
  const fixture=await m85FormalFixture({cross:true}),clock=controlledBusinessClock(t);
  let resolveTarget;const targetGate=new Promise(resolve=>resolveTarget=resolve),baseRecord=fixture.content.record;
  fixture.content.record=async(db,ns,key,options)=>key===fieldPlanContentKey(fixture.target.mapId)?targetGate:baseRecord(db,ns,key,options);
  const h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());await waitFor(()=>h.domain(),'M85 pending portal');
  startM85PlayerHit(h,clock);const effect=untilM85Source(h,clock);pressDirection(h,'up',['up']);clock.advance(20);
  assert.ok(ordinaryNodes(currentField(h)).some(n=>n.key===effect.key),'preparing does not pre-clear source effect');
  const publications=h.domain().publications.length;h.frame.abort();await h.outcome;
  resolveTarget({value:fixture.target});await settle();await settle();assert.equal(h.domain().publications.length,publications);
  assert.equal(clock.timers,0);assert.ok(h.domains.every(d=>d.closed));
});

test('M8.5 formal cross-map accepts a new epoch and returns cached population with fresh visuals',async t=>{
  const fixture=await m85FormalFixture({cross:true}),clock=controlledBusinessClock(t),h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());
  await waitFor(()=>h.domain(),'M85 round trip');startM85PlayerHit(h,clock);untilM85Source(h,clock);
  const ids=currentField(h).children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>n.key);
  pressDirection(h,'up',['up']);await waitFor(()=>h.domain().closed||currentField(h).data.mapId===fixture.target.mapId,'v4 target acceptance');
  if(h.domain().closed)assert.fail(JSON.stringify(await h.outcome));assert.equal(ordinaryNodes(currentField(h)).length,0);assert.equal(validateFieldTree(currentField(h)).ok,true);
  openContactGate(h);pressDirection(h,'up',[]);pressDirection(h,'up',['up']);
  await waitFor(()=>h.domain().closed||currentField(h).data.mapId===fixture.plan.mapId,'v4 cached return');
  if(h.domain().closed)assert.fail(JSON.stringify(await h.outcome));const back=currentField(h);
  assert.equal(ordinaryNodes(back).length,0);assert.equal(back.children.filter(n=>n.children?.[0]?.tag==='ms-mob').length,ids.length);
  assert.ok(back.children.filter(n=>n.children?.[0]?.tag==='ms-mob').every(n=>!ids.includes(n.key)),'new scene uses fresh visual identities');
  clock.advance(20);assert.equal(validateFieldTree(currentField(h)).ok,true);
});

test('M8.5 formal target content failure leaves source ordinary age/key and actor identities unchanged',async t=>{
  const fixture=await m85FormalFixture({cross:true}),clock=controlledBusinessClock(t),record=fixture.content.record;
  fixture.content.record=async(db,ns,key,options)=>{
    if(key===fieldPlanContentKey(fixture.target.mapId))throw contentReadError('CONTENT_NOT_FOUND');
    return record(db,ns,key,options);
  };
  const h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());await waitFor(()=>h.domain(),'M85 failed prepare');
  startM85PlayerHit(h,clock);const source=untilM85Source(h,clock),before=currentField(h);
  pressDirection(h,'up',['up']);await settle();await settle();assert.equal(h.domain().closed,false);
  assert.equal(currentField(h).data.mapId,fixture.plan.mapId);assert.ok(ordinaryNodes(currentField(h)).some(n=>n.key===source.key));
  assert.deepEqual(currentField(h).children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>n.key),before.children.filter(n=>n.children?.[0]?.tag==='ms-mob').map(n=>n.key));
  clock.advance(20);assert.ok(ordinaryNodes(currentField(h)).some(n=>n.key===source.key));
});

test('M8.5 formal Portal publication rejection preserves source state and permits a fresh retry, for same/cross map',async t=>{
  for(const cross of [false,true]){
    const fixture=await m85FormalFixture({cross}),clock=controlledBusinessClock(t),h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());
    await waitFor(()=>h.domain(),'M85 rejected publication');startM85PlayerHit(h,clock);const source=untilM85Source(h,clock);
    const replace=h.domain().replace;let rejected=0;
    h.domain().replace=state=>{if(!rejected++){throw Error('controlled Portal replace rejection');}return replace(state);};
    pressDirection(h,'up',['up']);await settle();await settle();
    assert.equal(h.domain().closed,false);assert.equal(currentField(h).data.mapId,fixture.plan.mapId);
    assert.ok(ordinaryNodes(currentField(h)).some(n=>n.key===source.key),'rejection leaves the accepted cast/effect present');
    h.domain().replace=replace;pressDirection(h,'up',[]);pressDirection(h,'up',['up']);
    if(cross)await waitFor(()=>h.domain().closed||currentField(h).data.mapId===fixture.target.mapId,'successful retry');
    assert.equal(h.domain().closed,false);assert.equal(ordinaryNodes(currentField(h)).length,0);
    h.frame.abort();await h.outcome;assert.equal(clock.timers,0);
  }
});

test('M8.5 formal scheduler drain of eight ticks equals eight 20ms wakeups during an accepted ordinary cast',async t=>{
  const results=[];
  for(const batch of [20,160]){
    const fixture=await m85FormalFixture(),clock=controlledBusinessClock(t);contactMissSeed(t);
    const h=startMapFrame({content:fixture.content});t.after(()=>h.frame.abort());await waitFor(()=>h.domain(),'M85 batched clock');
    startM85PlayerHit(h,clock);untilM85Source(h,clock);clock.advance(160,batch);
    assert.equal(h.domain().closed,false);const root=currentField(h);
    results.push(root.children.filter(n=>n.key===PLAYER_WORLD_ITEM_KEY||n.children?.[0]?.tag==='ms-mob'||n.tag==='ms-effect'||n.tag==='ms-damage-number')
      .map(n=>({key:n.key,attrs:n.attrs,body:n.children?.[0]?.attrs,resources:n.data.glyphs?.map(g=>g.resource.key)})));
    h.frame.abort();await h.outcome;
  }
  assert.deepEqual(results[0],results[1]);
});
