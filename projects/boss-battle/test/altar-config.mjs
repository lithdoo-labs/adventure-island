import {readFile} from 'node:fs/promises';

export const project = JSON.parse(await readFile(new URL('../content/project.json', import.meta.url)));
export const altarConfig = project.mapMonsters.find(m => m.kind === 'altar');
export const areaEnabled = altarConfig.experimental.areaMode !== 'off';
export const radiusEnabled = altarConfig.experimental.radiusMode !== 'off';
export const threshold = altarConfig.hitThreshold === 'minDamage' ? project.playerDamage.min : altarConfig.hitThreshold;
export const altarIds = ['8800003', '8800004', '8800005', '8800006', '8800007', '8800008', '8800009', '8800010', '8800000', '8800001', '8800002'];
export const stats = await Promise.all(altarIds.map(async id => {
  const {mob} = JSON.parse(await readFile(new URL('../research/bosses/zakum/' + id + '.json', import.meta.url)));
  return {hp: Math.ceil(mob.info.maxHP / altarConfig.hpDivisor), heal: Math.ceil(mob.info.hpRecovery / altarConfig.hpDivisor)};
}));
