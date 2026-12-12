/** Project an already admitted World Travel FieldPlan into host inputs. This is
 * a product adapter, not a second content validator or a public MapDefinition ABI.
 * Mob/skill plan identity is retained for original seed and compatibility checks.
 */
export function logicalMapInput(plan) {
  const {mapId,mobPlan,fieldState,mapEnvironment,movementConfig,footholdCollisionPlan,
    ropeCollisionPlan,portalLogicalIndex,npcCapability}=plan;
  return Object.freeze({mapId,mobPlan,fieldState,mapEnvironment,movementConfig,footholdCollisionPlan,
    ropeCollisionPlan,portalLogicalIndex,...(npcCapability===undefined?{}:{npcCapability})});
}
