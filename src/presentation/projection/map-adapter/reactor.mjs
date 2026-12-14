/** A fixed world-order interval with a retained frame selection. */
export function reactorDrawable(template, instance, {sortKey, sourceOrder, state}) {
  if (!template.instances.includes(instance) || !Number.isSafeInteger(sortKey) ||
      !Number.isSafeInteger(sourceOrder) || !template.graph[state]) throw new TypeError('Invalid reactor binding');
  const frames = template.sprites.map((sprite, frame) => Object.freeze({
    frame, width:sprite.width, height:sprite.height, origin:sprite.origin, delay:sprite.delay ?? 0,
    resource:Object.freeze({namespace:'resource.Map', key:sprite.key, contentVersion:'sha256:' + sprite.sha256}),
  }));
  return Object.freeze({stableId:instance.key, mapId:instance.mapId, sourceKind:'reactor', sourceGroup:'reactor',
    updateClass:'external', resolved:true, worldX:instance.x, worldY:instance.y, flip:instance.flip,
    sourceOrder, tieKey:sourceOrder, sortKey, sortKeySource:'product', frames:Object.freeze(frames),
    presentation:Object.freeze({frameIndex:template.graph[state].frame})});
}

export function withReactors(scene, reactors) {
  if (!reactors?.length) return scene;
  const ids = new Set(scene.drawables.map(d => d.stableId));
  const resources = new Map(scene.resources.map(r => [r.key, r]));
  for (const d of reactors) {
    if (d.mapId !== scene.mapId || d.sourceKind !== 'reactor' || ids.has(d.stableId))
      throw new TypeError('Mismatched or duplicate reactor');
    ids.add(d.stableId);
    for (const {resource} of d.frames) {
      const previous = resources.get(resource.key);
      if (previous && previous.contentVersion !== resource.contentVersion) throw new TypeError('Reactor resource collision');
      resources.set(resource.key, resource);
    }
  }
  return Object.freeze({...scene, drawables:Object.freeze([...scene.drawables,...reactors]),
    resources:Object.freeze([...resources.values()])});
}
