import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {projectRoot, sourceRoot} from '../scripts/content.mjs';
import {incomingSound, combatVolume, sceneAudio} from '../systems/boss-map/audio.mjs';
import {stepBoss} from '../systems/boss-map/boss/boss-runtime.mjs';
import {altarConfig, altarIds, areaEnabled, radiusEnabled, project, stats, threshold} from './altar-config.mjs';
import {altarBalance, configureAltarAttacks} from '../scripts/altar.mjs';
import {installationSize} from '../scripts/installation-size.mjs';
import {preloadRoot, preloadPatch, matchesPreload, PRELOAD_CHANNEL} from '../presentation/core-preload.mjs';
import {requestedAction} from '../systems/boss-map/boss/core-action.mjs';
import {collectRenderResources} from '../../../src/presentation/rendering/render-preparation.mjs';
import {bossHudRoot, bossHudPatch} from '../presentation/boss-hud.mjs';
import {altarStatus} from '../systems/boss-map/boss/status.mjs';
import {resolveTargets} from '../systems/boss-map/skill/attack-targets.mjs';
import {bodyElapsed, createMonster, stepMonster, receivers, settle} from '../systems/boss-map/boss/combat.mjs';
import {receive} from '../systems/boss-map/boss/incoming.mjs';
import {buildArrivalMovementState} from '../../../src/simulation/map/portal.mjs';
import {createIncomingHitState} from '../../../src/simulation/contact/incoming-hit-state.mjs';
import {createContactRandomSequence} from '../../../src/simulation/contact/contact-random.mjs';
import {startRush, stepRush} from '../systems/boss-map/skill/rush-motion.mjs';
import {addEncounter} from '../scripts/boss-plan.mjs';
import {bindScene, entrance, prepareTravel} from '../systems/boss-map/travel.mjs';
import {validateFieldTree} from '../../../src/presentation/components/ms-field/src/validate.mjs';
import {sha256} from '../scripts/content.mjs';
import {createMapHost, ambientNpcState, worldRanks} from '../systems/boss-map/runtime.mjs';
import {freeMarketFrames, freeMarketRanks} from '../../../tests/helpers/free-market-reference.mjs';
import {createMovementStateForMap, stepMovementForMap} from '../../../src/simulation/movement/movement-step.mjs';
import {movementIntentFromHeldForState} from '../../../src/simulation/movement/movement-intent.mjs';
import {decodePng, paintIcon} from '../../../tools/pwa/product-icon.mjs';

const payload = JSON.parse(await readFile(resolve(projectRoot, 'dist/installation-bundle.json')));
const bootstrap = payload.content.find(e => e.namespace === 'struct.BossBattleField' && e.key === 'bootstrap');
const field = JSON.parse(Buffer.from(bootstrap.body, 'base64'));
const original = JSON.parse(await readFile(resolve(sourceRoot, 'content/test-hub/free-market-field.json')));
const viewport = {width: 1000, height: 700};

test('original hub physics and four level 30 skills on five maps with a dual ship invasion', async () => {
  for (const key of ['footholdCollisionPlan', 'ropeCollisionPlan', 'movementConfig', 'mapEnvironment']) assert.deepEqual(field[key], original[key]);
  assert.equal(field.mapId, '910000000');
  assert.equal(field.npcOrderKeys.length, 11);
  assert.ok(!('mobPlan' in field) && !('portalLogicalIndex' in field));
  assert.equal(payload.content.filter(e => e.kind === 'record').length, 5);
  const mob = payload.content.filter(e => e.namespace === 'resource.Mob');
  assert.equal(mob.filter(e => e.key.startsWith('mob/8150000/')).length, 57);
  const altar = mob.filter(e => !e.key.startsWith('mob/8150000/'));
  const attacks = altar.filter(e => e.key.split('/')[2].startsWith('attack'));
  assert.equal(altar.length - attacks.length, 273);
  assert.equal(attacks.length, 348 + (areaEnabled ? 123 : 0) + (radiusEnabled ? 28 : 0));
  assert.ok(altar.every(e => altarIds.includes(e.key.split('/')[1]) &&
    ['stand', 'hit1', 'die1', 'attack1', 'attack2', 'attack3'].includes(e.key.split('/')[2])));
  assert.ok(payload.content.some(e => e.namespace === 'resource.Skill'));
  assert.deepEqual(payload.presentation.scripts.map(r => r.key.split('/')[0]), ['controls', 'ms-viewport', 'ms-avatar', 'ms-mob', 'ms-npc', 'ms-skill-visual', 'ms-field', 'ms-audio', 'boss-hud', 'core-preload']);
  const report = JSON.parse(await readFile(resolve(projectRoot, 'dist/build-report.json')));
  assert.equal(report.mapMonsters, 13);
  assert.deepEqual(report.maps.map(m => m.bosses), [[], ['8150000','8150000'], altarIds, [], []]);
  assert.equal(report.playerSkills, 4);
  assert.deepEqual(report.skillLevels, {1311001: 30, 1311003: 30, 1311006: 30, 1321003: 30});
  assert.equal(report.source.freeMarket.formatVersion, 1);
  assert.equal(report.source.freeMarket.fieldSha256, field.sourceSha256);
  assert.ok(report.runtimeInputs.includes('src/content/map/world-order.mjs'));
  assert.ok(!report.runtimeInputs.some(n => n.startsWith('msc/components/ms-map-adapter/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/presentation/components/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/presentation/projection/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/simulation/')));
  assert.ok(report.runtimeInputs.every(n => !n.startsWith('projects/world-travel/')));
  const songs = payload.content.filter(r => r.namespace === 'resource.Sound');
  assert.equal(songs.length, 31 + (areaEnabled ? 3 : 0) + (radiusEnabled ? 2 : 0));
  assert.deepEqual(songs.filter(r => r.key.startsWith('Bgm')).map(r => [r.key, Buffer.byteLength(r.body, 'base64')]),
    [['Bgm00/FloralLife', 1376392], ['Bgm04/ArabPirate', 2842123], ['Bgm06/WelcomeToTheHell', 1788866],
      ['Bgm07/WhereverYouAre', 1875592], ['Bgm12/AquaCave', 1199543]]);
  const refs = new Set();
  for (const entry of payload.content.filter(e => e.namespace === 'struct.BossBattleField')) {
    const scene = JSON.parse(Buffer.from(entry.body, 'base64'));
    for (const ref of [scene.music, ...Object.values(scene.skillSet.sounds), ...Object.values(scene.boss?.templates ?? {}).flatMap(t => Object.values(t.sounds))]) {
      const audio = songs.find(r => r.key === ref.key);
      assert.equal(audio.mime, 'audio/mpeg');
      assert.equal(ref.contentVersion, 'sha256:' + sha256(Buffer.from(audio.body, 'base64')));
      refs.add(ref.key);
    }
  }
  assert.equal(refs.size, songs.length);
  const audioBytes = songs.reduce((sum, song) => sum + Buffer.byteLength(song.body, 'base64'), 0);
  const warnings = payload.content.filter(e => e.namespace === 'resource.Effect' && e.key.includes('/areaWarning/'));
  assert.equal(warnings.length, areaEnabled ? 36 : 0);
  const altarBytes = [...altar, ...warnings].reduce((sum, entry) => sum + Buffer.byteLength(entry.body, 'base64'), 0);
  const deckBytes = mob.filter(e => e.key.startsWith('mob/8150000/')).reduce((n, e) => n + Buffer.byteLength(e.body, 'base64'), 0);
  const nonAudioBytes = report.conservativeInstallationBytes - audioBytes;
  const temporaryWarningMiB = project.temporaryBudget.nonAudioWarningMiB;
  assert.deepEqual(report.installationSize, {audioBytes, nonAudioBytes, temporaryWarningMiB,
    mobImageBytesByMap: {'200090010': deckBytes, '280030000': altarBytes},
    overWarning: nonAudioBytes > temporaryWarningMiB * 1024 ** 2});
  for (const size of [192, 512]) {
    const icon = decodePng(await readFile(resolve(projectRoot, `dist/staging/boss-battle/icons/icon-${size}.png`)));
    assert.equal(icon.width, size); assert.equal(icon.height, size);
    assert.deepEqual(icon.rgba, paintIcon(size, 'boss-battle'));
  }
});

test('movement and depth match original Free Market rules; denied publication commits nothing', () => {
  const host = createMapHost(field);
  try {
    host.publish({viewport}, () => {});
    let reference = createMovementStateForMap({...field.player, platform: field.player.zM,
      mapEnvironment: field.mapEnvironment, segments: field.footholdCollisionPlan.segments});
    for (let tick = 0; tick < 350; tick++) {
      const held = tick < 80 ? ['left'] : tick < 180 ? ['right'] : tick < 230 ? ['down'] : tick < 300 ? ['up'] : [];
      const jump = tick === 40 || tick === 100 || tick === 205;
      if (jump) held.push('south');
      const before = host.state;
      if (tick % 37 === 0) {
        assert.throws(() => host.publish({viewport, ticks: 1, held, jumpPressed: jump}, () => { throw new Error('publication rejected'); }), /publication rejected/);
        assert.equal(host.state, before);
      }
      const intent = movementIntentFromHeldForState(held);
      reference = stepMovementForMap(reference, intent, field.footholdCollisionPlan, field.ropeCollisionPlan, field.movementConfig, field.mapEnvironment,
        {jumpPressed: jump && !intent.down, jumpHeld: intent.jump, dropPressed: jump && intent.down, fieldLimit: field.mapEnvironment.fieldLimit ?? 0});
      host.publish({viewport, ticks: 1, held, jumpPressed: jump}, () => {});
      assert.deepEqual(host.state.movement, reference, `tick ${tick}`);
      const ranks = worldRanks(field, reference), originalRanks = freeMarketRanks(field, reference);
      const ordered = table => Object.keys(originalRanks).sort((a, b) => table[a] - table[b]);
      assert.deepEqual(ordered(ranks), ordered(originalRanks));
      assert.equal(new Set(Object.values(ranks)).size, Object.keys(ranks).length);
    }
    const before = host.state.movement;
    host.publish({viewport: {width: 800, height: 600}}, () => {});
    assert.equal(host.state.movement, before, 'resize does not consume a tick');
  } finally { host.close(); }
});

test('ambient NPC body and TV timing match original for 24 seconds', () => {
  const nodes = field.root.children.flatMap(n => n.children).filter(n => n.tag === 'ms-npc');
  assert.equal(nodes.length, 11);
  for (const {tick, frames} of freeMarketFrames(original.npcPlan, nodes, 1200)) {
    nodes.forEach((node, i) => {
      assert.deepEqual(ambientNpcState(node.data, tick * 20, tick), frames[i], `NPC ${i} tick ${tick}`);
    });
  }
});

test('held buttons without a press edge cannot cast repeatedly', () => {
  const idle = createMapHost(field), keys = createMapHost(field);
  try {
    for (let i = 0; i < 30; i++) {
      idle.publish({viewport, ticks: 8}, () => {});
      keys.publish({viewport, ticks: 8, held: ['west', 'east', 'north', 'skill1', 'skill2']}, () => {});
      assert.deepEqual(keys.state, idle.state);
    }
  } finally { idle.close(); keys.close(); }
});

const records = new Map(payload.content.filter(e => e.kind === 'record').map(e =>
  [e.key, JSON.parse(Buffer.from(e.body, 'base64'))]));
