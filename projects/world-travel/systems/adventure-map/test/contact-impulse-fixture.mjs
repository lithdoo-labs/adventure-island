import { createMovementState } from '../../../../../src/simulation/movement/movement-sim.mjs';
import { stepMovementForMap } from '../../../../../src/simulation/movement/movement-step.mjs';
import { movementIntentFromHeld } from '../../../../../src/simulation/movement/movement-intent.mjs';
import { stepContactTick } from '../combat/contact/contact-state.mjs';
import { inputFor, stateWith } from './contact-state-fixture.mjs';

export const config = Object.freeze({ walkSpeed: 125, gravityAcc: 2000, fallSpeed: 670, jumpSpeed: 555,
  swimForce: 120000, swimSpeed: 140, swimSpeedDec: 0.9, floatDrag1: 100000 });
export const ground = Object.freeze({ segments: [{ id: 1, layer: 2, platform: 3, x1: -1000, y1: 0, x2: 1000, y2: 0 }] });
export const empty = Object.freeze({ segments: [] });
export const idle = movementIntentFromHeld([]);
export function movement(overrides = {}) {
  return Object.freeze({ ...createMovementState({ worldX: 0, worldY: 0, facing: 'left', segments: ground.segments }), ...overrides });
}
export function outcome(amount = 200) {
  const state = stateWith([amount]); return stepContactTick(state, inputFor(state)).outcome;
}
export function step(state, intent = idle, footholds = empty, ropes = empty, edges = {}) {
  return stepMovementForMap(state, intent, footholds, ropes, config, { swim: state.medium === 'water' ? 1 : 0 }, edges);
}
