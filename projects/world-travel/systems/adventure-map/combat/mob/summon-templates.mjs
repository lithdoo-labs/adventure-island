import {requireMob} from './mob-contract.mjs';

// MobSkill numeric fields are ordered slots. Repeated template IDs are intentional.
export function summonTemplates(binding) {
  const fields = binding.sourceFields;
  const keys = Object.keys(fields).filter(k => /^\d+$/u.test(k)).sort((a,b) => Number(a)-Number(b));
  requireMob(binding.family === 'summon' && keys.length > 0 && keys.length <= 80 &&
    Number.isSafeInteger(fields.limit) && fields.limit > 0, 'invalid summon definition');
  return keys.map((key,i) => {
    requireMob(key === String(i) && Number.isSafeInteger(fields[key]) &&
      /^[0-9]{7}$/u.test(String(fields[key])), 'invalid summon template slot');
    return String(fields[key]);
  });
}