const resources = new Map(payload.content.filter(e => e.kind === 'resource').map(e => [
  e.namespace + '/' + e.key, {contentVersion: 'sha256:' + sha256(Buffer.from(e.body, 'base64'))}]));
const content = {
  async record(db, namespace, key) {
    assert.equal(namespace, 'struct.BossBattleField');
    return {value: records.get(key)};
  },
  async resource(db, namespace, key) { return resources.get(namespace + '/' + key); },
};
const up = {action: 'down', button: 'up'};
const signal = new AbortController().signal;

test('all five scenes use the selected CMS079 parts, equipment and locomotion', async () => {
  const parts = {head: 12000, body: 2000, hair: 38330, face: 21001, weapon: 1432010, cap: 1002502,
    coat: 1042001, glove: 1082002, pants: 1061129, shoes: 1072234, eyeAcc: 1022044, earAcc: 1032001};
  const report = JSON.parse(await readFile(resolve(projectRoot, 'dist/build-report.json')));
  assert.deepEqual(report.initialAvatar.parts, parts);
  const pages = Object.entries(parts).map(([slot, id]) =>
    [id < 1000000 ? 'part' : 'equip', slot, String(id).padStart(8, '0'), 0].join('/'));
  assert.deepEqual(payload.content.filter(e => e.namespace === 'resource.Avatar').map(e => e.key).sort(), pages.sort());
  const avatarOf = f => f.root.children.find(n => n.key === f.player.nodeKey).children[0];
  const avatar = avatarOf(field);
  assert.equal(avatar.attrs.action, 'stand2');
  assert.deepEqual(avatar.children.map(n => n.attrs.name), ['stand2', 'walk2', 'jump', 'fly', 'rope', 'ladder', 'prone', 'sit',
    'alert', 'alert3', 'burster1', 'burster2', 'rush', 'swingP1', 'swingP2']);
  assert.ok(avatar.data.expressions.hit);
  for (const clip of avatar.children.slice(0, 2)) {
    for (const frame of clip.data.clip.frames) {
      const slots = new Set(frame.layers.map(l => l.id.split(':')[0]));
      for (const slot of Object.keys(parts)) if (slot !== 'face') assert.ok(slots.has(slot), slot);
      assert.ok(!slots.has('shield'));
    }
  }
  for (const scene of records.values()) {
    assert.deepEqual(avatarOf(scene), avatar);
    assert.deepEqual(scene.locomotionActions, {stand: 'stand2', walk: 'walk2', jump: 'jump',
      swim: 'fly', climb: 'rope', prone: 'prone', sit: 'sit'});
  }
});

test('only the four reviewed pairs travel, repeated visits keep the correct floor and fresh identities', async () => {
  assert.deepEqual(field.portals.map(p => [p.name, p.sourceOrder, p.targetMap, p.targetName]), [
    ['in01', 3, '200090010', 'in00'], ['in02', 4, '280030000', 'st00'],
    ['in03', 5, '220080001', 'st00'], ['in04', 6, '230040420', 'out00'],
  ]);
  let current = field;
  const seen = new Set();
  for (let i = 0; i < 16; i++) {
    const index = Math.floor(i / 2) % 4;
    const start = current.portals[i % 2 ? 0 : index];
    const next = await prepareTravel(content, current, start, 'left', signal);
    const {host, field: dest} = next;
    try {
      assert.equal(dest.mapId, start.targetMap);
      assert.equal(Boolean(host.state.boss), ['200090010', '280030000'].includes(dest.mapId));
      if (dest.boss) {
        assert.equal(host.state.boss.time, 0);
        assert.deepEqual(host.state.boss.mobs, []);
        for (const slot of dest.boss.slots) {
          assert.ok(!seen.has(slot.key));
          seen.add(slot.key);
          const body = dest.root.children.find(n => n.key === slot.key).children[0];
          assert.deepEqual(body.data.presentation, {sceneEpoch: dest.sceneEpoch, bodyKey: body.key});
        }
      }
      assert.equal(dest.sceneEpoch, current.sceneEpoch + 1);
      assert.equal(dest.portals.length, i % 2 ? 4 : 1);
      assert.equal(dest.mapEnvironment.swim, 0);
      assert.ok(!seen.has(dest.root.key));
      seen.add(dest.root.key);
      assert.equal(host.state.movement.facing, 'left');
      assert.equal(host.state.movement.velocityX, 0);
      assert.equal(host.state.movement.velocityY, 0);
      for (let j = 0; j < 7; j++) host.publish({viewport, ticks: 8}, () => {});
      const {movement, root} = host.state;
      const check = validateFieldTree(root);
      assert.ok(check.ok, dest.mapId + ': ' + check.detail);
      assert.ok(movement.grounded);
      assert.equal(movement.contact.footholdId, (i % 2 ? [57, 56, 59, 62] : [18, 36, 25, 20])[index]);
      const exit = entrance(dest, movement, up);
      assert.equal(exit.name, start.targetName);
      assert.equal(exit.targetName, start.name);
      assert.equal(entrance(dest, movement, {...up, repeat: true}), null);
      assert.equal(entrance(dest, {...movement, grounded: false}, up), null);
      assert.equal(entrance(dest, {...movement, mode: 'climb'}, up), null);
      assert.equal(entrance(dest, {...movement, worldX: exit.x + 21}, up), null);
      if (dest.mapId === '220080001') {
        const clock = root.children.find(n => n.tag === 'ms-reactor');
        assert.equal(clock.data.frames.length, 7);
        assert.equal(clock.data.frameIndex, Math.floor(56 * 20 / 120) % 7);
      }
      current = dest;
    } finally { host.close(); }
  }
});

test('deck drops reach lower platforms but never enter the enclosed hold', () => {
  const ship = records.get('map200090010');
  const {footholdCollisionPlan, mapEnvironment} = ship;
  assert.equal(mapEnvironment.fieldLimit, 0x6207a);
  for (const [x, y, floor, landing] of [[-2, 46, 16, 18], [162, 114, 12, 9],
    [249, 69, 14, 9], [-2, 166, 18, null], [50, 166, 18, null]]) {
    const arrival = buildArrivalMovementState({x, y}, footholdCollisionPlan, {mapEnvironment, facing: 'right'});
    const host = createMapHost(ship, arrival);
    const advance = (args = {}) => host.publish({viewport, ticks: 1, ...args}, () => {}).movement;
    try {
      for (let i = 0; i < 35; i++) advance();
      assert.equal(host.state.movement.contact.footholdId, floor);
      const down = advance({held: ['down', 'south'], jumpPressed: true});
      assert.equal(down.ignoredFootholdId, landing ? floor : null);
      for (let i = 0; i < 60; i++) assert.ok(advance().worldY <= 166);
      assert.equal(host.state.movement.contact.footholdId, landing ?? floor);
      assert.equal(advance({held: ['south'], jumpPressed: true}).mode, 'jump');
      assert.equal(mapEnvironment.fieldLimit, 0x6207a);
    } finally { host.close(); }
  }
});

test('ship admits grounded Rush, moving only after a real hit and never pushing the bosses', async () => {
  const {host} = await prepareTravel(content, field, field.portals[0], 'right', signal);
  const step = (ticks, presses = []) => host.publish({ticks, presses, viewport}, () => {});
  try {
    // Rush checks a narrow vertical band. Fix the flight paths so both targets cross it on this tick.
    host.state.boss.seed = 42;
    for (let n = 0; n < 5; n++) step(8);
    const start = host.state.movement.worldX;
    const empty = step(1, ['east']);
    assert.equal(empty.action, 'rush');
    assert.deepEqual(empty.requests[0].targets, []);
    assert.equal(empty.skills.rush, null);
    for (let i = 0; i < 28; i++) step(8);
    assert.equal(host.state.movement.worldX, start);
    const hit = step(1, ['east']);
    assert.equal(hit.requests[0].targets.length, 2);
    assert.ok(hit.requests[0].targets.every(t => t.hit && !t.pushX));
    assert.equal(hit.skills.rushReadyMs, hit.requests[0].atMs + 1770);
    assert.equal(step(1).movement.worldX, start + 31);
  } finally { host.close(); }
});

test('incoming feedback uses the shared protection, impulse, frozen violet anchor and MISS rules', async () => {
  const ship = records.get('map200090010');
  const arrival = buildArrivalMovementState(ship.portals[0], ship.footholdCollisionPlan,
    {mapEnvironment: ship.mapEnvironment, facing: 'right'});
  for (const amount of [123, 0]) {
    const prior = createIncomingHitState({context: {playerId: field.player.nodeKey,
      playerSessionToken: 'boss-battle-player', sceneEpoch: 0, contextRevision: 0},
      resultRandom: createContactRandomSequence({id: 'result', words: [amount, 130]}),
      jitterRandom: createContactRandomSequence({id: 'jitter', words: [1, 0, 1, 0, 1, 0]})});
    const host = createMapHost(ship, arrival, prior);
    const step = (args = {}, publish = () => {}) => host.publish({viewport, ticks: 1, ...args}, publish);
    const body = state => state.root.children.find(n => n.key === ship.player.nodeKey);
    const number = state => state.root.children.find(n => n.key === ship.boss.incomingKey);
    try {
      for (let tick = 0; tick < 500; tick++) {
        const before = host.state;
        let denied = false;
        try {
          step({}, (_, root) => {
            if (number({root}).attrs.visible === 'true') { denied = true; throw Error('reject hit'); }
          });
        } catch (e) { if (!denied) throw e; }
        if (!denied) continue;
        assert.equal(host.state, before);
        assert.equal(before.incoming.resultRandom.cursor, 0);
        break;
      }
      const hit = step(), node = number(hit), player = body(hit);
      assert.equal(hit.incoming.protectionRemainingMs, 1480);
      assert.equal(hit.incoming.numbers[0].outcome.amount, amount);
      assert.equal(hit.incoming.resultRandom.cursor, 1);
      assert.equal(hit.incoming.jitterRandom.cursor, amount ? 3 : 0);
      assert.equal(hit.incoming.alertRemainingMs, amount ? 4980 : 0);
      assert.equal(player.children[0].attrs.expression, amount ? 'hit' : 'default');
      assert.equal(player.attrs['body-tint'], amount ? '#808080' : '#ffffff');
      assert.equal(hit.movement.velocityY, amount ? -270 : 0);
      assert.equal(Math.abs(hit.movement.velocityX), amount ? 270 : 0);
      assert.equal(node.attrs.visible, 'true');
      assert.ok(node.data.glyphs.every(g => g.resource.key.startsWith('basic/NoViolet')));
      if (!amount) assert.equal(node.data.glyphs[0].resource.key, 'basic/NoViolet0/Miss');
      for (let n = 0; n < 48; n++) {
        const next = step();
        assert.equal(number(next).attrs['world-x'], node.attrs['world-x']);
        assert.equal(number(next).attrs['world-y'], node.attrs['world-y']);
        assert.equal(next.incoming.resultRandom.cursor, 1);
      }
      const settled = step();
      assert.equal(number(settled).attrs.visible, 'false');
      assert.equal(body(settled).children[0].attrs.action, amount ? 'alert' : 'stand2');
      for (let i = 0; i < 25; i++) step();
      assert.equal(host.state.incoming.protectionRemainingMs, 0);
      assert.equal(body(host.state).children[0].attrs.expression, 'default');
      assert.equal(body(host.state).attrs['body-tint'], '#ffffff');
      const back = await prepareTravel(content, ship, ship.portals[0], 'left', signal, host.state.incoming);
      try {
        assert.equal(back.host.state.incoming.numbers.length, 0);
        assert.equal(back.host.state.incoming.alertRemainingMs, amount ? 3500 : 0);
        for (let i = 0; i < 22; i++) back.host.publish({viewport, ticks: 8}, () => {});
        assert.equal(body(back.host.state).children[0].attrs.action, 'stand2');
      } finally { back.host.close(); }
    } finally { host.close(); }
  }
});

