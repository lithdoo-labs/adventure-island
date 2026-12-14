import {footholdYAtX} from '../../../../../src/simulation/movement/foothold-collision-plan.mjs';
import {physicalBoundsFromFootholds} from '../../../../../src/simulation/movement/movement-dynamics.mjs';

// OpenMS skill-rush reference. Accumulate the original 30 ms quanta inside the 20 ms host.
export function startRush(request) {
  const stride = Math.trunc(request.range / 8) * (request.facing === 'left' ? -1 : 1);
  return {stride, ageMs: 0, carryMs: 0};
}

function advanceOnGround(state, segments, dx, tolerance) {
  const x = state.worldX + dx;
  const bounds = physicalBoundsFromFootholds(segments);
  if (!state.grounded || !bounds || x < bounds.left || x > bounds.right) return null;
  let nearest = null;
  for (const segment of segments) {
    if (segment.x1 === segment.x2 && segment.layer === state.layer &&
        (segment.x1 - state.worldX) * Math.sign(dx) > 0 && (x - segment.x1) * Math.sign(dx) >= 0 &&
        state.worldY > Math.min(segment.y1, segment.y2) && state.worldY <= Math.max(segment.y1, segment.y2)) return null;
    if (segment.x1 >= segment.x2) continue;
    const y = footholdYAtX(segment, x);
    if (y === null) continue;
    const distance = Math.abs(y - state.worldY);
    if (distance <= tolerance && (!nearest || distance < nearest.distance)) nearest = {distance, segment, y};
  }
  if (!nearest) return null;
  const {layer, platform, id: footholdId} = nearest.segment;
  return {...state, worldX: x, worldY: nearest.y, velocityX: 0, velocityY: 0, layer, platform,
    mode: 'stand', locomotion: 'stand', contact: {layer, platform, footholdId}};
}

export function stepRush(movement, motion, deltaMs, segments) {
  let {stride, ageMs, carryMs} = motion;
  carryMs += deltaMs;
  while (carryMs >= 30 && ageMs < 270) {
    const decaying = ageMs >= 90;
    if (decaying) stride = Math.trunc(stride * 0.8);
    const tolerance = decaying ? Math.abs(stride) : Math.max(30, stride);
    const next = advanceOnGround(movement, segments, stride, tolerance);
    if (!next) return {movement, rush: null};
    movement = next;
    carryMs -= 30;
    ageMs += 30;
  }
  return {movement, rush: ageMs >= 270 ? null : {stride, ageMs, carryMs}};
}
