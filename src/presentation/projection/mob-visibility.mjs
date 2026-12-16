// Cover every pose and both facings. A deferred canvas can still show an
// earlier frame, so the selected frame alone is not a safe visibility bound.
const extents = new WeakMap();
function spriteExtent(template) {
  let extent = extents.get(template);
  if (extent) return extent;
  let radius = 0, above = 0, below = 0;
  for (const action of Object.values(template.actions)) {
    for (const {width, height, origin: [x, y]} of action.frames) {
      radius = Math.max(radius, x, width - x);
      above = Math.max(above, y);
      below = Math.max(below, height - y);
    }
  }
  extent = {radius, above, below};
  extents.set(template, extent);
  return extent;
}

export function mobViewBounds(camera, viewport) {
  if (!viewport || !(viewport.width > 0 && viewport.height > 0)) return null;
  // Wake before entering the viewport, including while the camera pans.
  const pad = 96;
  return {
    left: camera.cameraX - pad, right: camera.cameraX + viewport.width + pad,
    top: camera.cameraY - pad, bottom: camera.cameraY + viewport.height + pad,
  };
}

function outside(view, extent, x, y) {
  return x + extent.radius < view.left || x - extent.radius > view.right ||
    y + extent.below < view.top || y - extent.above > view.bottom;
}

export function deferMobPose(view, template, action, position, host, body) {
  if (!view || !host || !body || body.action !== action) return false;
  if (action !== 'stand' && action !== 'move' && action !== 'fly') return false;
  if (template.actions[action].playback.mode === 'once') return false;
  const extent = spriteExtent(template);
  // The camera may move to the last published location while the mob walks
  // away. In that case flush the host even if its new position is still far.
  return outside(view, extent, position.worldX, position.worldY) &&
    outside(view, extent, Number(host['world-x']), Number(host['world-y']));
}