test('ordinary hits win over simultaneous contact and only positive outcomes attach an effect', () => {
  const ship = records.get('map200090010');
  const movement = buildArrivalMovementState(ship.portals[0], ship.footholdCollisionPlan,
    {mapEnvironment: ship.mapEnvironment, facing: 'right'});
  const {worldX, worldY} = movement, current = {worldX, worldY};
  const player = {targetId: ship.player.nodeKey, frame: {facing: 'right', contactRects: [],
    mainRect: {left: -22, top: -65, right: 22, bottom: 0}},
    motion: {previous: current, current, discontinuous: false}, numberAnchor: {worldX, worldY: worldY - 70}};
  for (const amount of [0, 55]) {
    const state = createIncomingHitState({context: {playerId: ship.player.nodeKey, playerSessionToken: 'test',
      sceneEpoch: ship.sceneEpoch, contextRevision: 1}, admission: 'ready',
      resultRandom: createContactRandomSequence({id: 'result', words: [amount]}),
      jitterRandom: createContactRandomSequence({id: 'jitter', words: [1, 0]})});
    const mobs = ship.boss.slots.map(({key, templateId}) => ({...current, key, templateId, hp: 100000,
      action: 'fly', frameIndex: 0, facing: 'left', castSerial: 0}));
    const previous = structuredClone({mobs});
    Object.assign(mobs[1], {action: 'attack2', castFacing: 'left', castSerial: 1,
      impact: {sourcePoint: current, action: 'attack2', castSerial: 1, sourceType: 0,
        intersection: {kind: 'ordinary-rectangle'}}});
    const result = receive(state, previous, {mobs, time: 720, hits: 0}, ship, player, movement);
    const [{outcome}] = result.incoming.numbers;
    assert.equal(outcome.sourceKind, 'ordinary');
    assert.equal(outcome.sourceInstanceId, mobs[1].key);
    assert.equal(outcome.amount, amount);
    const cue = incomingSound(ship, {mobs, time: 720}, result.outcome, movement);
    assert.equal(cue?.data.clip, amount ? 'CharDam2' : undefined);
    assert.equal(incomingSound(ship, {mobs}, {...outcome, sourceKind: 'contact'}, movement), undefined);
    if (amount) assert.equal(incomingSound(ship, {mobs, time: 720}, {...outcome, action: 'attack1'}, movement).data.clip, 'CharDam1');
    if (amount) assert.deepEqual(mobs[1].hit, {worldX, worldY: worldY - 32.5, name: 'attack2', facing: 'left', at: 720});
    else assert.equal(mobs[1].hit, undefined);
  }
});

test('ship flight uses the original frame clock and rolls back a failed publication', async () => {
  const {field: ship, host} = await prepareTravel(content, field, field.portals[0], 'right', signal);
  try {
    const body = () => host.state.root.children.find(n => n.key === ship.boss.slots[0].key).children[0];
    assert.equal(body().tag, 'ms-mob');
    assert.equal(body().data.auxiliaryResources.length, 25);
    assert.deepEqual(Object.keys(body().data.actions), ['fly','stand','attack1','attack2','hit1','die1']);
    assert.deepEqual(ship.boss.templates['8150000'].geometry.fly[0].lt, [-70, -140]);
    const before = host.state;
    assert.throws(() => host.publish({viewport, ticks: 8}, () => { throw Error('denied'); }), /denied/);
    assert.equal(host.state, before);
    function advance(ticks) {
      for (;ticks > 0; ticks -= 8) host.publish({viewport, ticks: Math.min(ticks, 8)}, () => {});
    }
    assert.deepEqual(host.state.boss.ship, {x:585, y:-321, opacity:0});
    advance(50);
    assert.deepEqual(host.state.boss.ship, {x:535, y:-271, opacity:128});
    advance(50);
    assert.deepEqual(host.state.boss.ship, {x:485, y:-221, opacity:255});
    advance(149);
    assert.equal(host.state.boss.mobs.length, 0);
    advance(1);
    assert.deepEqual(host.state.boss.mobs.map(m => [m.worldX, m.worldY, m.hp, m.mp]),
      [[339,155,100000,500], [339,155,100000,500]]);
    for (let i = 1; i <= 42; i++) {
      host.publish({viewport, ticks: 1}, () => {});
      const frame = [90, 190, 300, 420].findIndex(end => i * 20 % 420 < end);
      assert.equal(Number(body().attrs['frame-index']), frame);
      assert.equal(host.state.boss.mobs[0].frameIndex, frame);
    }
  } finally { host.close(); }
});

test('two live receivers take independent damage, counterattack, die and stay dead until re-entry', async () => {
  const {field: ship, host} = await prepareTravel(content, field, field.portals[0], 'right', signal);
  const seen = new Set(), cues = [];
  const keys = new Set(sceneAudio(ship).children.map(n => n.key));
  const emit = cue => {
    assert.ok(keys.has(cue.targetKey));
    cues.push(cue.data);
  };
  const advance = (ticks, presses = []) => {
    const strikes = [];
    while (ticks > 0) {
      const step = Math.min(8, ticks);
      const {boss, requests} = host.publish({ticks: step, viewport, presses}, () => {}, emit);
      presses = [];
      strikes.push(...requests);
      for (const m of boss.mobs) {
        seen.add(m.action);
        if (m.ball) seen.add('projectile');
      }
      ticks -= step;
    }
    return strikes;
  };
  try {
    advance(250);
    const original = host.state.boss;
    advance(30);
    assert.ok(host.state.boss.mobs.every(m => m.worldX < ship.boss.slots[0].x));
    advance(31, ['rightTrigger']);
    const active = host.state;
    const reject = () => { throw Error('rollback'); };
    assert.throws(() => host.publish({ticks: 1, viewport}, reject, emit), /rollback/);
    assert.deepEqual(cues.map(c => c.clip), ['1311001']);
    assert.equal(host.state, active);
    const [strike] = advance(1);
    assert.deepEqual(cues.map(c => c.clip), ['1311001', 'Damage', 'Damage']);
    assert.equal(strike.targets.length, 2);
    for (const target of strike.targets) {
      assert.equal(target.damage.length, 3);
      assert.ok(target.damage.every(n => n >= 2000 && n <= 4000 && Number.isInteger(n)));
      assert.equal(target.pushX, 0);
      assert.equal(host.state.boss.mobs.find(m => m.key === target.key).hp,
        100000 - target.damage.reduce((sum, n) => sum + n, 0));
    }
    assert.equal(host.state.boss.numbers.length, 6);
    assert.ok(validateFieldTree(host.state.root).ok);
    assert.deepEqual(original.mobs.map(m => m.hp), [100000, 100000]);
    advance(500);
    assert.ok(host.state.boss.hits > 0);
    assert.ok(seen.has('attack1') && seen.has('projectile') && seen.has('attack2'));
    for (let i = 0; i < 55 && host.state.boss.mobs.some(m => m.hp); i++) {
      const [request] = advance(80, ['north']);
      assert.ok(request.targets.every(t => t.damage.length === 1));
    }
    assert.ok(seen.has('die1'));
    advance(600);
    for (const clip of ['Attack1', 'Attack2']) assert.ok(cues.some(c => c.clip === clip));
    assert.equal(cues.filter(c => c.clip === 'Die').length, 2);
    assert.equal(new Set(cues.map(c => c.eventId)).size, cues.length);
    assert.ok(host.state.boss.mobs.every(m => !m.hp && m.retired));
    assert.ok(host.state.root.children.filter(n => n.children[0]?.tag === 'ms-mob').every(n => n.attrs.visible === 'false'));
    assert.equal(advance(80, ['north'])[0].targets.length, 0);
    const back = await prepareTravel(content, ship, ship.portals[0], 'right', signal);
    const again = await prepareTravel(content, back.field, field.portals[0], 'right', signal);
    try {
      assert.equal(back.host.state.boss, null);
      assert.deepEqual(again.host.state.boss.mobs, []);
      assert.equal(again.host.state.boss.time, 0);
      assert.notEqual(again.field.boss.slots[0].key, ship.boss.slots[0].key);
    } finally { back.host.close(); again.host.close(); }
  } finally { host.close(); }
});

test('ship preparation verifies attack artwork even while the boss is idle', async () => {
  const bad = {...content, async resource(db, ns, key) {
    if (key === 'mob/8150000/attack1/ball/0') return {contentVersion: 'bad'};
    return content.resource(db, ns, key);
  }};
  await assert.rejects(prepareTravel(bad, field, field.portals[0], 'left', signal), /Changed scene resource mob/);
});

test('temporary size target warns without blocking more arenas or double counting a repeated boss', () => {
  const size = installationSize([{namespace: 'resource.Mob', key: 'mob/42/stand/0', body: 'AQID'}],
    32 * 1024 ** 2, [{mapId: 'new', bosses: ['42', '42']}], {nonAudioWarningMiB: 24});
  assert.equal(size.overWarning, true);
  assert.equal(size.mobImageBytesByMap.new, 3);
  assert.throws(() => installationSize([], 0, [], {nonAudioWarningMiB: -1}), /budget/);
});

test('altar HP scale and per-line reaction threshold are independent', () => {
  for (const hpDivisor of [250, 500]) {
    const balance = hitThreshold => altarBalance({hpDivisor, hitThreshold}, {min: 2100, max: 4000});
    assert.deepEqual(balance('minDamage'), {hpDivisor, pushed: 2100});
    assert.deepEqual(balance(50000), {hpDivisor, pushed: 50000});
    for (const invalid of [0, -1, 0.5, 'unknown']) assert.throws(() => balance(invalid), /hitThreshold/);
  }
  assert.throws(() => altarBalance({hpDivisor: 0, hitThreshold: 100}, project.playerDamage), /hpDivisor/);
  const arena = structuredClone(records.get('map280030000'));
  const slot = arena.boss.slots[0];
  arena.boss.templates[slot.templateId].info.pushed = 3000;
  const mob = {key: slot.key, templateId: slot.templateId, part: 'arm', action: 'stand',
    frameIndex: 0, hp: 20000, worldX: 0, worldY: 0, facing: 'left'};
  const state = {time: 0, seed: 1, mobs: [mob], numbers: [], phase: 'arms'};
  const hit = (serial, damage) => settle(state, {serial, targets: [{key: slot.key, hit: true, damage}]}, arena);
  hit(1, [2999, 2999, 2999]);
  assert.equal(mob.action, 'stand');
  hit(2, [3000]);
  assert.equal(mob.action, 'hit1');
});

test('HUD adapter publishes detached snapshots only for the altar and only when changed', () => {
  const arena = records.get('map280030000');
  const before = {phase: 'arms', stage: 0, mobs: []};
  const after = {phase: 'arms', stage: 0, mobs: [{part: 'arm', hp: 1}]};
  assert.equal(bossHudRoot(field, null), null);
  assert.equal(bossHudPatch(records.get('map200090010'), before, after), null);
  const root = bossHudRoot(arena, before);
  assert.equal(root.data.status.count, 8);
  assert.equal(bossHudPatch(arena, before, before), null);
  const patch = bossHudPatch(arena, before, after);
  assert.equal(patch.key, root.key);
  assert.deepEqual(patch.data.set.status, {phase: 'arms', stage: 0, count: 1, total: 8});
  patch.data.set.status.count = 0;
  assert.equal(bossHudRoot(arena, after).data.status.count, 1);
});

