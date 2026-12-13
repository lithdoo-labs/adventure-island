import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadDamageGlyphPlan } from '../systems/adventure-map/presentation/combat/damage-glyph-plan.mjs';
export const glyphResources = [];
export const glyphPlan = await loadDamageGlyphPlan({
  async group() { return {rows:(await readFile(new URL('../content/[FSDB]adventure/[group]effect.DamageGlyph/incoming.violet.jsonl',import.meta.url),'utf8')).trim().split(/\r?\n/).map(JSON.parse)}; },
  async resource(db,namespace,key) {
    const bytes = await readFile(new URL(`../content/[FSDB]adventure/[resource]Effect/${key}.png`,import.meta.url));
    const contentVersion = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    glyphResources.push({namespace,key,contentVersion,bytes:bytes.toString('base64')}); return {contentVersion};
  },
});
export const numberOutcome = (amount,sequence = 1,jitter = Array.from(String(amount),()=>0)) => Object.freeze({
  sceneEpoch:0,eventId:`0:${sequence}`,kind:amount === 0 ? 'miss' : 'damage',amount,
  jitter:amount === 0 ? [] : jitter,numberAnchor:{worldX:200,worldY:180},
});
