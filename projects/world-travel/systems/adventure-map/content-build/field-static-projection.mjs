/**
 * M3 bridge: static Field RenderNode for adventure-map (live FSDB projection).
 * Bundle build publishes `struct.AdventureFieldPlan/bootstrap`; browser
 * executables consume that record through `field-scene-runtime.mjs`.
 */
import { buildFieldProjection } from "../../../../../src/presentation/components/ms-field/src/field-project.mjs";
import { createStaticFieldState, FIELD_MAP_222000000 } from "../../../../../src/presentation/components/ms-field/src/field-state.mjs";
import { buildCanonicalAdventureAvatarContent } from "../../../scripts/pwa/read-adventure-fsdb.mjs";

export { FIELD_MAP_222000000, createStaticFieldState };

/**
 * @param {{
 *   gameRoot: string,
 *   viewport: { width: number, height: number },
 *   mapId?: string,
 *   fieldState?: object,
 * }} input
 */
export async function projectAdventureMapFieldScene(input) {
  const { viewport } = input;
  if (!viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)) {
    throw new TypeError("viewport width and height are required");
  }
  if (viewport.width <= 0 || viewport.height <= 0) {
    throw new TypeError("viewport width and height must be positive");
  }
  const canonical = !input.avatarPlan && input.gameRoot
    ? await buildCanonicalAdventureAvatarContent({ gameRoot: input.gameRoot }) : null;
  const avatarPlan = input.avatarPlan ?? canonical?.plan ?? null;
  return buildFieldProjection({
    gameRoot: input.gameRoot,
    mapId: input.mapId ?? FIELD_MAP_222000000,
    viewport,
    fieldState: input.fieldState ?? createStaticFieldState({ mapId: input.mapId }),
    avatarPlan,
    avatarExpressionPlans: input.avatarExpressionPlans ?? canonical?.feedbackPlans,
    worldInsertionKeys: input.worldInsertionKeys,
    reactors: input.reactors,
  });
}