test('altar keeps five depth bands, three distinct cores and reviewed arm clips', async () => {
  const altar = records.get('map280030000');
  const {slots, numbers, event} = altar.boss;
  assert.deepEqual(event, {kind: 'altar', hpDivisor: altarConfig.hpDivisor, armCastIntervalMs: altarConfig.armCastIntervalMs, cores: altarIds.slice(8)});
  const templates = slots.map(slot => altar.boss.templates[slot.templateId]);
  assert.deepEqual(templates.map(t => ({hp: t.info.maxHP, heal: t.info.hpRecovery})), stats);
  assert.ok(templates.every(t => t.info.pushed === threshold));
  assert.deepEqual(templates.slice(8).map(t => t.info.revive), ['8800001', '8800002', undefined]);
  assert.deepEqual(templates.slice(8).map(t => t.fadeDeath), [false, false, true]);
  assert.equal(sceneAudio(altar).children.filter(n => n.attrs.group === 'mob').length, 11);
  assert.deepEqual(slots.map(s => s.templateId), altarIds);
  assert.equal(numbers.length, 7);
  const images = new Map();
  for (const [index, slot] of slots.entries()) {
    assert.deepEqual([slot.x, slot.y], [-10, -216]);
    assert.equal(slot.orderKey.primary, -1073741824 + 150000 + 29985 + Math.min(4, Math.floor(index / 2)));
    const node = altar.root.children.find(n => n.key === slot.key).children[0];
    assert.equal(node.data.mirroring, 'fixed');
    if (slot.part === 'arm') {
      const {hit1, die1} = node.data.actions;
      assert.equal(hit1.frames[0].durationMs, 600);
      assert.equal(die1.frames.length, 20);
      assert.equal(die1.frames.reduce((sum, frame) => sum + frame.durationMs, 0), 2390);
    } else {
      const {hit1, die1} = node.data.actions;
      assert.equal(hit1.frames[0].durationMs, 600);
      assert.equal(die1.frames.reduce((sum, f) => sum + f.durationMs, 0), index === 10 ? 2220 : 1200);
    }
    const {frames, playback} = node.data.actions.stand;
    assert.equal(playback.mode, 'loop');
    assert.equal(frames.length, 8);
    const path = resolve(projectRoot, 'research/bosses/zakum', slot.templateId + '.json');
    const {stand} = JSON.parse(await readFile(path)).mob;
    for (const [i, frame] of frames.entries()) {
      const {origin, delay, canvas} = stand[i];
      assert.deepEqual([frame.origin, frame.durationMs, frame.width, frame.height], [origin, delay, canvas.w, canvas.h]);
      const ref = frame.resource;
      assert.ok(ref.key.startsWith('mob/' + slot.templateId + '/stand/'));
      assert.equal(ref.contentVersion, resources.get('resource.Mob/' + ref.key).contentVersion);
      if (images.has(ref.key)) assert.equal(images.get(ref.key).rgba, canvas.rgba);
      if (index <= 8) images.set(ref.key, canvas);
    }
  }
  assert.equal(images.size, 51);
  assert.equal([...images.values()].reduce((bytes, c) => bytes + 4 * c.w * c.h, 0), 11190588);
  for (const id of [70, 139, 144]) {
    const floor = altar.footholdCollisionPlan.segments.find(s => s.id === id);
    const ranks = worldRanks(altar, floor);
    const parts = slots.map(s => Number(ranks[s.key]));
    assert.ok(parts.every((rank, i) => !i || rank > parts[i - 1]));
    const actor = Number(ranks[altar.player.nodeKey]);
    if (id === 70) {
      const reactor = altar.root.children.find(n => n.tag === 'ms-reactor');
      assert.ok(parts.at(-1) < Number(ranks[reactor.key]) && Number(ranks[reactor.key]) < actor);
    } else assert.ok(actor < parts[0]);
  }
});

test('altar load retry and idle rollback preserve eight eligible arms and a protected core', async () => {
  const bad = {...content, async resource(db, ns, key) {
    if (key === 'mob/8800003/die1/19') return {contentVersion: 'changed'};
    return content.resource(db, ns, key);
  }};
  const portal = field.portals[1];
  await assert.rejects(prepareTravel(bad, field, portal, 'right', signal), /Changed scene resource mob/);
  const {host} = await prepareTravel(content, field, portal, 'right', signal);
  try {
    const advance = (ticks, presses = []) => host.publish({viewport, ticks, presses}, () => {});
    const initial = advance(1);
    assert.equal(initial.boss.mobs.length, 11);
    assert.equal(initial.boss.mobs.filter(m => !m.hidden).length, 9);
    assert.deepEqual(altarStatus(records.get('map280030000').boss, initial.boss),
      {phase: 'arms', stage: 0, count: 8, total: 8});
    assert.ok(initial.boss.mobs.every(m => m.frameIndex === 0));
    assert.throws(() => host.publish({viewport, ticks: 5}, () => { throw Error('retry'); }), /retry/);
    assert.equal(host.state, initial);
    assert.deepEqual(advance(5).boss.mobs.filter(m => !m.hidden).map(m => m.frameIndex), [0, 0, 0, 0, 0, 0, 0, 0, 1]);
    assert.ok(advance(2).boss.mobs.every(m => m.hidden ? m.frameIndex === 0 : m.frameIndex === 1));
    const requests = [];
    for (let i = 0; i < 13; i++) requests.push(...advance(8, i === 1 ? ['north'] : []).requests);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].targets.map(t => t.key.split(':')[1]).sort(), ['8800003','8800005','8800007','8800009']);
    assert.equal(host.state.boss.mobs[8].hp, undefined);
    assert.equal(host.state.boss.hits, 0);
    assert.ok(host.state.boss.mobs.every(m => m.action === 'stand' && m.worldX === -10 && m.worldY === -216));
    assert.ok(validateFieldTree(host.state.root).ok);
  } finally { host.close(); }
});

