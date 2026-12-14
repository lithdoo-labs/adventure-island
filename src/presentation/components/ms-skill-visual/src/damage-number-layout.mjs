import { MAX_DAMAGE_DIGITS, validateDamageNumberData } from './damage-number-contract.mjs';

/** Project an already resolved hit. The caller owns the amount and per-digit jitter. */
export function layoutDamageGlyphs({ sceneEpoch, eventId, kind, amount, jitter }, glyphPlan) {
  const miss = kind === 'miss';
  if (!(miss && amount === 0 || kind === 'damage' && Number.isSafeInteger(amount)
      && amount > 0 && amount < 10 ** MAX_DAMAGE_DIGITS)) throw new TypeError('invalid damage amount');
  const symbols = miss ? ['Miss'] : [...String(amount)];
  if (!Array.isArray(jitter) || jitter.length !== (miss ? 0 : symbols.length)
      || jitter.some(n => n !== 0 && n !== 1)) throw new TypeError('invalid frozen jitter');

  let right = 0, overlap = 0;
  const glyphs = symbols.map((symbol, i) => {
    const variant = miss || i > 0 ? 0 : 1;
    const source = glyphPlan.find(g => g.variant === variant && g.symbol === symbol);
    if (!source) throw new TypeError('missing damage glyph');
    const { width, height, resource } = source;
    const left = right - overlap;
    right = left + width;
    overlap = Math.trunc((width - source.originX) * 3 / 5);
    const top = miss ? -height : 10 - (i % 2 === 0 ? 4 : 1) - jitter[i] - height;
    return { left, top, width, height, resource };
  });
  for (const g of glyphs) g.left -= Math.trunc(right / 2);
  const left = Math.min(...glyphs.map(g => g.left)), top = Math.min(...glyphs.map(g => g.top));
  const width = Math.max(...glyphs.map(g => g.left + g.width)) - left;
  const height = Math.max(...glyphs.map(g => g.top + g.height)) - top;
  return validateDamageNumberData({ presentation: { sceneEpoch, eventId }, bounds: { left, top, width, height }, glyphs });
}
