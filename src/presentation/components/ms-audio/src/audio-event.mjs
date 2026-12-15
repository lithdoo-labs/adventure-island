export function playCue({targetKey, clip, eventId, volume = 1}) {
  if (![targetKey, clip, eventId].every(value => typeof value === 'string' && value.length))
    throw new TypeError('Audio cues require a target, clip and event ID');
  return {targetKey, name: 'play', data: {clip, volume, eventId}};
}
