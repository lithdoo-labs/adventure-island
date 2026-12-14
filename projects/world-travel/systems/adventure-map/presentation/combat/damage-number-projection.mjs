import { layoutDamageGlyphs } from '../../../../../../src/presentation/components/ms-skill-visual/src/damage-number-layout.mjs';
import { validateDamageNumberAttrs } from '../../../../../../src/presentation/components/ms-skill-visual/src/damage-number-contract.mjs';
import { damageNumberWorldOrderKey } from '../../../../../../src/content/map/world-order.mjs';
import { freezeDeep } from '../../combat/mob/mob-contract.mjs';
import { mobDecimalAttr } from '../field/mob-render-projection.mjs';

export function layoutDamageNumber(outcome, glyphPlan) {
  // World Travel retains its own damage range independently of MSC display capacity.
  if (outcome.amount > 200) throw new TypeError('invalid damage amount');
  return freezeDeep(layoutDamageGlyphs(outcome, glyphPlan));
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
