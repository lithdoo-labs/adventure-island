import {footholdYAtX} from '../movement/foothold-collision-plan.mjs';
import {physicalBoundsFromFootholds} from '../movement/movement-dynamics.mjs';

export function advanceOnGround(state, segments, dx, tolerance) {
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
