import {createReactor, setReactorState, sampleReactor} from '../../../../../src/simulation/map/reactor.mjs';

// Product policy for exploration. The source event's two 60s values are configurable.
export const exploration = Object.freeze({dwellMs:15_000, rideMs:10_000});
const stops = Object.freeze(['222020100', '222020200']);
const waits = Object.freeze(['222020110', '222020210']);
const rides = Object.freeze(['222020111', '222020211']);
export const heliosMaps = Object.freeze([...stops,...waits,...rides]);

// A name alone is ambiguous on both platforms and waiting maps.
const arrivals = new Map([
  [stops[0], [4,'st00',8,358]], [stops[1], [0,'sp',-27,1994]],
  [waits[0], [0,'sp',-115,-39]], [waits[1], [0,'sp',-96,-28]],
  [rides[0], [0,'sp',-72,96]], [rides[1], [0,'sp',-72,96]],
]);

export function heliosLanding(index) {
  const binding = arrivals.get(index.mapId);
  if (!binding) return null;
  const [order,name,x,y] = binding;
  return index.entries.find(p => p.sourceOrder === order && p.name === name &&
    p.x === x && p.y === y && p.type === (name === 'sp' ? 0 : 1)) ?? null;
}

export function isStationPortal(mapId, p) {
  return stops.includes(mapId) && p.name === 'in00' && p.type === 8 && p.script === 'elevator'
    && p.targetMap === 999999999 && p.targetName === '';
}

export function scheduleAt(ms, {dwellMs,rideMs}=exploration) {
  if (![ms,dwellMs,rideMs].every(Number.isSafeInteger) || ms < 0 || dwellMs <= 0 || rideMs <= 0 ||
      !Number.isSafeInteger(ms + 2*(dwellMs+rideMs))) throw new RangeError('Invalid elevator time');
  const half = dwellMs+rideMs;
  const trip = Math.floor(ms/half);
  const side = trip % 2;
  const start = trip*half;
  const depart = start+dwellMs;
  const arrive = start+half;
  return Object.freeze({trip, side, start, depart, arrive, docked:ms < depart});
}

// The same sampled state drives admission and the retained station node.
export function stationAt(index, ms) {
  const side = stops.indexOf(index.mapId);
  if (side < 0 || !index.elevator) return null;
  const {graph,key,timing} = index.elevator;
  const schedule = scheduleAt(ms,timing);
  const here = side === schedule.side;
  let door = createReactor(key,graph,1);
  if (here) {
    door = setReactorState(door,0,schedule.start);
    if (!schedule.docked) door = setReactorState(door,1,schedule.depart);
  }
  const sample = sampleReactor(door,ms);
  return {...schedule, key, frame:sample.frame, open:here && schedule.docked && !sample.moving};
}

function request(kind, targetMap, trip) {
  return Object.freeze({name:'helios/'+kind, enabled:true, targetMap:Number(targetMap),
    targetName:arrivals.get(targetMap)[1], elevator:Object.freeze({kind,trip})});
}

export function boardElevator(index, portal, movement, ms) {
  if (!isStationPortal(index.mapId,portal) || !movement?.grounded || !movement.contact) return null;
  const station = stationAt(index,ms);
  if (!station?.open) return null;
  const {trip,side,depart,arrive} = station;
  return request('board',waits[side],Object.freeze({trip,side,depart,arrive}));
}

// Level triggered. A slow load or missed simulation boundary cannot strand a passenger.
export function passengerTransfer(field,ms) {
  const travel = field.portalTravel;
  const trip = travel?.passenger;
  if (!trip || travel.phase === 'preparing' || ms < (travel.retryAt ?? 0)) return null;
  const {side,depart,arrive} = trip;
  const waiting = field.mapId === waits[side];
  if (!waiting && field.mapId !== rides[side]) return null;
  if (travel.failures >= 3) return request('return',stops[side],trip);
  if (ms >= arrive) return request('arrive',stops[1-side],trip);
  return waiting && ms >= depart ? request('depart',rides[side],trip) : null;
}

export function tripStillValid(portal, ms) {
  const event = portal?.elevator;
  if (!event) return true;
  if (event.kind === 'board') return ms < event.trip.depart;
  if (event.kind === 'depart') return ms < event.trip.arrive;
  return true;
}

export function passengerArrival(portal) {
  const event = portal?.elevator;
  return event && ['board','depart'].includes(event.kind) ? {passenger:event.trip} : {};
}

export function stationPatch(index,children,ms) {
  const state = stationAt(index,ms);
  if (!state) return null;
  const door = children.find(n => n.tag === 'ms-reactor' && n.data.placementId === state.key);
  if (!door) throw new TypeError('Missing Helios door');
  if (door.data.frameIndex === state.frame) return null;
  return {key:door.key, data:{set:{frameIndex:state.frame}}};
}
