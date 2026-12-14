// Render state restores only sustained music. Cues are published after a successful tick commit.
const skillKey = field => 'audio:skill:e' + field.sceneEpoch;
const hitKey = field => 'audio:player:e' + field.sceneEpoch;
const mobKey = mob => 'audio:' + mob.key;
const player = (key, group, data, attrs = {}) => ({key, tag: 'ms-audio', attrs: {group, ...attrs}, data, children: []});

export function sceneAudio(field) {
  const children = [];
  if (field.music) children.push(player('audio:bgm:e' + field.sceneEpoch, 'bgm', {track: field.music}, {loop: 'true'}));
  if (field.skillSet?.sounds) children.push(player(skillKey(field), 'skill', {clips: field.skillSet.sounds}));
  if (field.boss?.sounds) {
    const {CharDam1, CharDam2, ...clips} = field.boss.sounds;
    children.push(player(hitKey(field), 'character', {clips: {CharDam1, CharDam2}}));
    for (const slot of field.boss.slots) children.push(player(mobKey(slot), 'mob', {clips}));
  }
  return {key: 'audio:mixer', tag: 'ms-audio-mixer', attrs: {}, data: {volume: 1}, children};
}

// OpenMS 07994de combatSoundVolume (009894f3). Scalar gain, no stereo pan.
export function combatVolume(source, listener) {
  const dx = source.worldX - listener.worldX, dy = source.worldY - listener.worldY;
  const distance = Math.sqrt(dx * dx + dy * dy + 0.001);
  return (distance < 250 ? 100 : distance > 1000 ? 40 : Math.trunc(120 - distance * 0.08)) / 100;
}

// Original Sound_DX8 attenuation at full volume. User/group gains remain independent.
function combatGain(source, listener) {
  const volume = Math.trunc(128 * combatVolume(source, listener));
  const centibels = 625 - Math.trunc(1280000 / (15 * volume + 128));
  return 10 ** (centibels / 2000);
}

function play(targetKey, clip, serial, volume = 1) {
  return {targetKey, name: 'play', data: {clip, volume, eventId: targetKey + ':' + clip + ':' + serial}};
}

export function skillSound(field, skills) {
  return play(skillKey(field), skills.activeCast.skill.id, skills.serial);
}

export function attackSounds(events, before, boss, listener) {
  for (const [i, mob] of boss.mobs.entries()) {
    if (mob.castSerial > (before.mobs[i]?.castSerial ?? 0)) {
      events.push(play(mobKey(mob), mob.action === 'attack1' ? 'Attack1' : 'Attack2',
        mob.castSerial, combatGain(mob, listener)));
    }
  }
}

export function damageSounds(events, boss, request, listener) {
  // One cue per target, independent of the number of displayed lines or the knockback threshold.
  for (const target of request.targets) {
    if (!target.hit || !target.damage.some(n => n > 0)) continue;
    const mob = boss.mobs.find(m => m.key === target.key);
    if (mob) events.push(play(mobKey(mob), mob.hp ? 'Damage' : 'Die', request.serial, combatGain(mob, listener)));
  }
}

export function incomingSound(field, boss, outcome, listener) {
  if (outcome?.kind !== 'damage' || outcome.sourceKind !== 'ordinary' || !(outcome.amount > 0)) return;
  const clip = {attack1: 'CharDam1', attack2: 'CharDam2'}[outcome.action];
  const mob = boss.mobs.find(m => m.key === outcome.sourceInstanceId);
  if (clip && mob) return play(hitKey(field), clip, outcome.eventId, combatGain(mob, listener));
}
