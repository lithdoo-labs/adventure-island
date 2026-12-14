import {seekClipPresentation} from '../../../../../src/presentation/components/ms-avatar/src/presentation-timing.mjs';

// Reserve consecutive ranks around the player, keeping all existing world order intact.
export function placeTracks(ranks, player, tracks, hosts) {
  const at = Number(ranks[player]);
  for (const key of Object.keys(ranks)) {
    if (Number(ranks[key]) > at) ranks[key] = String(Number(ranks[key]) + tracks.length);
  }
  let below = at, above = at + tracks.filter(t => t.behind).length + 1;
  ranks[player] = String(above - 1);
  tracks.forEach((track, i) => { ranks[hosts[i].key] = String(track.behind ? below++ : above++); });
}

export function projectTracks(tracks, hosts, state, movement, add) {
  tracks.forEach((track, i) => {
    const {key, data: {clip}} = hosts[i];
    const active = state.effects.findLast(effect => effect.id === track.id &&
      effect.elapsedMs >= track.startMs && effect.elapsedMs < track.endMs);
    if (!active) return add({key, attrs: {set: {visible: 'false'}}});
    const elapsed = active.elapsedMs - track.startMs;
    const {frameIndex, elapsedWithinFrame} = seekClipPresentation(clip, elapsed);
    const {a0 = 255, a1 = a0} = track.alpha[frameIndex];
    const opacity = Math.round(a0 + (a1 - a0) * elapsedWithinFrame / clip.frames[frameIndex].durationMs);
    add({key, attrs: {set: {visible: 'true', facing: active.facing, opacity: String(opacity),
      'world-x': String(movement.worldX), 'world-y': String(movement.worldY),
      'elapsed-ms': String(elapsed), 'frame-index': String(frameIndex)}}});
  });
}