test('arm hit boxes use the current frame, nearest intersecting region and one receipt per arm', () => {
  const altar = records.get('map280030000');
  const host = createMapHost(altar, buildArrivalMovementState(altar.portals[0], altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
  try {
    const {boss} = host.publish({ticks: 1, viewport}, () => {});
    const {receivers: parts} = receivers(boss, altar.boss);
    assert.equal(parts.length, 8);
    const select = (rect, maxTargets = 3, pool = parts) => resolveTargets({id: '1311001',
      originX: 292, originY: -327, rect, maxTargets, lines: 3}, pool, () => 3000);
    const strike = {left: 142, right: 276, top: -397, bottom: -327};
    // At foothold 139, arm 4 is reachable only through its extra box.
    const hits = select(strike);
    assert.deepEqual(hits.map(h => h.key).sort(), [3, 5, 7].map(i => parts[i].key));
    assert.equal(select(strike, 1)[0].key, parts[7].key);
    assert.ok(hits.every(h => h.damage.length === 3 && h.pushX === 0));
    const all = {left: -500, right: 500, top: -700, bottom: 0};
    assert.equal(select(all, 15).length, 8);
    // Inside the enclosing hull but outside both rectangles, including a touching edge.
    assert.equal(select({left: -58, right: -30, top: -570, bottom: -530}, 1, [parts[0]]).length, 0);
    const next = structuredClone(boss);
    next.mobs[7].hp = 1;
    settle(next, {serial: 1, targets: hits}, altar);
    assert.equal(next.mobs[7].hp, 0);
    assert.equal(next.mobs[7].action, 'die1');
    assert.equal(next.mobs[5].hp, stats[5].hp - 9000);
    assert.equal(next.mobs[3].hp, stats[3].hp - 9000);
    assert.equal(next.mobs[8].hp, undefined);
    assert.equal(receivers(next, altar.boss).receivers.length, 7);
  } finally { host.close(); }
});

function armHost(altar, x = -399) {
  return createMapHost(altar, buildArrivalMovementState({x, y: -211}, altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
}

test('eight rectangular arm attacks use reviewed frames, MP and release times in fixed slot order', () => {
  const altar = structuredClone(records.get('map280030000'));
  const plan = altar.boss;
  plan.event.armCastIntervalMs = 2400;
  const sources = Object.values(plan.templates).map(t => ({...t, actions: t.geometry, audio: t.sounds}));
  configureAltarAttacks(sources, {radiusMode: 'off', areaMode: 'off'});
  const nodes = new Map(altar.root.children.flatMap(n => n.children.map(c => [c.key, c])));
  const host = armHost(altar);
  try {
    const player = {frame: {mainRect: {left: -10, right: 10, top: -50, bottom: 0}, facing: 'right'},
      motion: {current: {worldX: -10, worldY: -230}}};
    let state = structuredClone(host.publish({ticks: 1, viewport}, () => {}).boss);
    const advance = () => state = stepBoss(state, altar, nodes, host.state.movement, player);
    assert.deepEqual(plan.slots.map(s => Object.keys(plan.templates[s.templateId].attacks)),
      [['attack1','attack2'], ['attack1','attack2'], ['attack1'], ['attack2'], [], [], ['attack1'], ['attack1'], ['attack1','attack2'], ['attack1','attack2'], ['attack1','attack2']]);
    const data = i => nodes.get(plan.slots[i].bodyKey).data.actions;
    assert.equal(data(2).attack1.frames.length, 45);
    assert.equal(data(2).attack1.frames.reduce((ms, f) => ms + f.durationMs, 0), 4710);
    assert.deepEqual(data(7).attack1.frames.map(f => f.durationMs), data(6).attack1.frames.map(f => f.durationMs));
    const launches = [], impacts = [];
    const expected = [[0, 1, 1160], [1, 1, 1160], [2, 1, 1840], [3, 2, 700],
      [6, 1, 1660], [7, 1, 800], [0, 2, 2020], [1, 2, 1160]];
    while (state.time < 2420 + expected.length * plan.event.armCastIntervalMs - 20) {
      const prev = state;
      advance();
      for (const [j, mob] of state.mobs.entries()) {
        if (mob.castSerial > prev.mobs[j].castSerial) {
          const attack = plan.templates[mob.templateId].attacks[mob.action];
          assert.equal(mob.mp, prev.mobs[j].mp - (attack.conMP ?? 0));
          assert.equal(mob.facing, 'left');
          launches.push(state.time);
        }
        if (mob.impact) {
          assert.equal(mob.impact.sourceType, 0);
          assert.equal(mob.impact.castSerial, mob.castSerial);
          impacts.push([j, Number(mob.impact.action.at(-1)), mob.elapsedMs]);
          mob.impact = null;
        }
      }
    }
    assert.deepEqual(launches, expected.map((_, i) => 2420 + i * plan.event.armCastIntervalMs));
    assert.deepEqual(impacts, expected);
  } finally { host.close(); }
});

function altarTarget(worldX, worldY) {
  return {frame: {mainRect: {left: -10, right: 10, top: -50, bottom: 0}, facing: 'right'},
    motion: {current: {worldX, worldY}}};
}

test('the signed arm pair rechecks the circle at 800 ms and never spawns a projectile', {skip: !radiusEnabled}, () => {
  const altar = structuredClone(records.get('map280030000'));
  const {slots, templates, event} = altar.boss;
  const data = i => altar.root.children.find(n => n.key === slots[i].key).children[0].data.actions;
  assert.deepEqual(data(7).attack2.frames.map(f => f.durationMs), data(6).attack2.frames.map(f => f.durationMs));
  for (const index of [6, 7]) {
    const slot = slots[index], template = templates[slot.templateId];
    const attack = template.attacks.attack2;
    const side = index === 6 ? -1 : 1;
    assert.deepEqual(attack.range, {sp: [214 * side, -39], r: -1000 * side});
    template.attacks = {attack2: attack};
    const x = slot.x + 214 * side, y = slot.y - 39;
    function cast(start, end = start) {
      const mob = createMonster(slot, template, 0, event);
      const state = {time: 2400};
      for (let i = 0; i <= 40; i++) {
        stepMonster(state, mob, altar, data(index), {}, altarTarget(i === 40 ? end : start, y + 20));
        assert.ok(!mob.ball);
        if (i < 40) assert.ok(!mob.impact);
        state.time += 20;
      }
      return mob;
    }
    const near = x + side * 80, opposite = x - side * 80;
    attack.radiusMode = 'directional';
    const hit = cast(near);
    assert.equal(hit.impact.intersection.kind, 'ordinary-circle');
    assert.equal(hit.impact.sourceType, 1);
    assert.equal(hit.mp, template.info.maxMP - 10);
    assert.equal(cast(opposite).castSerial, 0);
    assert.ok(!cast(near, opposite).impact);
    assert.equal(cast(x + side * 1010).castSerial, 0);
    assert.ok(cast(x + side * 1009).impact);
    attack.radiusMode = 'absolute';
    assert.ok(cast(opposite).impact);
  }
});

test('arm 4 and all three cores lock six ground columns and recheck the same areas once', {skip: !areaEnabled}, () => {
  const altar = records.get('map280030000');
  const {templates, slots, event, onDemand} = altar.boss;
  for (const index of [3, 8, 9, 10]) {
    const slot = slots[index], template = templates[slot.templateId];
    const core = index >= 8, name = core ? 'attack3' : 'attack1';
    const attack = template.attacks[name];
    assert.equal(attack.type, 3);
    assert.equal(attack.attackAfter, core ? 2560 : 3280);
    assert.equal(attack.warningMs, core ? 3100 : 3010);
    assert.deepEqual(attack.ground.map(a => a.worldX), Array.from({length: 11}, (_, i) => -550 + 120 * i));
    assert.ok(attack.ground.every(a => a.worldY >= -218 && a.worldY <= -210));
    const actions = altar.root.children.find(n => n.key === slot.key).children[0].data.actions;
    const mob = createMonster(slot, template, 0, event);
    Object.assign(mob, {hp: template.info.maxHP, mp: template.info.maxMP, hidden: false, locked: false});
    const state = {time: 2400, seed: 42, mobs: [mob], numbers: []};
    const tick = (m, x, y) => stepMonster(state, m, altar, actions, {}, altarTarget(x, y), true, name);
    tick(mob, 0, -210);
    assert.equal(state.seed, 42);
    assert.equal(mob.action, name);
    assert.equal(mob.mp, template.info.maxMP - 10);
    assert.equal(new Set(mob.areas.map(a => a.worldX)).size, 6);
    const chosen = mob.areas;
    const first = chosen.reduce((a, b) => a.worldX < b.worldX ? a : b);
    const {worldX: x, worldY: y} = first;
    const safe = attack.ground.find(a => !chosen.includes(a));
    while (mob.elapsedMs < attack.attackAfter - 20) {
      state.time += 20;
      tick(mob, x, y);
      assert.equal(mob.areas, chosen);
      assert.ok(!mob.impact);
    }
    if (core && index > 8) {
      const body = onDemand[slot.templateId][name].body;
      assert.equal(mob.frameIndex, body.frames.length - 1);
      assert.equal(bodyElapsed(mob, body), index === 9 ? 2399 : 1599);
    }
    for (const [px, py] of [[safe.worldX, safe.worldY], [x - 70, y], [x, y - 150], [x, -422]]) {
      const moved = {...mob};
      tick(moved, px, py);
      assert.ok(!moved.impact);
    }
    const interrupt = (m, amount) => settle({...state, mobs: [m], numbers: []},
      {serial: 1, targets: [{key: m.key, hit: true, damage: [amount]}]}, altar);
    const stopped = {...mob, hp: threshold + 1};
    interrupt(stopped, threshold);
    tick(stopped, x, y);
    assert.equal(stopped.areas, undefined);
    assert.ok(!stopped.impact);
    tick(mob, x, y - 149);
    assert.equal(mob.impact.sourceType, 3);
    assert.equal(mob.impact.castSerial, 1);
    const killed = {...mob};
    interrupt(killed, killed.hp);
    assert.equal(killed.impact, null);
    assert.equal(killed.areas, undefined);
    mob.impact = null;
    while (mob.action === name) {
      tick(mob, x, y);
      assert.ok(!mob.impact);
      assert.ok(mob.elapsedMs < 5100);
    }
    assert.equal(mob.areas, undefined);
  }
});

test('zone selection is transactional, projects six markers, and submits one rectangle across a seam', {skip: !areaEnabled}, () => {
  const altar = structuredClone(records.get('map280030000'));
  const slot = altar.boss.slots[3];
  for (const [id, template] of Object.entries(altar.boss.templates)) {
    template.info.bodyAttack = 0;
    if (id !== slot.templateId) template.attacks = {};
  }
  // Exactly six available columns guarantee both neighbors of -10 in every random draw.
  const attack = altar.boss.templates[slot.templateId].attacks.attack1;
  attack.ground = attack.ground.slice(2, 8);
  const host = armHost(altar, -10);
  const send = ticks => host.publish({ticks, viewport}, () => {});
  const warnings = s => s.root.children.filter(n => n.key.includes(':warning:') && n.attrs.visible === 'true');
  try {
    for (let i = 0; i < 15; i++) send(8);
    const before = host.state;
    assert.throws(() => host.publish({ticks: 1, viewport}, () => { throw Error('reject areas'); }), /reject areas/);
    assert.equal(host.state, before);
    assert.equal(before.boss.areaSeed, undefined);
    const start = send(1);
    assert.equal(start.boss.seed, before.boss.seed);
    assert.ok(Number.isInteger(start.boss.areaSeed));
    const areas = start.boss.mobs[3].areas;
    for (let i = 0; i < 12; i++) send(8);
    const markers = warnings(host.state);
    assert.deepEqual(markers.map(n => [+n.attrs['world-x'], +n.attrs['world-y']]), areas.map(a => [a.worldX, a.worldY]));
    assert.ok(markers.every(n => Number(n.attrs['frame-index']) > 0));
    assert.ok(validateFieldTree(host.state.root).ok);
    for (let i = 0; i < 8; i++) send(8);
    assert.equal(host.state.boss.hits, 0);
    assert.equal(warnings(host.state).length, 0);
    const released = send(4);
    assert.equal(released.boss.hits, 1);
    assert.equal(released.incoming.numbers[0].outcome.action, 'attack1');
    assert.equal(released.incoming.numbers[0].outcome.sourceInstanceId, slot.key);
    assert.equal(send(8).boss.hits, 1);
  } finally { host.close(); }
});

test('arm wind-up rolls back, releases once, rechecks the target and cancels on interruption or death', () => {
  const altar = bindScene(structuredClone(records.get('map280030000')), 42);
  altar.boss.templates['8800003'].info.pushed = 3000;
  const host = armHost(altar);
  const cues = [];
  const send = (ticks, reject = false) => host.publish({ticks, viewport}, () => {
    if (reject) throw Error('rejected');
  }, cue => cues.push(cue.data.clip));
  try {
    for (let i = 0; i < 15; i++) send(8);
    const before = host.state;
    assert.throws(() => send(1, true), /rejected/);
    assert.equal(host.state, before);
    assert.deepEqual(cues, []);
    assert.equal(send(1).boss.mobs[0].action, 'attack1');
    assert.deepEqual(cues, ['Attack1']);
    for (let i = 0; i < 7; i++) send(8);
    const pending = send(1);
    assert.equal(pending.boss.mobs[0].elapsedMs, 1140);
    assert.equal(pending.boss.hits, 0);
    assert.throws(() => send(1, true), /rejected/);
    assert.equal(host.state, pending);
    assert.deepEqual(cues, ['Attack1']);
    const released = send(1);
    const result = released.incoming.numbers[0].outcome;
    assert.equal(result.sourceKind, 'ordinary');
    assert.equal(result.sourceInstanceId, altar.boss.slots[0].key);
    assert.equal(result.action, 'attack1');
    assert.ok(validateFieldTree(released.root).ok);
    if (result.kind === 'damage') {
      const key = altar.boss.slots[0].effects['attack1:hit'];
      assert.equal(released.root.children.find(n => n.key === key).attrs.visible, 'true');
    }
    assert.equal(send(8).boss.hits, 1);
    assert.equal(cues.filter(c => c === 'Attack1').length, 1);
    const nodes = new Map(altar.root.children.flatMap(n => n.children.map(c => [c.key, c])));
    const tick = (boss, worldX) => stepBoss(boss, altar, nodes, pending.movement,
      {frame: {mainRect: {left: -10, right: 10, top: -50, bottom: 0}, facing: 'left'},
        motion: {current: {worldX, worldY: -230}}});
    assert.ok(!tick(pending.boss, 1200).mobs[0].impact);
    const hit = (boss, amount) => settle(boss, {serial: 1, targets: [{key: boss.mobs[0].key, hit: true, damage: [amount]}]}, altar);
    const interrupted = structuredClone(pending.boss);
    hit(interrupted, 3000);
    assert.equal(interrupted.mobs[0].action, 'hit1');
    assert.ok(!tick(interrupted, -399).mobs[0].impact);
    const killed = tick(pending.boss, -399);
    assert.ok(killed.mobs[0].impact);
    hit(killed, killed.mobs[0].hp);
    assert.equal(killed.mobs[0].action, 'die1');
    assert.equal(killed.mobs[0].impact, null);
  } finally { host.close(); }
});

test('arm 4 hit follows knockback while an ordinary unattached hit stays at the impact point', () => {
  for (const index of [0, 3]) {
    const altar = structuredClone(records.get('map280030000'));
    const slot = altar.boss.slots[index];
    const action = index === 3 ? 'attack2' : 'attack1';
    for (const [id, template] of Object.entries(altar.boss.templates)) {
      template.info.bodyAttack = 0;
      if (id !== slot.templateId) template.attacks = {};
      else template.attacks = {[action]: template.attacks[action]};
    }
    const prior = createIncomingHitState({context: {playerId: altar.player.nodeKey,
      playerSessionToken: 'boss-battle-player', sceneEpoch: 0, contextRevision: 0},
      resultRandom: createContactRandomSequence({id: 'result', words: [55]}),
      jitterRandom: createContactRandomSequence({id: 'jitter', words: [1, 0]})});
    const host = createMapHost(altar, buildArrivalMovementState({x: -175, y: -211}, altar.footholdCollisionPlan,
      {mapEnvironment: altar.mapEnvironment, facing: 'right'}), prior);
    const send = ticks => host.publish({ticks, viewport}, () => {});
    const effect = state => state.root.children.find(n => n.key === slot.effects[action + ':hit']).attrs;
    try {
      let ticks = 121 + (index === 3 ? 35 : 58);
      while (ticks > 8) { send(8); ticks -= 8; }
      const first = send(ticks);
      assert.equal(first.incoming.numbers[0].outcome.action, action);
      assert.equal(effect(first).visible, 'true');
      const initialX = effect(first)['world-x'];
      const moved = send(8);
      assert.notEqual(moved.movement.worldX, first.movement.worldX);
      assert.equal(effect(moved)['world-x'] !== initialX, index === 3);
      assert.equal(effect(first)['world-x'], initialX);
      for (let i = 0; i < 4; i++) send(8);
      assert.equal(effect(host.state).visible, 'false');
    } finally { host.close(); }
  }
});

test('live arms deal contact damage until the lethal tick, and only living arms regenerate', () => {
  const altar = structuredClone(records.get('map280030000'));
  // Isolate contact and passive recovery from the separate ordinary cast tests.
  for (const template of Object.values(altar.boss.templates)) template.attacks = {};
  const create = x => createMapHost(altar, buildArrivalMovementState({x, y: -211}, altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
  const touched = create(-174);
  try {
    const state = touched.publish({viewport, ticks: 1}, () => {});
    assert.equal(state.boss.hits, 1);
    assert.equal(state.incoming.numbers[0].outcome.sourceInstanceId, altar.boss.slots[6].key);
  } finally { touched.close(); }

  // Use a release on the first tick to prove same-tick contact suppression.
  altar.skillSet.definitions['1311006'].nodes[0].atMs = 20;
  altar.boss.templates['8800009'].info.maxHP = 1;
  const host = create(-174);
  try {
    const first = host.publish({viewport, ticks: 1, presses: ['north']}, () => {});
    assert.equal(first.boss.hits, 0);
    assert.equal(first.boss.mobs[6].hp, 0);
    assert.equal(first.boss.mobs[6].action, 'die1');
    assert.equal(first.boss.mobs[0].action, stats[0].hp - first.boss.mobs[0].hp >= threshold ? 'hit1' : 'stand');
    for (let i = 0; i < 31; i++) host.publish({viewport, ticks: 8}, () => {});
    const before = host.publish({viewport, ticks: 1}, () => {}).boss;
    assert.equal(before.mobs[0].hp, first.boss.mobs[0].hp);
    const after = host.publish({viewport, ticks: 1}, () => {}).boss;
    assert.equal(after.mobs[0].hp, before.mobs[0].hp + stats[0].heal);
    assert.equal(after.mobs[6].hp, 0);
    assert.ok(after.mobs[6].retired);
    assert.equal(after.mobs[0].action, 'stand');
    assert.equal(after.hits, 0);
  } finally { host.close(); }
});

test('core attack frames stay out of travel reads and require a scene-specific acknowledgement', async () => {
  const reads = new Set();
  const source = {...content, resource(db, ns, key, opts) {
    reads.add(key);
    return content.resource(db, ns, key, opts);
  }};
  const trip = await prepareTravel(source, field, field.portals[1], 'right', signal);
  const altar = structuredClone(trip.field);
  trip.host.close();
  const plan = altar.boss;
  assert.equal(preloadRoot(field), undefined);
  assert.ok(preloadRoot(altar));
  for (const id of plan.event.cores) {
    const template = plan.templates[id];
    const home = altar.root.children.find(n => n.key === plan.slots.find(s => s.templateId === id).key).children[0];
    assert.deepEqual(Object.keys(home.data.actions), ['stand','hit1','die1']);
    assert.deepEqual(Object.keys(template.attacks), areaEnabled ? ['attack1','attack2','attack3'] : ['attack1','attack2']);
    assert.deepEqual(Object.keys(plan.onDemand[id]), Object.keys(template.attacks));
    for (const {body, effect} of Object.values(plan.onDemand[id])) {
      const bytes = collectRenderResources(body).reduce((n, f) => n + f.width * f.height * 4, 0);
      assert.ok(bytes > 0 && bytes < 16 * 1024 ** 2);
      assert.ok(body.frames.some(f => !reads.has(f.resource.key)));
      assert.ok(effect.frames.some(f => !reads.has(f.resource.key)));
    }
  }
  for (const id of altarIds.slice(0, 8)) plan.templates[id].info.maxHP = 1;
  const host = armHost(altar, 0);
  const cues = [];
  const send = (ticks, readyAction, presses = [], reject = false) => host.publish({ticks, viewport, presses, readyAction},
    () => { if (reject) throw Error('reject action'); }, e => cues.push(e.data.clip));
  const advance = (ticks, token) => {
    while (ticks > 0) { send(Math.min(8, ticks), token); ticks -= 8; }
    return host.state;
  };
  try {
    advance(25);
    send(1, null, ['north']);
    const arms = advance(53).boss;
    const core = send(1).boss;
    const patch = preloadPatch(altar, arms, core);
    const {token, resources} = patch.data.set.request;
    assert.equal(resources.length, collectRenderResources(plan.onDemand['8800000'].attack1).length);
    const message = {channel: PRELOAD_CHANNEL, name: 'action.prepared', source: {targetKey: patch.key, domainId: 'battle'},
      data: {token, ready: true}};
    assert.ok(matchesPreload(message, altar, core, 'battle'));
    assert.ok(!matchesPreload(message, altar, core, 'other'));
    assert.ok(!matchesPreload(message, {...altar, sceneEpoch: altar.sceneEpoch + 1}, core, 'battle'));
    assert.ok(!matchesPreload(message, altar, arms, 'battle'));
    const blocked = advance(130, token + ':stale');
    assert.equal(blocked.boss.mobs[8].castSerial, 0);
    assert.throws(() => send(1, token, [], true), /reject action/);
    assert.equal(host.state, blocked);
    assert.ok(!cues.includes('Attack1'));
    const start = send(1, token);
    assert.equal(start.boss.mobs[8].action, 'attack1');
    assert.equal(preloadPatch(altar, core, start.boss), null);
    const body = s => s.root.children.find(n => n.key === plan.slots[8].key).children[0];
    const effect = s => s.root.children.find(n => n.key === plan.slots[8].effects['attack1:effect']);
    assert.deepEqual(Object.keys(body(start).data.actions), ['attack1']);
    assert.ok(validateFieldTree(start.root).ok);
    assert.equal(effect(advance(39, token)).attrs.visible, 'false');
    assert.equal(effect(advance(1, token)).attrs.visible, 'true');
    assert.ok(validateFieldTree(host.state.root).ok);
    const end = advance(170, token);
    assert.equal(end.boss.mobs[8].action, 'stand');
    assert.ok(validateFieldTree(end.root).ok);
    assert.equal(effect(end).data.clip.frames.length, 1);
    assert.equal(effect(end).attrs.visible, 'false');
    assert.equal(body(end).data.actions.stand.frames.length, 8);
    const next = requestedAction(plan, end.boss);
    assert.equal(next.name, 'attack2');
    assert.ok(!matchesPreload(message, altar, end.boss, 'battle'));
    assert.equal(send(1, token).boss.mobs[8].action, 'stand');
    const cast = send(1, next.token);
    assert.equal(cast.boss.mobs[8].action, 'attack2');
    assert.equal(cast.root.children.find(n => n.key === plan.slots[8].effects['attack2:effect']).attrs.visible, 'true');
    assert.ok(validateFieldTree(cast.root).ok);
    assert.deepEqual(cues.filter(name => name.startsWith('Attack')), ['Attack1','Attack2']);
    assert.equal(send(1, next.token).boss.mobs[8].castSerial, 2);
  } finally { host.close(); }
});

test('all six rectangular core casts release once at the authored crossing, cannot hit after an interruption and respect MP', () => {
  const altar = records.get('map280030000');
  const plan = altar.boss;
  const nodes = new Map(altar.root.children.flatMap(n => n.children.map(c => [c.key, c])));
  const host = armHost(altar);
  try {
    const initial = host.publish({ticks: 1, viewport}, () => {}).boss;
    const player = {frame: {mainRect: {left: -10, right: 10, top: -50, bottom: 0}, facing: 'right'},
      motion: {current: {worldX: -395, worldY: -210}}};
    for (const [stage, id] of plan.event.cores.entries()) {
      for (const index of [0, 1]) {
        let state = structuredClone(initial);
        const slot = stage + 8;
        const template = plan.templates[id];
        state.phase = 'core';
        state.stage = stage + 1;
        for (const m of state.mobs) m.hidden = true;
        Object.assign(state.mobs[slot], {hidden: false, locked: false, hp: template.info.maxHP, mp: template.info.maxMP,
          nextAttack: index, readyAt: 0});
        const {name, token} = requestedAction(plan, state);
        const step = () => state = stepBoss(state, altar, nodes, host.state.movement, player, token);
        step();
        assert.equal(state.mobs[slot].action, name);
        assert.equal(state.mobs[slot].mp, template.info.maxMP - (index ? 10 : 100));
        const releases = [];
        const interrupted = structuredClone(state);
        interrupted.mobs[slot].hp = Math.max(interrupted.mobs[slot].hp, threshold + 1);
        settle(interrupted, {serial: 1, targets: [{key: state.mobs[slot].key, hit: true, damage: [threshold]}]}, altar);
        assert.equal(interrupted.mobs[slot].action, 'hit1');
        let cancelled = interrupted;
        for (let i = 0; i < 215; i++) {
          step();
          const mob = state.mobs[slot];
          if (mob.impact) {
            releases.push([mob.impact.action, mob.elapsedMs]);
            const lethal = structuredClone(state);
            settle(lethal, {serial: 2, targets: [{key: mob.key, hit: true, damage: [mob.hp]}]}, altar);
            assert.equal(lethal.phase, 'core-dying');
            assert.equal(lethal.mobs[slot].impact, null);
            assert.equal(preloadPatch(altar, state, lethal).data.set.request, null);
            mob.impact = null;
          }
          cancelled = stepBoss(cancelled, altar, nodes, host.state.movement, player, token);
          assert.ok(!cancelled.mobs[slot].impact);
        }
        assert.deepEqual(releases, [[name, index ? 1100 : stage ? 1320 : 2120]]);
        assert.equal(state.mobs[slot].castSerial, 1);
      }
    }
  } finally { host.close(); }
});

test('one Roar removes eight arms atomically and unlocks the same core on the next tick', () => {
  const altar = structuredClone(records.get('map280030000'));
  for (const id of altarIds.slice(0, 8)) altar.boss.templates[id].info.maxHP = 1;
  const host = createMapHost(altar, buildArrivalMovementState({x: 0, y: -231}, altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
  const cues = [];
  function advance(count, presses = []) {
    while (count > 0) {
      const ticks = Math.min(count, 8);
      host.publish({ticks, presses, viewport}, () => {}, e => cues.push(e));
      count -= ticks;
      presses = [];
    }
    return host.state;
  }
  try {
    advance(25);
    const before = advance(53, ['north']);
    assert.equal(before.boss.phase, 'arms');
    const frozen = structuredClone(before.boss);
    assert.throws(() => host.publish({ticks: 1, viewport}, () => { throw Error('reject'); },
      e => cues.push(e)), /reject/);
    assert.deepEqual(host.state.boss, frozen);
    assert.ok(!cues.some(e => e.data.clip === 'Die'));
    const {boss, requests} = advance(1);
    assert.equal(requests[0].targets.length, 8);
    assert.equal(boss.phase, 'arms-cleared');
    assert.equal(boss.clearedAt, boss.time);
    assert.equal(boss.mobs.filter(m => m.action === 'die1').length, 8);
    assert.equal(boss.mobs[8].action, 'stand');
    assert.equal(receivers(boss, altar.boss).receivers.length, 0);
    assert.equal(cues.filter(e => e.data.clip === 'Die').length, 8);
    assert.equal(boss.numbers.filter(Boolean).length, 7);
    assert.equal(boss.numbers.filter(row => row.next).length, 1);
    const unlocked = advance(1).boss;
    assert.equal(unlocked.phase, 'core');
    assert.equal(unlocked.mobs[8].key, boss.mobs[8].key);
    assert.equal(unlocked.mobs[8].hp, stats[8].hp);
    assert.deepEqual(receivers(unlocked, altar.boss).receivers.map(m => m.key), [boss.mobs[8].key]);
    const fading = advance(114);
    const dying = fading.root.children.filter(n => n.children[0]?.attrs.action === 'die1');
    assert.equal(dying.length, 8);
    assert.ok(dying.every(n => Number(n.children[0].attrs.opacity) < 255 && Number(n.children[0].attrs.opacity) > 0));
    assert.equal(advance(5).boss.mobs.filter(m => m.retired).length, 8);
    const again = advance(54, ['north']);
    assert.deepEqual(again.requests[0].targets.map(t => t.key), [boss.mobs[8].key]);
    assert.equal(again.boss.clearedAt, boss.time);
    assert.ok(again.boss.mobs[8].hp < stats[8].hp);
    assert.ok(again.boss.hits > boss.hits);
    assert.equal(cues.filter(e => e.data.clip === 'Die').length, 8);
    assert.ok(validateFieldTree(again.root).ok);
  } finally { host.close(); }
});

test('the first core heals on its own five-second clock and the bar reflects the net damage', () => {
  const altar = records.get('map280030000');
  const plan = altar.boss;
  const nodes = new Map(altar.root.children.flatMap(n => n.children.map(c => [c.key, c])));
  const host = createMapHost(altar, buildArrivalMovementState(altar.portals[0], altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
  try {
    const player = {frame: {mainRect: {left: -10, right: 10, top: -50, bottom: 0}, facing: 'right'},
      motion: {current: {worldX: -399, worldY: -213}}};
    let state = structuredClone(host.publish({ticks: 8, viewport}, () => {}).boss);
    const tick = () => { state = stepBoss(state, altar, nodes, host.state.movement, player); };
    settle(state, {serial: 1, targets: receivers(state, plan).receivers.map(m =>
      ({key: m.key, hit: true, damage: [m.hp]}))}, altar);
    tick();
    const [core] = receivers(state, plan).receivers;
    settle(state, {serial: 2, targets: [{key: core.key, hit: true, damage: [3882, 2804, 3312]}]}, altar);
    assert.equal(altarStatus(plan, state).hp, stats[8].hp - 9998);
    for (let i = 0; i < 249; i++) tick();
    assert.equal(altarStatus(plan, state).hp, stats[8].hp - 9998);
    tick();
    assert.equal(altarStatus(plan, state).hp, stats[8].hp - 9998 + stats[8].heal);
  } finally { host.close(); }
});

test('three health bars switch only after retirement and victory commits once, including retries', async () => {
  const altar = structuredClone(records.get('map280030000'));
  const plan = altar.boss;
  for (const id of altarIds.slice(0, 8)) plan.templates[id].info.maxHP = 1;
  const hp = [6000, 8000, 10000];
  for (const [i, id] of plan.event.cores.entries()) plan.templates[id].info.maxHP = hp[i];
  plan.damage = {min: 4000, max: 4000};
  const host = createMapHost(altar, buildArrivalMovementState({x: -220, y: -211}, altar.footholdCollisionPlan,
    {mapEnvironment: altar.mapEnvironment, facing: 'right'}));
  const cues = [];
  function publish(ticks, presses = [], fail = false) {
    return host.publish({viewport, ticks, presses}, (_, root, candidate) => {
      assert.ok(validateFieldTree(root).ok);
      if (fail) throw Error('retry ' + candidate.phase);
    }, e => cues.push(e));
  }
  function advance(ticks, presses = []) {
    while (ticks > 0) {
      const batch = Math.min(ticks, 8);
      publish(batch, presses);
      ticks -= batch;
      presses = [];
    }
    return host.state.boss;
  }
  function rejected(phase) {
    const current = host.state, before = structuredClone(current.boss), count = cues.length;
    assert.throws(() => publish(1, [], true), new RegExp('retry ' + phase));
    assert.equal(host.state, current);
    assert.deepEqual(current.boss, before);
    assert.equal(cues.length, count);
  }
  try {
    advance(25);
    assert.equal(advance(54, ['north']).phase, 'arms-cleared');
    rejected('core');
    advance(30);
    for (let i = 0; i < 3; i++) {
      const current = host.state.boss;
      assert.deepEqual(altarStatus(plan, current), {phase: 'core', stage: i + 1, hp: hp[i], maxHP: hp[i]});
      const active = receivers(current, plan).receivers;
      assert.deepEqual(active.map(m => m.templateId), [plan.event.cores[i]]);
      assert.ok(current.mobs.filter(m => m.part === 'core' && !m.retired && !m.hidden).length === 1);
      advance(31, ['rightTrigger']);
      rejected('core-dying');
      const {boss, requests} = publish(1);
      assert.equal(requests[0].targets.length, 1);
      assert.deepEqual(requests[0].targets[0].damage, [4000, 4000, 4000]);
      assert.equal(altarStatus(plan, boss).hp, 0);
      assert.equal(receivers(boss, plan).receivers.length, 0);
      const hits = boss.hits;
      const fading = advance(i === 2 ? 110 : 59);
      assert.equal(fading.phase, 'core-dying');
      assert.equal(fading.hits, hits);
      const body = host.state.root.children.find(n => n.key === active[0].key).children[0];
      if (i === 2) assert.ok(Number(body.attrs.opacity) < 255);
      else assert.equal(body.attrs.opacity, '255');
      rejected(i === 2 ? 'victory' : 'core');
      const next = advance(1);
      assert.equal(next.phase, i === 2 ? 'victory' : 'core');
      assert.ok(next.mobs.find(m => m.key === active[0].key).retired);
    }
    const victory = altarStatus(plan, host.state.boss);
    assert.equal(victory.phase, 'victory');
    assert.equal(victory.stage, 3);
    const clearTime = host.state.boss.victoryAt;
    const after = advance(54, ['north']);
    assert.deepEqual(host.state.requests[0].targets, []);
    assert.ok(after.mobs.every(m => m.retired));
    assert.equal(after.victoryAt, clearTime);
    assert.deepEqual(altarStatus(plan, after), victory);
    assert.equal(cues.filter(e => e.data.clip === 'Die').length, 11);
    const back = await prepareTravel(content, altar, altar.portals[0], 'left', signal, host.state.incoming);
    try {
      const again = await prepareTravel(content, back.field, back.field.portals[1], 'left', signal, back.host.state.incoming);
      try {
        const restarted = again.host.publish({viewport, ticks: 1}, () => {}).boss;
        assert.equal(restarted.phase, 'arms');
        assert.equal(restarted.victoryAt, undefined);
        assert.equal(receivers(restarted, again.field.boss).receivers.length, 8);
      } finally { again.host.close(); }
    } finally { back.host.close(); }
  } finally { host.close(); }
});

test('an absent resource, incorrect return door or cancelled read cannot complete travel', async () => {
  const p = field.portals[0];
  await assert.rejects(prepareTravel({...content, resource: async () => ({contentVersion: 'changed'})},
    field, p, 'right', signal), /Changed scene resource/);
  await assert.rejects(prepareTravel(content, field, {...p, targetName: 'under00'}, 'right', signal), /reciprocal/);
  await assert.rejects(prepareTravel(content, field, p, 'right', AbortSignal.abort()), {name: 'AbortError'});
  const retry = await prepareTravel(content, field, p, 'right', signal);
  retry.host.close();
});

test('Pianus rope climbs to the exit without consuming a held Up as a new press', () => {
  const cave = records.get('map230040420');
  const movement = createMovementStateForMap({worldX: 93, worldY: 168, layer: 4, platform: 0,
    segments: cave.footholdCollisionPlan.segments, mapEnvironment: cave.mapEnvironment});
  const host = createMapHost(cave, movement);
  try {
    assert.equal(entrance(cave, movement, up), null);
    for (let i = 0; i < 70; i++) {
      host.publish({viewport, ticks: 1, held: ['up']}, () => {});
      if (i === 1) assert.equal(host.state.movement.mode, 'climb');
      assert.equal(entrance(cave, host.state.movement, {...up, repeat: true}), null);
    }
    assert.equal(host.state.movement.worldY, 18);
    assert.equal(entrance(cave, host.state.movement, up).targetName, 'in04');
  } finally { host.close(); }
});

test('level 30 attacks commit a single request on the reference clock with no HP or MP gate', () => {
  const casts = [
    ['leftTrigger', 'swingP1', 1311003, 477, 250, 6, 1],
    ['rightTrigger', 'burster2', 1311001, 636, 170, 3, 3],
    ['north', 'alert3', 1311006, 1062, 240, 15, 1],
    ['east', 'rush', 1321003, 0, 130, 15, 1],
  ];
  for (const [button, action, id, atMs, percent, cap, lines] of casts) {
    const host = createMapHost(field);
    const cues = [];
    const emit = cue => cues.push(cue.data.clip);
    const send = (ticks, presses = []) => host.publish({viewport, ticks, presses}, () => {}, emit);
    const before = host.state;
    assert.throws(() => host.publish({viewport, ticks: 1, presses: [button]}, () => {
      throw Error('denied');
    }, emit), /denied/);
    assert.deepEqual(cues, []);
    assert.equal(host.state, before);
    assert.equal(send(0, [button]).action, 'stand2');
    const requests = [];
    let sourceTime = 0;
    for (let round = 1; round <= 4; round++) {
      const first = send(1, [button]);
      requests.push(...first.requests);
      assert.equal(first.action, action);
      assert.equal(first.skills.activeCast.skill.rank, 30);
      assert.equal(first.skills.serial, round);
      assert.ok(first.root.children.some(n => n.tag === 'ms-effect' && n.attrs.visible === 'true'));
      for (let step = 0; step < 11; step++) {
        const result = send(8, step === 0 ? ['north'] : []);
        requests.push(...result.requests);
        assert.ok(validateFieldTree(result.root).ok);
      }
      assert.deepEqual(cues, Array(round).fill(String(id)));
      assert.equal(requests.length, round);
      const hit = requests.at(-1);
      assert.deepEqual([hit.id, hit.serial, hit.atMs - sourceTime, hit.damagePercent, hit.maxTargets, hit.lines],
        [String(id), round, atMs, percent, cap, lines]);
      sourceTime = host.state.movement.simulationTimeMs;
      assert.equal(host.state.action, 'stand2');
      assert.equal(host.state.movement.worldX, field.player.worldX);
      assert.ok(host.state.root.children.every(n => n.tag !== 'ms-effect' || n.attrs.visible === 'false'));
    }
    host.close();
  }
});

test('attack range mirrors around the caster and airborne Rush is rejected', () => {
  const host = createMapHost(field);
  const step = args => host.publish({viewport, ticks: 1, ...args}, () => {});
  step({held: ['left']});
  for (let i = 0; i < 10; i++) step({});
  const {worldX, worldY} = host.state.movement;
  step({presses: ['rightTrigger']});
  for (let i = 0; i < 3; i++) step({ticks: 8, held: ['right']});
  const attack = step({ticks: 7}).requests[0];
  assert.deepEqual(attack.rect, {left: worldX - 150, top: worldY - 70, right: worldX - 16, bottom: worldY});
  assert.equal(attack.facing, 'left');
  for (let i = 0; i < 4; i++) step({ticks: 8});
  step({jumpPressed: true, held: ['south']});
  assert.equal(step({presses: ['east']}).action, 'jump');
  host.close();
});

// Explicit test receivers. No ambient NPC, map reactor or real mob is enrolled.
function dummy(key, offset, extra = {}) {
  const worldX = field.player.worldX + offset;
  return {key, worldX, active: true, alive: true,
    body: {left: worldX - 8, right: worldX + 8, top: -30, bottom: 4}, ...extra};
}

test('Crusher selects three nearest unique receivers and requests three lines per receiver', () => {
  const host = createMapHost(field);
  const combat = {receivers: [dummy('far', 146), dummy('inactive', 22, {active: false}), dummy('a', 60),
    dummy('b', 100), dummy('a', 60), dummy('back', -50), dummy('immune', 40, {invincible: true}),
    dummy('moving', 200, {previousBody: dummy('prev', 130).body})],
    evaluate: (request, target, line) => request.damagePercent + line};
  const step = presses => host.publish({ticks: 8, viewport, presses, combat}, () => {});
  step(['rightTrigger']); step(); step();
  const {targets} = step().requests[0];
  assert.deepEqual(targets.map(t => t.key), ['a', 'b', 'far']);
  for (const {damage} of targets) assert.deepEqual(damage, [170, 171, 172]);
  assert.equal(step().requests.length, 0);
  host.close();
});

test('Rush travels once after positive damage, preserves the guard, and never pushes a boss', () => {
  for (const damage of [0, 1]) {
    const host = createMapHost(field);
    const combat = {receivers: [dummy('boss', 80, {boss: true}), dummy('ordinary', 120)], evaluate: () => damage};
    const step = (ticks, presses = []) => host.publish({viewport, ticks, presses, combat}, () => {});
    assert.throws(() => host.publish({viewport, ticks: 1, presses: ['east'], combat}, () => {throw Error('rollback');}));
    assert.equal(host.state.skills.rushReadyMs, 0);
    const start = step(1, ['east']);
    assert.equal(start.requests[0].targets[0].pushX, 0);
    assert.equal(start.requests[0].targets[1].pushX, damage ? 130 : 0);
    assert.equal(start.movement.worldX, 455);
    assert.equal(step(1).movement.worldX, damage ? 486 : 455);
    step(8);
    const end = step(4);
    // Three 31px steps, then 24, 19, 15, 12, 9, 7.
    assert.equal(end.movement.worldX, damage ? 634 : 455);
    assert.equal(end.skills.rush, null);
    assert.equal(end.skills.rushReadyMs, damage ? 1770 : 0);
    for (let i = 0; i < 3; i++) step(8);
    assert.equal(step(1, ['east']).skills.serial, damage ? 1 : 2);
    for (let i = 0; i < 7; i++) step(8);
    assert.equal(step(1, ['east']).skills.serial, damage ? 2 : 3);
    host.close();
  }
});

test('Rush uses original 30ms phases, stops at unsupported ground and cannot cross a wall', () => {
  const host = createMapHost(field);
  const state = host.state.movement;
  const base = {...field.footholdCollisionPlan.segments.find(row => row.id === 69), x1: 100, x2: 900};
  const rush = startRush({range: 250, facing: 'right'});
  const wall = {...base, id: 100, x1: 490, x2: 490, y1: -80};
  assert.equal(stepRush(state, rush, 270, [base, wall]).movement.worldX, 486);
  assert.equal(stepRush(state, rush, 270, [{...base, x2: 500}, {...base, id: 101, x1: 680}]).movement.worldX, 486);
  const reverse = startRush({range: 250, facing: 'left'});
  assert.equal(stepRush(state, reverse, 270, [base]).movement.worldX, 276);
  const slope = {...base, y1: -31.5, y2: 48.5};
  assert.ok(Math.abs(stepRush(state, rush, 30, [slope]).movement.worldY - 7.1) < 1e-6);
  host.close();
});

test('mob sounds use the reference distance scalar without stereo panning', () => {
  const origin = {worldX: 0, worldY: 0};
  const volume = worldX => combatVolume({worldX, worldY: 0}, origin);
  assert.deepEqual([volume(100), volume(499), volume(-499), volume(1200)], [1, 0.8, 0.8, 0.4]);
});

// Synthetic templates isolate the engine contract without adding another production encounter.
function emptyTestArena() {
  const arena = structuredClone(records.get('map280030000'));
  const ids = new Set([...arena.boss.slots.flatMap(s => [s.key, ...Object.values(s.effects)]), ...arena.boss.numbers, arena.boss.incomingKey]);
  arena.root.children = arena.root.children.filter(n => !ids.has(n.key));
  delete arena.boss;
  return arena;
}

function fixedMonster(templateId, maxHP, width, delay, attacks = {}) {
  const frame = (action, i = 0) => ({key: 'mob/' + templateId + '/' + action + '/' + i,
    sha256: 'a'.repeat(64), width, height: 40, origin: [0, 40], lt: [0, -40], rb: [width, 0], head: [0, -40], delay});
  const actions = {stand: [frame('stand'), frame('stand', 1)], die1: [frame('die1')]};
  for (const name of Object.keys(attacks)) actions[name] = [frame(name)];
  return {idle: 'stand', source: {templateId, actions, attacks, audio: {}, info: {maxHP, maxMP: 10, bodyAttack: 0}}};
}

test('a mixed formation keeps independent clips, damage, attacks and slot identities across retries', async () => {
  const arena = emptyTestArena();
  const damage = {min: 2500, max: 2500};
  const passive = fixedMonster('9900001', 1, 12, 80);
  const caster = fixedMonster('9900002', 9000, 27, 40, {
    attack3: {type: 0, conMP: 3, attackAfter: 120, range: {lt: [-500, -400], rb: [500, 400]}},
  });
  const slots = [passive, caster, passive].map(({source}, i) => ({
    templateId: source.templateId, x: -300 + 50 * i, y: -213, depthAnchor: {layer: 5, platform: 0},
  }));
  await addEncounter(arena, {kind: 'formation'}, [passive, caster], slots, damage);
  // Only the caster has an attack cue. Reuse a known sound as the fixture.
  arena.boss.templates['9900002'].sounds.Attack3 = arena.skillSet.sounds['1311006'];
  const bound = bindScene(arena, 42);
  const plan = bound.boss;
  assert.equal(plan.numbers.length, 7);
  assert.equal(Object.keys(plan.templates).length, 2);
  assert.equal(new Set(plan.slots.map(s => s.key)).size, 3);
  assert.ok(plan.slots.every(s => s.key.endsWith(':e42')));
  const movement = buildArrivalMovementState(bound.portals[0], bound.footholdCollisionPlan,
    {mapEnvironment: bound.mapEnvironment, facing: 'right'});
  const host = createMapHost(bound, movement);
  const cues = [];
  function advance(ticks, presses = []) {
    while (ticks) {
      const step = Math.min(8, ticks);
      host.publish({ticks: step, viewport, presses}, () => {}, cue => cues.push(cue));
      presses = [];
      ticks -= step;
    }
    return host.state.boss;
  }
  try {
    const start = advance(3);
    assert.equal(start.ship, undefined);
    assert.deepEqual(start.mobs.map(m => [m.action, m.frameIndex, m.hp, m.body.right]), [
      ['stand', 0, 1, -288], ['stand', 1, 9000, -223], ['stand', 0, 1, -188],
    ]);
    assert.ok(validateFieldTree(host.state.root).ok);
    advance(53, ['north']);
    const snapshot = structuredClone(host.state.boss);
    assert.throws(() => host.publish({ticks: 1, viewport}, () => { throw new Error('retry'); }), /retry/);
    assert.deepEqual(host.state.boss, snapshot);
    const struck = advance(1);
    assert.deepEqual(struck.mobs.map(m => m.hp), [0, 6500, 0]);
    assert.deepEqual(struck.mobs.map(m => m.worldX), [-300, -250, -200]);
    const columns = struck.numbers.filter(Boolean);
    assert.equal(columns.length, 3);
    assert.equal(columns[0].x, -300);
    for (const [i, row] of columns.entries()) {
      assert.ok(row.data.presentation.eventId.startsWith(struck.mobs[i].key + ':'));
      if (i === 0) continue;
      const prior = columns[i - 1];
      const right = prior.x + prior.data.bounds.left + prior.data.bounds.width;
      assert.ok(right + 4 <= row.x + row.data.bounds.left);
    }
    const cast = advance(64);
    assert.deepEqual(cast.mobs.map(m => !!m.retired), [true, false, true]);
    assert.equal(cast.mobs[1].action, 'attack3');
    assert.equal(cast.mobs[1].mp, 7);
    assert.equal(advance(5).hits, 0);
    assert.equal(advance(1).hits, 1);
    assert.equal(advance(8).hits, 1);
    assert.deepEqual(host.state.boss.mobs.map(m => m.key), plan.slots.map(s => s.key));
    assert.deepEqual(cues.map(cue => cue.data.clip), ['1311006', 'Attack3']);
    const [player] = sceneAudio(bound).children.filter(n => n.attrs.group === 'mob');
    assert.equal(cues[1].targetKey, player.key);
    assert.equal(player.key, 'audio:' + plan.slots[1].key);
    assert.ok(validateFieldTree(host.state.root).ok);
  } finally { host.close(); }
});

test('nine fixed slots settle in one tick and reuse at most seven outgoing number nodes', async () => {
  const arena = emptyTestArena();
  const template = fixedMonster('9900003', 12000, 10, 80);
  const slots = Array.from({length: 9}, (_, i) => ({templateId: template.source.templateId,
    x: -355 + i * 12, y: -213, depthAnchor: {layer: 5, platform: 0}}));
  await addEncounter(arena, {kind: 'formation'}, [template], slots, {min: 2000, max: 2000});
  for (const [button, tick, count, lines] of [['north', 54, 9, 1], ['rightTrigger', 32, 3, 3]]) {
    const entry = buildArrivalMovementState(arena.portals[0], arena.footholdCollisionPlan,
      {mapEnvironment: arena.mapEnvironment, facing: 'right'});
    const host = createMapHost(arena, entry);
    function advance(total, presses = []) {
      while (total > 0) {
        const ticks = Math.min(8, total);
        host.publish({ticks, presses, viewport}, () => {});
        total -= ticks;
        presses = [];
      }
      return host.state.boss;
    }
    try {
      const struck = advance(tick, [button]);
      assert.deepEqual(struck.mobs.map(m => m.hp), slots.map((_, i) => i < count ? 12000 - 2000 * lines : 12000));
      assert.equal(struck.numbers.length, lines === 1 ? 7 : 6);
      const displayed = new Set(struck.numbers.map(r => r.data.presentation.eventId));
      const before = advance(24);
      assert.throws(() => host.publish({ticks: 1, viewport}, () => { throw Error('retry'); }), /retry/);
      assert.equal(host.state.boss, before);
      const after = advance(1);
      for (const row of after.numbers) displayed.add(row.data.presentation.eventId);
      assert.equal(displayed.size, 9);
      assert.deepEqual(after.mobs.map(m => m.hp), struck.mobs.map(m => m.hp));
      assert.ok(validateFieldTree(host.state.root).ok);
      assert.ok(advance(50).numbers.every(row => row === null));
    } finally { host.close(); }
  }
});
