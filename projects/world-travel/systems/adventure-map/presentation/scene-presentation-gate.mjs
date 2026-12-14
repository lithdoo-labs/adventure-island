/** Shared MSC presentation contract. */
export { createScenePresentationGate } from '../../../../../src/presentation/components/ms-viewport/src/scene-presentation-gate.mjs';
import { sceneEventFromOwnerPublication as normalize } from '../../../../../src/presentation/components/ms-viewport/src/scene-presentation-gate.mjs';
export const sceneEventFromOwnerPublication = (event, ownerSubsystemKey = 'adventure-map') => normalize(event, ownerSubsystemKey);
