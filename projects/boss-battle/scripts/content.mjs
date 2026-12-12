/** Build-time adoption of reviewed World Travel assets, never a runtime dependency. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readReviewedBaseline} from '../../world-travel/scripts/test-hub/reviewed-baseline.mjs';
import {createNpcRuntime} from '../../world-travel/systems/adventure-map/npc-runtime-state.mjs';
import {buildNpcProjection} from '../../world-travel/systems/adventure-map/npc-projection.mjs';
import {buildNpcRenderNodes} from '../../world-travel/systems/adventure-map/npc-render-tree.mjs';
import {collectRenderResources} from '../../../msc/components/ms-field/src/render-preparation.mjs';

export const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const sourceRoot = fileURLToPath(new URL('../../world-travel/', import.meta.url));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const record = (namespace, key, value) => ({databasePath: 'adventure', kind: 'record', namespace, key,
  mime: 'application/json; charset=utf-8', encoding: 'base64', body: Buffer.from(JSON.stringify(value)).toString('base64')});

export async function adoptField() {
  const config = JSON.parse(await readFile(resolve(projectRoot, 'content/project.json')));
  assert.deepEqual(config.mapIds, ['910000000']);
  assert.equal(config.initialMapId, config.mapIds[0]);
  assert.deepEqual(config.playerSkills, []); assert.deepEqual(config.mapMonsters, []);
  const bytes = await readFile(resolve(sourceRoot, 'content/test-hub/free-market-field.json'));
  const admission = JSON.parse(await readFile(resolve(sourceRoot, 'content/test-hub/admission.json')));
  assert.equal(sha256(bytes), admission.fieldSha256, 'reviewed Free Market source changed');
  const original = JSON.parse(bytes), root = structuredClone(original.root);
  assert.equal(original.mapId, config.initialMapId); assert.equal(original.mobPlan.placements.length, 0);
  assert.equal(original.npcPlan.demo, null, 'this host admits original ambient NPCs only');
  const player = root.children.find(n => n.key === original.fieldState.player.nodeKey);
  const avatar = player.children[0];
  avatar.children = avatar.children.filter(n => config.avatarActions.includes(n.attrs.name));
  assert.deepEqual(avatar.children.map(n => n.attrs.name), config.avatarActions);
  avatar.data.expressions = {default: avatar.data.expressions.default};
  const sprites = new Set();
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.sprite === 'string') sprites.add(value.sprite);
    for (const child of Object.values(value)) visit(child);
  }
  visit(avatar.children); visit(avatar.data.expressions);
  avatar.data.sprites.items = Object.fromEntries(Object.entries(avatar.data.sprites.items).filter(([key]) => sprites.has(key)));
  const pages = new Set(Object.values(avatar.data.sprites.items).map(s => s.page));
  avatar.data.sprites.pages = Object.fromEntries(Object.entries(avatar.data.sprites.pages).filter(([key]) => pages.has(key)));
  const sceneEpoch = 1, bindings = {};
  original.npcPlan.placements.filter(p => !p.hidden).forEach((p, i) => {
    const prefix = `npc:e${sceneEpoch}:v${i + 1}`;
    bindings[p.placementId] = {sceneEpoch, visualSerial: i + 1, actorVisualId: prefix, hostKey: prefix + ':host', bodyKey: prefix + ':body'};
  });
  const projection = buildNpcProjection({plan: original.npcPlan, state: createNpcRuntime(original.npcPlan), bindings, sceneEpoch, sequence: 0});
  root.children.push(...buildNpcRenderNodes(projection, Object.fromEntries(projection.descriptors.map((d, i) => [d.placementId, i + 1]))));
  root.data.npcSource = {planStamp: original.npcPlan.compatibilityStamp, sceneEpoch};
  return {formatVersion: 1, mapId: original.mapId, sourceSha256: admission.fieldSha256, sceneEpoch, root,
    player: original.fieldState.player, footholdCollisionPlan: original.footholdCollisionPlan,
    ropeCollisionPlan: original.ropeCollisionPlan, movementConfig: original.movementConfig, mapEnvironment: original.mapEnvironment,
    staticUnits: original.worldDepthPlan.staticUnits.map(({planKey, ...u}) => ({key: planKey, ...u})),
    npcOrderKeys: projection.descriptors.map(d => ({key: d.binding.hostKey, orderKey: d.orderKey})),
    // Portals keep their original art. No inter-map routes or combat records are published.
  };
}

export async function adoptContent(field) {
  const baseline = await readReviewedBaseline();
  const byKey = new Map(baseline.content.map(e => [e.namespace + '/' + e.key, e]));
  const content = [record('struct.BossBattleField', 'bootstrap', field)];
  for (const {resource: r, width, height} of collectRenderResources(field)) {
    assert.ok(['resource.Avatar', 'resource.Map', 'resource.Npc', 'resource.NpcUi'].includes(r.namespace), r.namespace);
    let entry = byKey.get(r.namespace + '/' + r.key);
    if (!entry) {
      const bytes = await readFile(resolve(sourceRoot, `content/[FSDB]adventure/[resource]${r.namespace.slice(9)}/${r.key}.png`));
      entry = {databasePath: 'adventure', kind: 'resource', namespace: r.namespace, key: r.key,
        mime: 'image/png', encoding: 'base64', body: bytes.toString('base64')};
    }
    const bytes = Buffer.from(entry.body, 'base64');
    assert.equal('sha256:' + sha256(bytes), r.contentVersion);
    // Original Avatar atlas extents describe used pixels; the PNG page may be padded.
    if (r.namespace === 'resource.Avatar') {
      assert.ok(bytes.readUInt32BE(16) >= width); assert.ok(bytes.readUInt32BE(20) >= height);
    } else {
      assert.equal(bytes.readUInt32BE(16), width); assert.equal(bytes.readUInt32BE(20), height);
    }
    content.push(entry);
  }
  return content;
}
