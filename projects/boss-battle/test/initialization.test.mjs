import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {adoptField, projectRoot, sourceRoot} from '../scripts/content.mjs';
import {createMapHost, ambientNpcState, worldRanks} from '../systems/boss-map/runtime.mjs';
import {createNpcRuntime, advanceNpcRuntime} from '../../world-travel/systems/adventure-map/npc-runtime-state.mjs';
import {npcFrameAt} from '../../world-travel/systems/adventure-map/npc-plan.mjs';
import {planWorldRanks} from '../../world-travel/systems/adventure-map/world-rank-plan.mjs';
import {playerWorldOrderKey} from '../../../src/content/map/world-order.mjs';
import {createMovementStateForMap, stepMovementForMap} from '../../../lrss/movement/movement-step.mjs';
import {movementIntentFromHeldForState} from '../../../lrss/movement/movement-intent.mjs';
import {decodePng} from '../../world-travel/scripts/pwa/install-shell.mjs';

const field = await adoptField();
const original = JSON.parse(await readFile(resolve(sourceRoot, 'content/test-hub/free-market-field.json')));
const viewport = {width: 1000, height: 700};

test('single original map, unchanged physics, only basic Avatar actions, no monsters/skills/routes', async () => {
  for (const key of ['footholdCollisionPlan', 'ropeCollisionPlan', 'movementConfig', 'mapEnvironment']) assert.deepEqual(field[key], original[key]);
  assert.equal(field.mapId, '910000000');
  const avatar = field.root.children.find(n => n.key === field.player.nodeKey).children[0];
  assert.deepEqual(avatar.children.map(n => n.attrs.name), ['stand1', 'walk1', 'jump', 'fly', 'rope', 'ladder', 'prone', 'sit']);
  for (const node of avatar.children) assert.deepEqual(node, original.root.children.find(n => n.key === field.player.nodeKey).children[0].children.find(n => n.attrs.name === node.attrs.name));
  assert.equal(field.npcOrderKeys.length, 11);
  assert.ok(!('mobPlan' in field) && !('portalLogicalIndex' in field));
  const payload = JSON.parse(await readFile(resolve(projectRoot, 'dist/installation-bundle.json')));
  assert.equal(payload.content.filter(e => e.kind === 'record').length, 1);
  assert.ok(payload.content.every(e => !/Skill|Mob|Attack/.test(e.namespace)));
  assert.deepEqual(payload.presentation.scripts.map(r => r.key.split('/')[0]), ['controls', 'ms-viewport', 'ms-avatar', 'ms-npc', 'ms-field']);
  const report = JSON.parse(await readFile(resolve(projectRoot, 'dist/build-report.json')));
  assert.ok(report.runtimeInputs.includes('src/content/map/world-order.mjs'));
  assert.ok(!report.runtimeInputs.some(n => n.startsWith('msc/components/ms-map-adapter/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/presentation/components/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/presentation/projection/')));
  assert.ok(report.runtimeInputs.some(n => n.startsWith('src/simulation/')));
  assert.ok(report.runtimeInputs.every(n => !n.startsWith('projects/world-travel/') || n.startsWith('projects/world-travel/loom-realm/')));
  assert.ok(report.conservativeInstallationBytes < 12 * 1024 * 1024);
  for (const size of [192, 512]) {
    const icon = decodePng(await readFile(resolve(projectRoot, `dist/staging/boss-battle/icons/icon-${size}.png`)));
    assert.equal(icon.width, size); assert.equal(icon.height, size);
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
      assert.deepEqual(worldRanks(field, reference), planWorldRanks({staticUnits: field.staticUnits,
        dynamics: [...field.npcOrderKeys, {key: field.player.nodeKey, orderKey: playerWorldOrderKey({...field.player, layer: reference.layer, zM: reference.platform})}]}).ranks);
    }
    const before = host.state.movement;
    host.publish({viewport: {width: 800, height: 600}}, () => {});
    assert.equal(host.state.movement, before, 'resize does not consume a tick');
  } finally { host.close(); }
});

test('ambient NPC body and TV timing match original for 24 seconds', () => {
  let state = createNpcRuntime(original.npcPlan);
  const nodes = field.root.children.flatMap(n => n.children).filter(n => n.tag === 'ms-npc');
  for (let tick = 0; tick <= 1200; tick++) {
    if (tick) state = advanceNpcRuntime(original.npcPlan, state);
    nodes.forEach((node, i) => {
      const p = state.placements[i], data = node.data;
      assert.deepEqual(ambientNpcState(data, tick * 20, tick), {sequence: tick,
        bodyPhaseMs: p.bodyPhaseMs, bodyFrame: npcFrameAt(data.bodyClip, p.bodyPhaseMs),
        markerSemantic: p.markerSemantic, markerPhaseMs: p.markerPhaseMs, markerFrame: null,
        mediaPhaseMs: p.mediaPhaseMs, mediaFrame: data.screenPlan ? npcFrameAt(data.screenPlan.media, p.mediaPhaseMs) : null});
    });
  }
});

test('skill buttons produce exactly the idle movement and animation trace', () => {
  const idle = createMapHost(field), keys = createMapHost(field);
  try {
    for (let i = 0; i < 30; i++) {
      idle.publish({viewport, ticks: 8}, () => {});
      keys.publish({viewport, ticks: 8, held: ['west', 'east', 'north', 'skill1', 'skill2']}, () => {});
      assert.deepEqual(keys.state, idle.state);
    }
  } finally { idle.close(); keys.close(); }
});
