import {projectBackCameraUpdates} from '../components/ms-field/src/back-view-projection.mjs';
import {projectObjFlowCameraUpdates} from '../components/ms-field/src/obj-flow-view-projection.mjs';
import {projectViewportRelayoutUpdates} from '../components/ms-field/src/viewport-view-projection.mjs';

// First publication always projects the final camera. Supply the viewport when
// the layout is new or resized, omit it for an already sized field.
export function projectFieldViewUpdates(targets, camera, viewport) {
  const layout = viewport ? projectViewportRelayoutUpdates(targets, viewport, camera) : [];
  // A relayout owns both axes, including an axis omitted because its final
  // value already matches the committed node. Never merge an old-layout
  // camera delta into that node.
  if (layout.length) {
    const resolved = new Set(layout.map(patch => patch.key));
    targets = targets.filter(node => !resolved.has(node.key));
  }
  return [...layout, ...projectBackCameraUpdates(targets, camera), ...projectObjFlowCameraUpdates(targets, camera)];
}

// Field geometry is fixed for a scene. Resolve the saved keys against the last
// committed nodes, never against a candidate that might have been rejected.
export function createFieldView(scene) {
  const keys = scene.root.children.filter(n => n.data.layout &&
    (n.tag === 'ms-map-back' || n.tag === 'ms-map-object')).map(n => n.key);
  return (camera, viewport, resized) => {
    const attrs = scene.root.attrs;
    if (!resized && Number(attrs['camera-x']) === camera.cameraX &&
        Number(attrs['camera-y']) === camera.cameraY) return [];
    return projectFieldViewUpdates(keys.map(scene.get), camera, resized ? viewport : null);
  };
}
