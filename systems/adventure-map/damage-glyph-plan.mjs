/** Source glyph catalog, without random results, layout or a RenderNode. */
import { freezeDeep, list, number, record, requireMob, stamp } from "./mob-contract.mjs";

export function validateDamageGlyphRows(rows) {
  requireMob(list(rows, 21).length === 21, "expected exactly 21 incoming glyphs");
  const seen = new Set();
  for (const row of rows) {
    record(row, ["family", "variant", "symbol", "width", "height", "originX", "originY", "resource"]);
    requireMob(row.family === "NoViolet" && [0, 1].includes(row.variant) && typeof row.symbol === "string"
      && (/^[0-9]$/u.test(row.symbol) || row.symbol === "Miss" && row.variant === 0), "invalid incoming glyph identity");
    const key = `${row.variant}/${row.symbol}`;
    requireMob(!seen.has(key), "duplicate incoming glyph"); seen.add(key);
    requireMob(row.resource === `basic/NoViolet${row.variant}/${row.symbol}`, "invalid incoming glyph resource");
    number(row.width, 1, 128, true); number(row.height, 1, 64, true);
    number(row.originX, -1024, 1024, true); number(row.originY, -1024, 1024, true);
  }
  return rows;
}

export function buildDamageGlyphPlan(rows, versionFor) {
  validateDamageGlyphRows(rows);
  return freezeDeep(rows.map(row => {
    const contentVersion = versionFor(row.resource); stamp(contentVersion);
    return { ...row, resource: { namespace: "resource.Effect", key: row.resource, contentVersion } };
  }));
}

export async function loadDamageGlyphPlan(content, signal) {
  const { rows } = await content.group("adventure", "group.effect.DamageGlyph", "incoming.violet", { signal });
  validateDamageGlyphRows(rows);
  const versions = new Map();
  for (const row of rows) {
    const resource = await content.resource("adventure", "resource.Effect", row.resource, { signal });
    versions.set(row.resource, resource.contentVersion);
  }
  return buildDamageGlyphPlan(rows, key => versions.get(key));
}
