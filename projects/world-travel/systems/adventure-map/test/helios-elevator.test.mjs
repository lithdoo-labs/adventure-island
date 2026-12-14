import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readReactorTemplate} from '../../../../../src/content/map/reactor.mjs';
import {bindHeliosStation} from '../content-build/helios-binding.mjs';
import {buildPortalLogicalIndex} from '../portal/logic/portal-logical-index.mjs';
import {evaluatePortalOnUpEdge, idlePortalTravelAfterFailedPrepare} from '../portal/logic/portal-decision.mjs';
import {passengerTransfer, passengerArrival, scheduleAt, stationAt, tripStillValid,
  heliosLanding, heliosMaps} from '../transport/helios-elevator.mjs';

const read = name => JSON.parse(readFileSync(new URL('../../../design/references/M9-HELIOS-'+name+'.json',import.meta.url)));
const data = read('ROUTE');
const template = readReactorTemplate(read('REACTOR'));
const indexes = data.stations.map(s => {
  const id=String(s.mapId);
  const rows=[{...s.entrance,sourceOrder:5}];
  const {elevator}=bindHeliosStation(template,id);
  return buildPortalLogicalIndex(id,rows,new Set(heliosMaps),elevator);
});
function attempt(index,ms,grounded=true) {
  const {x,y}=index.entries[0];
  return evaluatePortalOnUpEdge({activePlan:{mapId:index.mapId},portalIndex:index,
    fieldState:{player:{worldX:x,worldY:y}},movementState:{grounded,contact:grounded?{}:null},transportMs:ms});
}

test('only the docked station admits a grounded passenger after the last opening frame',()=>{
  for(const [ms,expected] of [[0,-1],[500,-1],[520,0],[540,0],[14980,0],[15000,-1],[15020,-1],
    [24980,-1],[25000,-1],[25520,1],[39980,1],[40000,-1],[49980,-1],[50000,-1],[50520,0]]) {
    for(const [side,index] of indexes.entries()){
      assert.equal(stationAt(index,ms).open,expected===side);
      assert.equal(attempt(index,ms).type,expected===side?'cross-map':'none');
      assert.equal(attempt(index,ms,false).type,'none');
    }
  }
  assert.equal(scheduleAt(120000,{dwellMs:60000,rideMs:60000}).side,1);
  assert.throws(()=>scheduleAt(-1));
});

test('stale boarding and departure cannot publish; late rides retain their original destination',()=>{
  const entry=attempt(indexes[0],14980).sourcePortal;
  assert.ok(tripStillValid(entry,14999));
  assert.ok(!tripStillValid(entry,15000));
  const field={mapId:'222020110',portalTravel:passengerArrival(entry)};
  const depart=passengerTransfer(field,15000);
  assert.equal(depart.targetMap,222020111);
  assert.ok(!tripStillValid(depart,25000));
  assert.equal(passengerTransfer(field,79000).targetMap,222020200);
  const riding={mapId:'222020111',portalTravel:passengerArrival(depart)};
  assert.equal(passengerTransfer(riding,24999),null);
  assert.equal(passengerTransfer(riding,25000).targetMap,222020200);
  assert.deepEqual(passengerArrival(passengerTransfer(riding,25000)),{});
  assert.equal(passengerTransfer({...field,portalTravel:{...field.portalTravel,phase:'preparing'}},15000),null);
  let retry=idlePortalTravelAfterFailedPrepare(riding,'LOAD',25000);
  assert.equal(passengerTransfer(retry,25999),null);
  assert.equal(passengerTransfer(retry,26000).targetMap,222020200);
  retry=idlePortalTravelAfterFailedPrepare(retry,'LOAD',26000);
  retry=idlePortalTravelAfterFailedPrepare(retry,'LOAD',27000);
  assert.equal(passengerTransfer(retry,28000).targetMap,222020100);
});

test('no partial corridor, unknown script or ambiguous spawn fallback',()=>{
  const row={...data.stations[0].entrance,sourceOrder:5};
  const [lower]=indexes;
  assert.throws(()=>buildPortalLogicalIndex(lower.mapId,[row],new Set(),lower.elevator),/Incomplete/);
  for(const change of [{script:'other'},{pt:7},{pn:'other'}]){
    const index=buildPortalLogicalIndex(lower.mapId,[{...row,...change}],new Set(heliosMaps),lower.elevator);
    assert.equal(index.entries[0].enabled,false);
  }
  assert.equal(buildPortalLogicalIndex(lower.mapId,[row],new Set(heliosMaps)).entries[0].enabled,false);
  for(const [map,sourceOrder,name,x,y] of data.landingCandidates){
    const mapId=String(map);
    const point={sourceOrder,name,x,y,type:name==='sp'?0:1};
    assert.equal(heliosLanding({mapId,entries:[{...point,sourceOrder:21},point]}),point);
    assert.equal(heliosLanding({mapId,entries:[{...point,x:x+1}]}),null);
  }
});
