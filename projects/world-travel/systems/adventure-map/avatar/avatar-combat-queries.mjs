/** World Travel projections for one private Avatar tick, not committed movement.
 * Body/action selection and presentation assets stay behind this product adapter.
 */
import { selectAvatarContactInput } from '../combat/contact/contact-runtime.mjs';

export function avatarCombatQueries(args) {
  return {
    attack() {
      const { presentation, fieldState } = args;
      return Object.freeze({
        presentation: Object.freeze({sceneEpoch:presentation.sceneEpoch,elapsedMs:presentation.elapsedMs,
          activeBody:Object.freeze({kind:presentation.activeBody.kind}),morphRemainingMs:presentation.morphRemainingMs}),
        player:Object.freeze({worldX:fieldState.player.worldX,worldY:fieldState.player.worldY}),
      });
    },
    contact: state => selectAvatarContactInput({...args,state}),
    movement: () => args.movement,
    bodyKind: () => args.presentation.activeBody.kind,
  };
}
