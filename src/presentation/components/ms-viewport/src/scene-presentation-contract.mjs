export const SCENE_PRESENTATION_CHANNEL = 'adventure.scene';
export const SCENE_PRESENTATION_EVENT = 'scene.presentation';
export const SCENE_PRESENTATION_REQUEST = 'scene.presentation.request';
function sceneExact(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).sort().join() !== [...fields].sort().join()) throw new TypeError('invalid scene presentation fields');
}
function sceneString(value, max) {
  if (typeof value !== 'string' || !value || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new TypeError('invalid scene presentation identity');
}
function sceneCounter(value, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) throw new TypeError('invalid scene presentation counter');
}
export function validateSceneBinding(value) {
  sceneExact(value, ['sceneRootKey','sceneEpoch','bindingId',...(Object.hasOwn(value ?? {},'requestId') ? ['requestId'] : [])]);
  sceneString(value.sceneRootKey,256); sceneString(value.bindingId,128); sceneCounter(value.sceneEpoch);
  if (value.requestId !== undefined) sceneString(value.requestId,128);
  return Object.freeze({...value});
}

// Worker and renderer share an absolute deadline, not a timeOrigin.
export const COVER_MS = 180;
export const transitionNow = () => performance.timeOrigin + performance.now();

function validateTransition(data) {
  sceneExact(data, ['phase', 'blackAt']);
  if (!['cover', 'hold'].includes(data.phase) || !Number.isFinite(data.blackAt) || data.blackAt < 0)
    throw new TypeError('invalid map transition');
}

export function validateViewportData(data) {
  sceneExact(data, ['presentation','npcSource','npcPreparation','transition'].filter(k => Object.hasOwn(data ?? {}, k)));
  if (data.transition != null) validateTransition(data.transition);
  for(const key of ['npcSource','npcPreparation'])if(data[key]!=null){const v=data[key];sceneExact(v,['planStamp','sceneEpoch',...(key==='npcPreparation'?['token']:[])]);
    if(!/^sha256:[0-9a-f]{64}$/u.test(v.planStamp))throw new TypeError('NPC viewport stamp');sceneCounter(v.sceneEpoch);if(key==='npcPreparation')sceneString(v.token,128);}
  return data.presentation === undefined ? null : validateSceneBinding(data.presentation);
}
export function validateSceneRequest(data) {
  sceneExact(data,['sceneRootKey','sceneEpoch','bindingId','requestId']); return validateSceneBinding(data);
}
export function validateSceneStatus(data) {
  sceneExact(data,['sceneRootKey','sceneEpoch','bindingId','requestId','connection','attempt','sequence','state']);
  validateSceneBinding(Object.fromEntries(['sceneRootKey','sceneEpoch','bindingId','requestId'].map(k=>[k,data[k]])));
  sceneCounter(data.connection,1); sceneCounter(data.attempt); sceneCounter(data.sequence,1);
  if (!['loading','ready','error'].includes(data.state)) throw new TypeError('invalid scene presentation state');
  return data;
}
