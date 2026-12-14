/** Closed Paint Unit contract. No combat rules or random values enter Render. */
function damageExact(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || Object.keys(value).sort().join() !== [...keys].sort().join()) throw new TypeError('invalid damage number fields');
}
function damageInteger(n, min, max) {
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new TypeError('invalid damage number integer');
}
export const MAX_DAMAGE_DIGITS = 6;
// Both CMS079 families use at most 26 + 4 * 22 + 31 px with the original overlap.
const MAX_DAMAGE_LINE_WIDTH = 145;
export const DAMAGE_NUMBER_ATTRS = Object.freeze(['world-x','world-y','stack-rank','visible','elapsed-ms']);
export function damageGlyphFamily(resource) {
  const match = resource?.namespace === 'resource.Effect' && typeof resource.key === 'string'
    && /^basic\/(NoViolet|NoRed)(?:[01]\/[0-9]|0\/Miss)$/.exec(resource.key);
  if (!match) throw new TypeError('invalid damage glyph resource');
  return match[1];
}
export function validateDamageNumberAttrs(attrs) {
  damageExact(attrs, DAMAGE_NUMBER_ATTRS);
  for (const key of ['world-x','world-y']) {
    if (typeof attrs[key] !== 'string' || !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(attrs[key])
      || Object.is(Number(attrs[key]), -0) || Math.abs(Number(attrs[key])) > 1000000) throw new TypeError('invalid damage number coordinate');
  }
  for (const key of ['stack-rank','elapsed-ms']) {
    if (typeof attrs[key] !== 'string' || !/^(?:0|[1-9][0-9]*)$/.test(attrs[key])) throw new TypeError('invalid damage number age/rank');
    damageInteger(Number(attrs[key]), key === 'stack-rank' ? 1 : 0, key === 'stack-rank' ? 2147483646 : Number.MAX_SAFE_INTEGER);
  }
  if (!['true','false'].includes(attrs.visible)) throw new TypeError('invalid damage number visibility');
  return attrs;
}
export function validateDamageNumberData(data) {
  damageExact(data, ['presentation','bounds','glyphs']);
  damageExact(data.presentation, ['sceneEpoch','eventId']);
  damageInteger(data.presentation.sceneEpoch, 0, Number.MAX_SAFE_INTEGER);
  if (typeof data.presentation.eventId !== 'string' || !data.presentation.eventId || data.presentation.eventId.length > 256
    || /[\u0000-\u001f\u007f]/.test(data.presentation.eventId)) throw new TypeError('invalid damage number identity');
  const box = (b, keys, maxWidth) => {
    damageExact(b, keys);
    damageInteger(b.left,-1000000,1000000); damageInteger(b.top,-1000000,1000000);
    damageInteger(b.width,1,maxWidth); damageInteger(b.height,1,64);
  };
  if (!Array.isArray(data.glyphs) || data.glyphs.length < 1 || data.glyphs.length > MAX_DAMAGE_DIGITS) throw new TypeError('invalid damage number glyph count');
  box(data.bounds,['left','top','width','height'], data.glyphs.length > 3 ? MAX_DAMAGE_LINE_WIDTH : 128);
  let family = null;
  for (const g of data.glyphs) {
    box(g,['left','top','width','height','resource'],128);
    damageExact(g.resource,['namespace','key','contentVersion']);
    const currentFamily = damageGlyphFamily(g.resource);
    if (data.glyphs.length > 1 && g.resource.key.endsWith('/Miss')) throw new TypeError('MISS must stand alone');
    if (family !== null && family !== currentFamily) throw new TypeError('mixed damage glyph families');
    family = currentFamily;
    if (typeof g.resource.contentVersion !== 'string'
      || !/^sha256:[0-9a-f]{64}$/.test(g.resource.contentVersion)) throw new TypeError('invalid damage glyph resource');
    const b = data.bounds;
    if (g.left < b.left || g.top < b.top || g.left+g.width > b.left+b.width || g.top+g.height > b.top+b.height) throw new TypeError('damage glyph outside bounds');
  }
  return data;
}
export function damageNumberMotion(age) {
  damageInteger(age,0,Number.MAX_SAFE_INTEGER);
  return { offsetY: -30*Math.min(age,1000)/1000, alpha: age <= 400 ? 1 : Math.max(0,(1000-age)/600), expired: age >= 1000 };
}
