/** Independent World Travel oracle for the two products' Free Market regression tests. */
import {createNpcRuntime, advanceNpcRuntime} from '../../projects/world-travel/systems/adventure-map/npc/npc-runtime-state.mjs';
import {npcFrameAt} from '../../projects/world-travel/systems/adventure-map/npc/npc-plan.mjs';
import {planWorldRanks} from '../../projects/world-travel/systems/adventure-map/presentation/field/world-rank-plan.mjs';
import {playerWorldOrderKey} from '../../src/content/map/world-order.mjs';

export function freeMarketRanks(field, movement) {
  return planWorldRanks({
    staticUnits: field.staticUnits,
    dynamics: [...field.npcOrderKeys, {
      key: field.player.nodeKey,
      orderKey: playerWorldOrderKey({...field.player, layer: movement.layer, zM: movement.platform}),
    }],
  }).ranks;
}

export function* freeMarketFrames(plan, nodes, ticks) {
  let state = createNpcRuntime(plan);
  for (let tick = 0; tick <= ticks; tick++) {
    if (tick) state = advanceNpcRuntime(plan, state);
    const frames = nodes.map(({data}, i) => {
      const p = state.placements[i];
      return {sequence: tick,
        bodyPhaseMs: p.bodyPhaseMs, bodyFrame: npcFrameAt(data.bodyClip, p.bodyPhaseMs),
        markerSemantic: p.markerSemantic, markerPhaseMs: p.markerPhaseMs, markerFrame: null,
        mediaPhaseMs: p.mediaPhaseMs, mediaFrame: data.screenPlan ? npcFrameAt(data.screenPlan.media, p.mediaPhaseMs) : null};
    });
    yield {tick, frames};
  }
}
