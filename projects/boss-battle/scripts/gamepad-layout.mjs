import {controlsButtonFromGamepadIndex as standardButton} from '../../../frameworks/loom-realm/game-libs/game-common-controls/src/controls-machine.ts';
export * from '../../../frameworks/loom-realm/game-libs/game-common-controls/src/controls-machine.ts';

// Swap LB/LT and RB/RT before the controls machine combines gamepad and keyboard input.
const shoulders = new Map([[4, 6], [6, 4], [5, 7], [7, 5]]);

export function controlsButtonFromGamepadIndex(index) {
  return standardButton(shoulders.get(index) ?? index);
}
