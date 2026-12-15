// OpenMS 07994de combatSoundVolume (009894f3). Scalar gain, no stereo pan.
export function combatVolume(source, listener) {
  const dx = source.worldX - listener.worldX, dy = source.worldY - listener.worldY;
  const distance = Math.sqrt(dx * dx + dy * dy + 0.001);
  return (distance < 250 ? 100 : distance > 1000 ? 40 : Math.trunc(120 - distance * 0.08)) / 100;
}

// Original Sound_DX8 attenuation at full volume. User/group gains remain independent.
export function combatGain(source, listener) {
  const volume = Math.trunc(128 * combatVolume(source, listener));
  const centibels = 625 - Math.trunc(1280000 / (15 * volume + 128));
  return 10 ** (centibels / 2000);
}
