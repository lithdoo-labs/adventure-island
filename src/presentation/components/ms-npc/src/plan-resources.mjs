// Catalog plans are shared by every actor in a map. Keep epoch/owner data out of this cache.
const npcResourcesByPlan = new WeakMap();
export function npcPlanResources(plan) {
  let resources = npcResourcesByPlan.get(plan);
  if (!resources) {
    resources = Object.freeze(plan.resources.map(({namespace, key, contentVersion, width, height}) =>
      Object.freeze({resource: Object.freeze({namespace, key, contentVersion}), width, height, mime: "image/png"})));
    npcResourcesByPlan.set(plan, resources);
  }
  return resources;
}
