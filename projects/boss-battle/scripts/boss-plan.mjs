import assert from 'node:assert/strict';
import {mobWorldOrderKey} from '../../../src/content/map/world-order.mjs';
import {footholdYAtX} from '../../../src/simulation/movement/foothold-collision-plan.mjs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {sourceRoot, sha256} from './content.mjs';
import {resourceEntry} from './skill-content.mjs';
import {layoutDamageGlyphs} from '../../../src/presentation/components/ms-skill-visual/src/damage-number-layout.mjs';
import {buildDamageGlyphPlan} from '../../world-travel/systems/adventure-map/presentation/combat/damage-glyph-plan.mjs';

function image(frame) {
  const {width, height, key, sha256: hash} = frame;
  return {width, height, resource: {namespace: 'resource.Mob', key, contentVersion: 'sha256:' + hash}};
}

function effect(key, frames, loop = false) {
  return {key, tag: 'ms-effect', children: [], attrs: {
    'world-x': '0', 'world-y': '0', 'frame-index': '0', 'elapsed-ms': '0', facing: 'left', opacity: '255', visible: 'false'
  }, data: {clip: {sourceFacing: 'left', playback: {mode: loop ? 'loop' : 'hold'}, frames}}};
}

export async function addShipBoss(field, placement, source, ship, root, damage) {
  const {mapId, templateId, x, y, count, spawnMs} = placement;
  assert.equal(mapId, '200090010');
  assert.equal(field.mapId, mapId);
  assert.equal(templateId, source.templateId);
  assert.equal(count, 2);
  assert.ok(spawnMs > ship.tMove * 1000);
  assert.ok(Number.isSafeInteger(damage.min) && Number.isSafeInteger(damage.max) &&
    damage.min > 0 && damage.max >= damage.min && damage.max <= 999999);
  // Boats.js uses spawnMonsterOnGroundBelow. Resolve the authored point on the actual 079 deck.
  const [floor] = field.footholdCollisionPlan.segments.filter(s => s.x1 < s.x2)
    .map(segment => ({segment, y: footholdYAtX(segment, x)}))
    .filter(f => f.y !== null && f.y >= y - 1).sort((a, b) => a.y - b.y);
  assert.ok(floor, 'no deck below invasion point');
  const resources = [];
  async function include(namespace, key, path, mime = 'image/png') {
    const bytes = await readFile(path);
    resources.push(resourceEntry(namespace, key, mime, bytes));
    return {namespace, key, contentVersion: 'sha256:' + sha256(bytes)};
  }
  const sounds = {};
  for (const [name, metadata] of Object.entries(source.audio)) {
    const ref = await include('resource.Sound', 'mob/' + templateId + '/' + name, resolve(root, name + '.mp3'), 'audio/mpeg');
    assert.equal(ref.contentVersion, 'sha256:' + metadata.sha256);
    sounds[name] = ref;
  }
  const sprite = await include('resource.Effect', 'ship/ossyria/97', resolve(root, 'enemy.png'));
  const shipKey = 'invasion:enemy';
  const enemy = effect(shipKey, [{width: ship.width, height: ship.height, origin: ship.origin,
    durationMs: ship.tMove * 1000, resource: sprite}]);
  enemy.attrs.opacity = '0';
  field.root.children.push(enemy);
  const input = resolve(sourceRoot, 'content/[FSDB]adventure');
  async function damageCatalog(file, family) {
    const rows = (await readFile(resolve(input, '[group]effect.DamageGlyph', file + '.jsonl'), 'utf8'))
      .trim().split(/\r?\n/).map(JSON.parse);
    const versions = new Map();
    for (const row of rows) {
      assert.match(row.resource, /^basic\/No(Red|Violet)[01]\/([0-9]|Miss)$/);
      const ref = await include('resource.Effect', row.resource, resolve(input, '[resource]Effect', row.resource + '.png'));
      versions.set(row.resource, ref.contentVersion);
    }
    return buildDamageGlyphPlan(rows, key => versions.get(key), family);
  }
  const glyphs = await damageCatalog('outgoing.red', 'NoRed');
  const incomingGlyphs = await damageCatalog('incoming.violet', 'NoViolet');
  const {flySpeed, flyForce} = JSON.parse(await readFile(resolve(input, '[struct]physics.Default/physics.default.json')));
  const actions = {}, geometry = {}, auxiliaryResources = [], attacks = {};
  for (const [name, frames] of Object.entries(source.actions)) {
    const mode = ['fly', 'stand'].includes(name) ? 'loop' : 'once';
    actions[name] = {sourceFacing: 'left', playback: {mode},
      frames: frames.map(f => ({...image(f), origin: f.origin, durationMs: f.delay}))};
    geometry[name] = frames.map(({lt, rb, rect, head}) => ({lt, rb, rect, head}));
  }
  for (const [name, attack] of Object.entries(source.attacks)) {
    attacks[name] = {...attack};
    for (const kind of ['ball', 'effect', 'hit']) {
      if (!attack[kind]) continue;
      attacks[name][kind] = attack[kind].map(f => {
        const {resource, width, height} = image(f);
        auxiliaryResources.push({...resource, width, height});
        return {resource, width, height, origin: f.origin, delay: f.delay};
      });
    }
  }
  const slots = [];
  for (let index = 0; index < count; index++) {
    const key = 'boss:' + templateId + ':' + index, bodyKey = key + ':body';
    const orderKey = mobWorldOrderKey({placementId: key, sourceOrder: index, depthAnchor: floor.segment});
    const presentation = {sceneEpoch: field.sceneEpoch, bodyKey};
    const effects = {};
    for (const [name, attack] of Object.entries(attacks)) {
      for (const kind of ['ball', 'effect', 'hit']) {
        if (!attack[kind]) continue;
        const id = name + ':' + kind;
        effects[id] = key + ':' + id;
        // M8.5 fallback for the two type-2 tracks with no delay. Preserve raw metadata above.
        field.root.children.push(effect(effects[id], attack[kind].map(({delay, ...frame}) =>
          ({...frame, durationMs: delay ?? 100})), kind === 'ball'));
      }
    }
    slots.push({key, bodyKey, orderKey, effects});
    field.root.children.push({key, tag: 'ms-world-item',
      attrs: {'world-x': String(x), 'world-y': String(Math.round(floor.y)), visible: 'false'},
      data: {actorVisualId: key, anchor: 'origin', presentation},
      children: [{key: bodyKey, tag: 'ms-mob', children: [],
        attrs: {action: 'fly', facing: 'left', 'frame-index': '0', 'elapsed-ms': '0'},
        data: {presentation, mirroring: 'directional', actions, auxiliaryResources}}]});
  }
  function addNumber(key, catalog) {
    field.root.children.push({key, tag: 'ms-damage-number', children: [],
      attrs: {'world-x': '0', 'world-y': '0', 'elapsed-ms': '0', visible: 'false'},
      data: layoutDamageGlyphs({kind: 'miss', amount: 0, jitter: [], sceneEpoch: field.sceneEpoch, eventId: key}, catalog)});
    return key;
  }
  const numbers = Array.from({length: 6}, (_, i) => addNumber('damage:' + i, glyphs));
  // Protection outlasts the number, so one independent incoming slot is sufficient.
  const incomingKey = addNumber('damage:player', incomingGlyphs);
  field.boss = {sounds, incomingGlyphs, incomingKey, templateId, slots, info: source.info, geometry, attacks, ship, shipKey, spawnMs,
    x, y: Math.round(floor.y), damage, glyphs, numbers, flySpeed, flyForce};
  field.sourceSha256 = sha256(JSON.stringify([field.sourceSha256, placement, source.archives, ship, sprite, damage]));
  return {resources};
}
