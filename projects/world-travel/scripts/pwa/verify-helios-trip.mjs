/** Exercise real FSDB plans and portal commits, with no wall-clock waits. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readReactorTemplate } from '../../../../src/content/map/reactor.mjs';
import { validateFieldTree } from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import { buildCanonicalAdventureFieldPlanContent as build } from './read-adventure-field-plan.mjs';
import { stationPatch } from '../../systems/adventure-map/presentation/field/helios-door.mjs';
import { heliosMaps, passengerTransfer } from '../../systems/adventure-map/transport/helios-elevator.mjs';
import {
  evaluatePortalOnUpEdge,
  evaluatePortalCandidate,
} from '../../systems/adventure-map/portal/host/portal-runtime-bridge.mjs';
import { resolvePortalDestination } from '../../systems/adventure-map/portal/logic/portal-target-resolve.mjs';
import { planCrossMapPortalCommit } from '../../systems/adventure-map/portal/host/portal-transaction.mjs';
import { planCrossMapPortalArrival } from '../../systems/adventure-map/portal/logic/portal-logical-transaction.mjs';

import { prepareAdventureField } from '../../systems/adventure-map/map/prepare-field-content.mjs';
import { createAutomaticPortalGate } from '../../systems/adventure-map/portal/logic/portal-automatic.mjs';

const [, , source, gameRoot] = process.argv;
const viewport = { width: 1000, height: 700 };
const plans = new Map();
const installed = source === '--installed';
if (installed) {
  const { content } = JSON.parse(
    await readFile(gameRoot ?? 'dist/staging/adventure-island/installation-bundle.json'),
  );
  const reader = {
    record: async (_, ns, key) => {
      const entry = content.find((e) => e.namespace === ns && e.key === key);
      assert.ok(entry, ns + '/' + key);
      return { value: JSON.parse(Buffer.from(entry.body, 'base64')) };
    },
  };
  for (const id of [...heliosMaps, '222000000', '222020000', '222020300', '220000500', '220000000']) {
    const { value } = await reader.record(null, 'struct.AdventureFieldPlan', 'map' + id);
    plans.set(id, await prepareAdventureField(value, reader));
  }
  const excluded = plans
    .get('220000000')
    .portalLogicalIndex.entries.filter((p) => /^ev0[0-7]$/u.test(p.name));
  assert.equal(excluded.length, 8);
  assert.ok(excluded.every((p) => !p.enabled));
} else {
  const record = JSON.parse(await readFile(join(source, '[struct]map.Reactor', 'reactor.2208004.json')));
  const heliosTemplate = readReactorTemplate(record);
  for (const mapId of heliosMaps) {
    const { plan } = await build({
      gameRoot,
      repoRoot: gameRoot,
      mapId,
      viewport,
      heliosTemplate,
      publishedMapIds: heliosMaps,
    });
    assert.ok(validateFieldTree(plan.root).ok);
    plans.set(mapId, plan);
  }
}
let activePlan = plans.get(installed ? '222000000' : '222020100'),
  fieldState = activePlan.fieldState;
let movementState = { facing: 'right' },
  epoch = 0;
function up(time, name = 'in00') {
  const portalIndex = activePlan.portalLogicalIndex;
  const entry = portalIndex.entries.find((p) => p.name === name);
  const player = { ...fieldState.player, worldX: entry.x, worldY: entry.y };
  return evaluatePortalOnUpEdge({
    activePlan,
    portalIndex,
    fieldState: { ...fieldState, player },
    movementState: { ...movementState, grounded: true, contact: {} },
    viewport,
    transportMs: time,
  });
}
function due(time) {
  return evaluatePortalCandidate({
    activePlan,
    fieldState,
    movementState,
    viewport,
    candidate: passengerTransfer(fieldState, time),
  });
}
function travel(decision, expected, time) {
  assert.equal(decision.type, 'cross-map');
  assert.equal(decision.targetMapId, expected);
  const targetPlan = plans.get(expected),
    sourcePortal = decision.sourcePortal;
  const resolved = resolvePortalDestination(targetPlan, sourcePortal);
  assert.ok(resolved.ok, resolved.code);
  const input = {
    sourcePlan: activePlan,
    targetPlan,
    fieldState: decision.fieldState,
    movementState,
    sourcePortal,
    targetPortal: resolved.portal,
    viewport,
    travelToken: decision.travelToken,
    nextSceneEpoch: ++epoch,
  };
  const commit = planCrossMapPortalCommit(input);
  const logical = planCrossMapPortalArrival(input);
  assert.deepEqual(commit.movementState, logical.movementState);
  assert.deepEqual(commit.fieldState.portalTravel, logical.fieldState.portalTravel);
  assert.equal(commit.fieldState.mapId, expected);
  assert.ok(validateFieldTree(commit.renderRoot).ok);
  stationPatch(targetPlan.portalLogicalIndex, commit.renderRoot.children, time);
  ({ fieldState, movementState, activePlan } = commit);
  console.log(
    time,
    expected,
    resolved.portal.name,
    resolved.portal.sourceOrder,
    movementState.worldX,
    movementState.worldY,
  );
}
// Probe the authored trigger positions, with the same automatic overlap gate used in play.
function automatic(name) {
  const index = activePlan.portalLogicalIndex;
  const portal = index.entries.find((p) => p.name === name);
  const player = { ...fieldState.player, worldX: portal.x, worldY: portal.y };
  const gate = createAutomaticPortalGate();
  const candidate = gate.poll(index, player);
  assert.ok(candidate && candidate.type === 3);
  assert.equal(gate.poll(index, player), null);
  return evaluatePortalCandidate({ activePlan, fieldState: { ...fieldState, player }, candidate });
}
if (installed) {
  travel(up(100, 'tower00'), '222020000', 100);
  travel(up(200, 'out00'), '222020100', 200);
}
assert.equal(up(500).type, 'none');
travel(up(520), '222020110', 520);
travel(up(540, 'out00'), '222020100', 540);
travel(up(600), '222020110', 600);
assert.equal(due(14980).type, 'none');
travel(due(15000), '222020111', 15000);
assert.equal(due(24980).type, 'none');
travel(due(25000), '222020200', 25000);
assert.equal(up(25500).type, 'none');
travel(up(25520), '222020210', 25520);
travel(due(40000), '222020211', 40000);
travel(due(50000), '222020100', 50000);
assert.equal(fieldState.portalTravel.passenger, undefined);
if (installed) {
  travel(up(51000), '222020110', 51000);
  travel(due(65000), '222020111', 65000);
  travel(due(75000), '222020200', 75000);
  travel(automatic('top00'), '222020300', 76000);
  travel(up(77000, 'top00'), '220000500', 77000);
  travel(up(78000, 'west00'), '220000000', 78000);
  travel(up(79000, 'east00'), '220000500', 79000);
  travel(up(80000, 'tower00'), '222020300', 80000);
  travel(automatic('under00'), '222020200', 81000);
  travel(up(82000), '222020210', 82000);
  travel(due(90000), '222020211', 90000);
  travel(due(100000), '222020100', 100000);
  travel(up(101000, 'in01'), '222020000', 101000);
  travel(up(102000, 'out01'), '222000000', 102000);
}
