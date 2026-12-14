/** Export only admitted source bytes and the initial Free Market display. No product payload changes. */
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {dirname, join, relative, sep} from 'node:path';
import {sha256Hex} from '../../../../src/content/identity/hash.mjs';
import {createNpcRuntime} from '../../systems/adventure-map/npc/npc-runtime-state.mjs';
import {createNpcVisualAllocator} from '../../systems/adventure-map/npc/npc-visual-identity.mjs';
import {buildNpcProjection} from '../../systems/adventure-map/npc/npc-projection.mjs';
import {buildNpcRenderNodes} from '../../systems/adventure-map/npc/npc-render-tree.mjs';

export function initialDisplay(plan) {
  const sceneEpoch = 1;
  const scene = createNpcVisualAllocator().createScene(sceneEpoch);
  const visible = plan.placements.filter(p => !p.hidden).map(p => p.placementId);
  const {bindings} = scene.prepareBindings(visible);
  const projection = buildNpcProjection({plan, state: createNpcRuntime(plan), bindings, sceneEpoch, sequence: 0});
  const ranks = Object.fromEntries(projection.descriptors.map((d, i) => [d.placementId, i + 1]));
  return {sceneEpoch, planStamp: projection.planStamp, nodes: buildNpcRenderNodes(projection, ranks),
    orderKeys: projection.descriptors.map(d => ({key: d.binding.hostKey, orderKey: d.orderKey}))};
}

export async function exportProductInput({productRoot, gameRoot, payloadPath, payloadSha256, viewStamp}) {
  const hub = join(gameRoot, 'content/test-hub');
  const [bytes, reviewed] = await Promise.all([
    readFile(join(hub, 'free-market-field.json')), readFile(join(hub, 'admission.json'), 'utf8'),
  ]);
  const {fieldSha256, npcStamp} = JSON.parse(reviewed);
  assert.equal(sha256Hex(bytes), fieldSha256, 'reviewed Free Market source changed');
  // Retain the original UTF-8 bytes so the receiving build can repeat the field admission check.
  const fieldJson = bytes.toString('utf8'), field = JSON.parse(fieldJson);
  assert.equal(field.mapId, '910000000');
  assert.equal(field.npcPlan.compatibilityStamp, npcStamp, 'Free Market NPC plan changed');
  const npc = initialDisplay(field.npcPlan);
  const formatVersion = 1;
  const body = JSON.stringify({formatVersion, payloadSha256, viewStamp, fieldJson, npc});
  const path = join(dirname(payloadPath), 'free-market-input.json');
  await writeFile(path, body);
  const fromRoot = file => relative(productRoot, file).split(sep).join('/');
  return {pathBase: 'world-travel-root', payloadPath: fromRoot(payloadPath), payloadSha256,
    freeMarket: {formatVersion, path: fromRoot(path), sha256: sha256Hex(body), fieldSha256}};
}
