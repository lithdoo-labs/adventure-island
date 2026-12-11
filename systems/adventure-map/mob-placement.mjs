/** Summons own their spawn placement. Authored placements are indexed once per immutable map. */
const indices=new WeakMap();

export function mobPlacement(plan,mob) {
  if (mob.summon) return mob.summon.placement;
  let byId=indices.get(plan);
  if (!byId) {
    byId=new Map(plan.placements.map(p=>[p.placementId,p]));
    indices.set(plan,byId);
  }
  return byId.get(mob.placementId);
}
