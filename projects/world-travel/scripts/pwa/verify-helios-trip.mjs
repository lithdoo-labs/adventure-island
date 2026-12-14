/** Exercise real FSDB plans and portal commits, with no wall-clock waits. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readReactorTemplate} from '../../../../src/content/map/reactor.mjs';
import {validateFieldTree} from '../../../../src/presentation/components/ms-field/src/validate.mjs';
import {buildCanonicalAdventureFieldPlanContent as build} from './read-adventure-field-plan.mjs';
import {heliosMaps, passengerTransfer, stationPatch} from '../../systems/adventure-map/transport/helios-elevator.mjs';
import {evaluatePortalOnUpEdge,evaluatePortalCandidate} from '../../systems/adventure-map/portal/host/portal-runtime-bridge.mjs';
import {resolvePortalDestination} from '../../systems/adventure-map/portal/logic/portal-target-resolve.mjs';
import {planCrossMapPortalCommit} from '../../systems/adventure-map/portal/host/portal-transaction.mjs';
import {planCrossMapPortalArrival} from '../../systems/adventure-map/portal/logic/portal-logical-transaction.mjs';

const [,,source, gameRoot] = process.argv;
const record = JSON.parse(await readFile(join(source,'[struct]map.Reactor','reactor.2208004.json')));
const heliosTemplate = readReactorTemplate(record);
const viewport = {width:1000,height:700};
const plans = new Map();
for (const mapId of heliosMaps) {
  const {plan} = await build({gameRoot,repoRoot:gameRoot,mapId,viewport,heliosTemplate,publishedMapIds:heliosMaps});
  assert.ok(validateFieldTree(plan.root).ok);
  plans.set(mapId,plan);
}
let activePlan=plans.get('222020100'), fieldState=activePlan.fieldState;
let movementState={facing:'right'}, epoch=0;
function up(time,name='in00') {
  const portalIndex=activePlan.portalLogicalIndex;
  const entry=portalIndex.entries.find(p=>p.name===name);
  const player={...fieldState.player,worldX:entry.x,worldY:entry.y};
  return evaluatePortalOnUpEdge({activePlan,portalIndex,fieldState:{...fieldState,player},
    movementState:{...movementState,grounded:true,contact:{}},viewport,transportMs:time});
}
function due(time) {
  return evaluatePortalCandidate({activePlan,fieldState,movementState,viewport,candidate:passengerTransfer(fieldState,time)});
}
function travel(decision,expected,time) {
  assert.equal(decision.type,'cross-map');
  assert.equal(decision.targetMapId,expected);
  const targetPlan=plans.get(expected), sourcePortal=decision.sourcePortal;
  const resolved=resolvePortalDestination(targetPlan,sourcePortal);
  assert.ok(resolved.ok,resolved.code);
  const input={sourcePlan:activePlan,targetPlan,fieldState:decision.fieldState,movementState,
    sourcePortal,targetPortal:resolved.portal,viewport,travelToken:decision.travelToken,nextSceneEpoch:++epoch};
  const commit=planCrossMapPortalCommit(input);
  const logical=planCrossMapPortalArrival(input);
  assert.deepEqual(commit.movementState,logical.movementState);
  assert.deepEqual(commit.fieldState.portalTravel,logical.fieldState.portalTravel);
  assert.equal(commit.fieldState.mapId,expected);
  assert.ok(validateFieldTree(commit.renderRoot).ok);
  stationPatch(targetPlan.portalLogicalIndex,commit.renderRoot.children,time);
  ({fieldState,movementState,activePlan}=commit);
  console.log(time,expected,resolved.portal.name,resolved.portal.sourceOrder,movementState.worldX,movementState.worldY);
}
assert.equal(up(500).type,'none');
travel(up(520),'222020110',520);
travel(up(540,'out00'),'222020100',540);
travel(up(600),'222020110',600);
assert.equal(due(14980).type,'none');
travel(due(15000),'222020111',15000);
assert.equal(due(24980).type,'none');
travel(due(25000),'222020200',25000);
assert.equal(up(25500).type,'none');
travel(up(25520),'222020210',25520);
travel(due(40000),'222020211',40000);
travel(due(50000),'222020100',50000);
assert.equal(fieldState.portalTravel.passenger,undefined);
