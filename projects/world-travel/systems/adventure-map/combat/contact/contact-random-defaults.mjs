import { createContactRandom } from './contact-random.mjs';
export function contactRandomDefaults(resultRandom, jitterRandom) {
  if (!resultRandom || !jitterRandom) {
    const seeds = globalThis.crypto.getRandomValues(new Uint32Array(2));
    resultRandom ??= createContactRandom({id:'contact:result',seed:seeds[0]});
    jitterRandom ??= createContactRandom({id:'contact:jitter',seed:seeds[1]});
  }
  return {resultRandom,jitterRandom};
}
