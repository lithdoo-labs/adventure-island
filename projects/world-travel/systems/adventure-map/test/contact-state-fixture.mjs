import { createContactRandom, createContactRandomSequence } from '../combat/contact/contact-random.mjs';
import { createContactState } from '../combat/contact/contact-state.mjs';

export const rect = (left = -22, top = -65, right = 22, bottom = 0) => ({ left, top, right, bottom });
export const shape = (mainRect = rect(), contactRects = [], facing = 'left') => ({ mainRect, contactRects, facing });
export const point = (worldX = 0, worldY = 0) => ({ worldX, worldY });
export const motion = (previous = point(), current = previous, discontinuous = false) => ({ previous, current, discontinuous });
export function stateWith(words = [1], overrides = {}) {
  return createContactState({ resultRandom: createContactRandomSequence({ id: 'results', words }),
    jitterRandom: createContactRandom({ id: 'jitter', seed: 123 }), admission: 'ready', ...overrides });
}
export function inputFor(state, overrides = {}) {
  return { tick: state.nextTick, sceneEpoch: state.sceneEpoch, geometryRevision: state.geometryRevision,
    player: { targetId: state.targetId, frame: shape(), motion: motion(), numberAnchor: point(0, -70) },
    candidates: [{ instanceId: 'mob:1', sourcePlacementId: 'placement:1', sourceOrder: 1,
      sceneEpoch: state.sceneEpoch, active: true, frame: { ...shape(rect(-50, -100, 50, 0)), eligible: true }, motion: motion() }],
    ...overrides };
}
