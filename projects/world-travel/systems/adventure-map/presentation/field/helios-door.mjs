import {stationAt} from '../../transport/helios-elevator.mjs';

export function stationPatch(index,children,ms) {
  const state = stationAt(index,ms);
  if (!state) return null;
  const door = children.find(n => n.tag === 'ms-reactor' && n.data.placementId === state.key);
  if (!door) throw new TypeError('Missing Helios door');
  if (door.data.frameIndex === state.frame) return null;
  return {key:door.key, data:{set:{frameIndex:state.frame}}};
}
