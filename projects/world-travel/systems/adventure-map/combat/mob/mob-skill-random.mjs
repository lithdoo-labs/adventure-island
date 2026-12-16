import { nextLcgWord } from '../contact/contact-random.mjs';
import { number, record, requireMob } from './mob-contract.mjs';

export async function deriveSkillSeed(sessionSeed, plan, generation) {
  const bytes = new TextEncoder().encode(JSON.stringify([sessionSeed, plan.mapId, generation, plan.skillPolicyId]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return new DataView(hash).getUint32(0, true);
}

export function createSkillRandom(seed) {
  number(seed, 0, 0xffffffff, true);
  return Object.freeze({ algorithm: 'lcg32-mix-v1', seed, wordState: seed, cursor: 0 });
}

// Jump ahead in logarithmic time when checking a serialized map's RNG cursor.
export function wordAt(seed, cursor) {
  let word = seed, mul = 1664525, add = 1013904223;
  while (cursor > 0) {
    if (cursor % 2) word = (Math.imul(mul, word) + add) >>> 0;
    add = Math.imul(mul + 1, add) >>> 0;
    mul = Math.imul(mul, mul) >>> 0;
    cursor = Math.floor(cursor / 2);
  }
  return word;
}

export function validateSkillRandom(state) {
  record(state, ['algorithm', 'seed', 'wordState', 'cursor'],['tileCursor','areaCursor']);
  if (state.areaCursor!==undefined) number(state.areaCursor,0,Number.MAX_SAFE_INTEGER,true);
  if (state.tileCursor!==undefined) number(state.tileCursor,0,Number.MAX_SAFE_INTEGER,true);
  number(state.seed, 0, 0xffffffff, true);
  number(state.cursor, 0, Number.MAX_SAFE_INTEGER, true);
  requireMob(state.algorithm === 'lcg32-mix-v1' && wordAt(state.seed, state.cursor) === state.wordState,
    'invalid skill random state');
}

export function rollSkillProbability(runtime, percent) {
  number(percent, 0, 100, true);
  if (percent === 100 || percent === 0) return percent === 100;
  const previous = runtime.skillRandom;
  requireMob(Number.isSafeInteger(previous.cursor + 1), 'skill random cursor exhausted');
  const { word, wordState } = nextLcgWord(previous.wordState);
  runtime.skillRandom = Object.freeze({ ...previous, wordState, cursor: previous.cursor + 1 });
  return word < Math.floor(percent * 0x100000000 / 100);
}

export function drawTileWord(runtime) {
  const state=runtime.skillRandom, cursor=state.tileCursor ?? 0;
  requireMob(Number.isSafeInteger(cursor+1),'tile stream exhausted');
  const prior=wordAt((state.seed ^ 0xb16c285f) >>> 0,cursor);
  runtime.skillRandom=Object.freeze({...state,tileCursor:cursor+1});
  return nextLcgWord(prior).word;
}

// Separate rollback cursor for the no-replacement draw. Never advance the
// skill probability, player damage or mist streams when choosing columns.
export function drawAreaIndex(runtime, count) {
  const state = runtime.skillRandom;
  number(count, 1, 9, true);
  let cursor = state.areaCursor ?? 0;
  const limit = Math.floor(0x100000000 / count) * count;
  for (let attempt = 0; attempt < 32; attempt++) {
    requireMob(Number.isSafeInteger(cursor + 1), 'area stream exhausted');
    const {word} = nextLcgWord(wordAt((state.seed ^ 0xac37152b) >>> 0, cursor++));
    if (word < limit) {
      runtime.skillRandom = Object.freeze({...state, areaCursor:cursor});
      return word % count;
    }
  }
  throw new RangeError('ground area draw limit');
}
