import { validateDamageNumberData, validateDamageNumberAttrs } from '../../../../../../src/presentation/components/ms-skill-visual/src/damage-number-contract.mjs';
import { damageNumberWorldOrderKey } from '../../../../../../src/content/map/world-order.mjs';
import { freezeDeep } from '../../combat/mob/mob-contract.mjs';
import { mobDecimalAttr } from '../field/mob-render-projection.mjs';

export function layoutDamageNumber(outcome, glyphPlan) {
  const { kind, amount, jitter } = outcome;
  if (!(kind === 'miss' && amount === 0 || kind === 'damage' && Number.isInteger(amount) && amount >= 1 && amount <= 200)) throw new TypeError('invalid damage amount');
  const symbols = kind === 'miss' ? ['Miss'] : [...String(amount)];
  if (!Array.isArray(jitter) || jitter.length !== (kind === 'miss' ? 0 : symbols.length) || jitter.some(n => n !== 0 && n !== 1)) throw new TypeError('invalid frozen jitter');
  let right = 0, overlap = 0;
  const glyphs = symbols.map((symbol,i) => {
    const variant = kind === 'miss' || i > 0 ? 0 : 1;
    const source = glyphPlan.find(g => g.variant === variant && g.symbol === symbol);
    if (!source) throw new TypeError('missing damage glyph');
    const {width,height,resource} = source, left = right-overlap;
    right = left+width; overlap = Math.trunc((width-source.originX)*3/5);
    return {left,top: kind === 'miss' ? -height : 57-(i%2 === 0 ? 4 : 1)-jitter[i]-height-47,width,height,resource};
  });
  for (const g of glyphs) g.left -= Math.trunc(right/2);
  const left = Math.min(...glyphs.map(g=>g.left)), top = Math.min(...glyphs.map(g=>g.top));
  return freezeDeep(validateDamageNumberData({ presentation:{sceneEpoch:outcome.sceneEpoch,eventId:outcome.eventId},
    bounds:{left,top,width:Math.max(...glyphs.map(g=>g.left+g.width))-left,height:Math.max(...glyphs.map(g=>g.top+g.height))-top},glyphs }));
}
/** Projection cache preserves each event's frozen layout; no lifetime clock here. */
export function createDamageNumberProjection(glyphPlan) {
  let cache = new Map();
  function prepare(records) {
    if (!Array.isArray(records) || records.length > 8) throw new TypeError('damage number capacity exceeded');
    const next = new Map(), nodes = [], dynamics = [];
    for (const {outcome,ageMs} of records) {
      if (!Number.isSafeInteger(ageMs) || ageMs < 0) throw new TypeError('invalid damage age');
      if (ageMs >= 1000) continue;
      const key = `damage:${outcome.sceneEpoch}:${outcome.eventId}`;
      if (next.has(key)) throw new TypeError('duplicate damage event');
      let entry = cache.get(key);
      if (entry && entry.outcome !== outcome) throw new TypeError('damage event identity reused');
      entry ??= {outcome,data:layoutDamageNumber(outcome,glyphPlan)}; next.set(key,entry);
      const anchor = outcome.numberAnchor;
      const attrs = validateDamageNumberAttrs({'world-x':mobDecimalAttr(anchor.worldX),'world-y':mobDecimalAttr(anchor.worldY),'stack-rank':'1',visible:'true','elapsed-ms':String(ageMs)});
      nodes.push(Object.freeze({key,tag:'ms-damage-number',attrs:Object.freeze(attrs),data:entry.data,children:Object.freeze([])}));
      dynamics.push({key,orderKey:damageNumberWorldOrderKey(outcome)});
    }
    return {output:{nodes,dynamics},commit(){cache=next;}};
  }
  return {
    prepare,
    project(records) {
      const ticket = prepare(records);
      ticket.commit();
      return ticket.output;
    },
    clear() { cache.clear(); },
  };
}
