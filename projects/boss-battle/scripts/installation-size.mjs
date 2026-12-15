import assert from 'node:assert/strict';

// Advisory only. The PWA installer enforces object size, entry count and total byte limits.
export function installationSize(content, totalBytes, maps, {nonAudioWarningMiB}) {
  assert.ok(Number.isFinite(nonAudioWarningMiB) && nonAudioWarningMiB > 0, 'invalid temporary non-audio budget');
  let audioBytes = 0;
  const images = new Map();
  for (const entry of content) {
    const bytes = Buffer.byteLength(entry.body, 'base64');
    if (entry.namespace === 'resource.Sound') audioBytes += bytes;
    if (entry.namespace === 'resource.Mob' || (entry.namespace === 'resource.Effect' && entry.key.startsWith('mob/'))) {
      const id = entry.key.split('/')[1];
      images.set(id, (images.get(id) ?? 0) + bytes);
    }
  }
  const nonAudioBytes = totalBytes - audioBytes;
  // A template may appear multiple times in an arena or be shared across arenas.
  const mobImageBytesByMap = Object.fromEntries(maps.filter(map => map.bosses.length).map(({mapId, bosses}) =>
    [mapId, [...new Set(bosses)].reduce((sum, id) => sum + (images.get(id) ?? 0), 0)]));
  return {audioBytes, nonAudioBytes, mobImageBytesByMap, temporaryWarningMiB: nonAudioWarningMiB,
    overWarning: nonAudioBytes > nonAudioWarningMiB * 1024 ** 2};
}
