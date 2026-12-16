import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAudio, emitSounds} from '../presentation/audio/scene-audio.mjs';
import {collectSounds} from '../presentation/audio/combat-audio.mjs';
import {compressFields, decodeEntry} from '../../../scripts/test-hub/field-codec.mjs';
import {unpackField} from '../map/field-record.mjs';

const plan = {maps:{1:'a',2:'a',3:'b'},resources:{a:{key:'one'},b:{key:'two'}},skills:{5121003:'a'},
  mobs:{100:{Attack1:'a',Damage:'a',Die:'b',CharDam1:'a',Skill1:'b'}}};
const field = mapId => ({mapId,mobPlan:{templates:[{templateId:'100'}]}});
const scene = prepareAudio(plan,field(1),7);

test('music survives same-track transitions, while player and monster sounds change identity', () => {
  const next = prepareAudio(plan,field(2),8);
  const changed = prepareAudio(plan,field(3),9);
  assert.equal(scene.mixer.key, next.mixer.key);
  assert.equal(scene.mixer.children[0].data.followScene,true);
  assert.ok(scene.mixer.children.slice(1).every(child => !child.data.followScene));
  assert.deepEqual(scene.mixer.children[0],next.mixer.children[0]);
  assert.notDeepEqual(next.mixer.children[0].data,changed.mixer.children[0].data);
  assert.equal(scene.mixer.children.length,4);
  assert.notEqual(scene.cue('skill','player','5121003',1).targetKey,next.cue('skill','player','5121003',1).targetKey);
  assert.equal(scene.cue('mob','100','missing',1),null);
  assert.equal(prepareAudio(null,field(3),1),null);
});

test('combat filters misses and contact, replaces simultaneous damage with death, and separates mob instances', () => {
  const mobs = ['a','b'].map(instanceId=>({instanceId,templateId:'100',placementId:instanceId,
    motion:{kind:'free',worldX:0,worldY:0}}));
  const runtime={mobs,plan:{placements:mobs}};
  const listener={worldX:0,worldY:0};
  const hit={kind:'damage',amount:12,eventId:'7:1',targetInstanceId:'a'};
  const incoming={...hit,sourceInstanceId:'a',sourceKind:'ordinary',action:'attack1'};
  const batch = [];
  collectSounds(batch,scene,runtime,listener,{outgoing:{outcomes:[hit,{...hit,kind:'miss',amount:0,eventId:'7:2'},
    {...hit,targetInstanceId:'b',eventId:'7:3'}],settlements:[{...hit,lethal:true,castSerial:1}]},
    starts:mobs.map(m=>({sourceInstanceId:m.instanceId,castSerial:2,action:'attack1'})),incoming});
  collectSounds(batch,scene,runtime,listener,{incoming:{...incoming,sourceKind:'contact'}});
  assert.deepEqual(batch.map(c=>c.data.clip),['Damage','Die','Attack1','Attack1','CharDam1']);
  assert.equal(new Set(batch.map(c=>c.data.eventId)).size,5);
  const sent=[];
  emitSounds({emit:cue=>sent.push(cue)},batch);
  assert.deepEqual(sent,batch);
});

test('a monster skill sounds only on its first tick and only if the batch is published', () => {
  const mob = {instanceId:'a',templateId:'100',placementId:'a',motion:{kind:'free',worldX:0,worldY:0},
    action:'skill1',skill:{cast:{ageMs:0,serial:42}}};
  const runtime = {mobs:[mob],plan:{placements:[mob]}};
  const listener = {worldX:0,worldY:0};
  const draft = [], retry = [], sent = [];
  collectSounds(draft,scene,runtime,listener,{skills:true});
  assert.equal(draft.length,1);
  assert.equal(draft[0].data.clip,'Skill1');
  // The rejected draft is discarded. Recomputing must retain the same event identity.
  collectSounds(retry,scene,runtime,listener,{skills:true});
  mob.skill.cast.ageMs = 20;
  collectSounds(retry,scene,runtime,listener,{skills:true});
  assert.deepEqual(retry,draft);
  emitSounds({emit:cue=>sent.push(cue)},retry);
  assert.deepEqual(sent,draft);
});

test('old and compressed fields agree across Node and Worker readers, including cancellation and corruption', async () => {
  const value={mapId:'910000000',root:{text:'自由市场'}};
  const entry={namespace:'struct.AdventureFieldPlan',key:'bootstrap',body:Buffer.from(JSON.stringify(value)).toString('base64')};
  assert.deepEqual(await unpackField(value),value);
  const original = {...entry};
  compressFields([entry], true);
  compressFields([original], true);
  assert.equal(entry.body,original.body);
  const record=JSON.parse(Buffer.from(entry.body,'base64'));
  assert.equal(record.audio,true);
  assert.deepEqual(decodeEntry(entry),value);
  assert.deepEqual(await unpackField(record),value);
  await assert.rejects(unpackField(record,AbortSignal.abort()),{name:'AbortError'});
  for (const patch of [{format:'unknown'},{bytes:1},{bytes:99999999},{mapId:'222000000'},{sha256:'0'.repeat(64)}])
    await assert.rejects(unpackField({...record,...patch}));
});
