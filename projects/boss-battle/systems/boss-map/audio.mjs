import {audioMixer, trackPlayer, clipPlayer} from '../../../../src/presentation/components/ms-audio/src/scene-audio.mjs';
import {playCue} from '../../../../src/presentation/components/ms-audio/src/audio-event.mjs';
import {combatGain} from '../../../../src/presentation/components/ms-audio/src/spatial-gain.mjs';
export {combatVolume} from '../../../../src/presentation/components/ms-audio/src/spatial-gain.mjs';

// Render state restores only sustained music. Cues are published after a successful tick commit.
const skillKey = field => 'audio:skill:e' + field.sceneEpoch;
const hitKey = field => 'audio:player:e' + field.sceneEpoch;
const mobKey = mob => 'audio:' + mob.key;

export function sceneAudio(field) {
  const children = [];
  if (field.music) children.push(trackPlayer({key: 'audio:bgm:e' + field.sceneEpoch, track: field.music}));
  if (field.skillSet?.sounds) children.push(clipPlayer({key: skillKey(field), group: 'skill', clips: field.skillSet.sounds}));
  if (field.boss?.sounds) {
    const {CharDam1, CharDam2, ...clips} = field.boss.sounds;
    children.push(clipPlayer({key: hitKey(field), group: 'character', clips: {CharDam1, CharDam2}}));
    for (const slot of field.boss.slots) children.push(clipPlayer({key: mobKey(slot), group: 'mob', clips}));
  }
  return audioMixer({children});
}

function play(targetKey, clip, serial, volume = 1) {
  return playCue({targetKey, clip, volume, eventId: targetKey + ':' + clip + ':' + serial});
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
