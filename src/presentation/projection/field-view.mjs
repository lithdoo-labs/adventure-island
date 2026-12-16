import {projectBackCameraUpdates} from '../components/ms-field/src/back-view-projection.mjs';
import {projectObjFlowCameraUpdates} from '../components/ms-field/src/obj-flow-view-projection.mjs';
import {projectViewportRelayoutUpdates} from '../components/ms-field/src/viewport-view-projection.mjs';

// Field geometry is fixed for a scene. Resolve the saved keys against the last
// committed nodes, never against a candidate that might have been rejected.
export function createFieldView(scene) {
  const keys = scene.root.children.filter(n => n.data.layout &&
    (n.tag === 'ms-map-back' || n.tag === 'ms-map-object')).map(n => n.key);
  return (camera, viewport, resized) => {
    const attrs = scene.root.attrs;
    if (!resized && Number(attrs['camera-x']) === camera.cameraX &&
        Number(attrs['camera-y']) === camera.cameraY) return [];
    const targets = keys.map(scene.get);
    const updates = [...projectBackCameraUpdates(targets, camera), ...projectObjFlowCameraUpdates(targets, camera)];
    // Relayout supplies final attributes calculated with the new dimensions.
    if (resized) updates.push(...projectViewportRelayoutUpdates(targets, viewport, camera));
    return updates;
  };
}
