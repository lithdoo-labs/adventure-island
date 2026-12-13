/** Read-only budget/layout probe for the proposed M8.3 random-number contract. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadSkillPresentationPlan, skillResourcesRenderNode } from "../../systems/adventure-map/presentation/combat/skill-presentation.mjs";
import { validateSkillResources, SKILL_PRELOAD_LIMITS } from "../../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const content = {
  async group(db, namespace, key) {
    const text = await readFile(resolve(root, `content/[FSDB]${db}/[group]${namespace.slice(6)}/${key}.jsonl`), "utf8");
    return { rows: text.trim().split(/\r?\n/).map(line => JSON.parse(line)) };
  },
  async resource(db, namespace, key) {
    return { contentVersion: `sha256:${sha(await readFile(resolve(root, `content/[FSDB]${db}/[resource]${namespace.slice(9)}/${key}.png`)))}` };
  },
};
const current = skillResourcesRenderNode(await loadSkillPresentationPlan(content)).data.resources;
const source = JSON.parse(await readFile(resolve(root, "design/references/M8.3-DAMAGE-CONTENT-AUDIT.json"), "utf8"));
const violet = source.glyphs.filter(g => /^BasicEff\.img\/NoViolet[01]\//.test(g.path));
// Metadata-only proposed manifest: RGBA digests here are fixtures, NOT published PNG contentVersion.
const planned = violet.map(g => ({ width: g.size[0], height: g.size[1], resource: {
  namespace: "resource.Effect", key: `probe-only/${g.path}`, contentVersion: `sha256:${g.rgbaSha256}`,
} }));
let combinedError = null;
try { validateSkillResources({ resources: [...current, ...planned] }); } catch (error) { combinedError = error.message; }
const bytes = frames => frames.reduce((n, f) => n + f.width * f.height * 4, 0);
const byPath = new Map(violet.map(g => [g.path, g]));
let maxWidth = 0, maxHeight = 0, layouts = 0;
for (let amount = 1; amount <= 200; amount += 1) {
  const digits = String(amount);
  for (let mask = 0; mask < 2 ** digits.length; mask += 1) {
    let right = 0, overlap = 0, minTop = Infinity, maxBottom = -Infinity;
    for (let i = 0; i < digits.length; i += 1) {
      const g = byPath.get(`BasicEff.img/NoViolet${i === 0 ? 1 : 0}/${digits[i]}`);
      const left = right - overlap;
      const top = 57 - (i % 2 === 0 ? 4 : 1) - ((mask >> i) & 1) - g.size[1] - 47;
      right = left + g.size[0];
      overlap = Math.trunc((g.size[0] - g.origin[0]) * 3 / 5);
      minTop = Math.min(minTop, top); maxBottom = Math.max(maxBottom, top + g.size[1]);
    }
    maxWidth = Math.max(maxWidth, right); maxHeight = Math.max(maxHeight, maxBottom - minTop); layouts += 1;
  }
}
const files = ["scripts/research/audit_m83_number_contract.mjs", "systems/adventure-map/presentation/combat/skill-presentation.mjs",
  "../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs", "../../src/presentation/components/ms-viewport/src/scene-preparation.mjs",
  "design/references/M8.3-DAMAGE-CONTENT-AUDIT.json"];
console.log(JSON.stringify({
  scope: "Read-only actual skill-plan budget plus proposed glyph metadata/layout; no renderer or random runtime implemented",
  current: { count: current.length, decodedBytes: bytes(current) },
  proposedGlyphs: { count: planned.length, decodedBytes: bytes(planned), versionNote: "RGBA hashes are probe fixtures, not published PNG versions" },
  combined: { count: current.length + planned.length, decodedBytes: bytes([...current, ...planned]), validationError: combinedError },
  limits: SKILL_PRELOAD_LIMITS,
  layouts: { positiveOutcomes: 200, jitterVariantsChecked: layouts, maxWidth, maxHeight, missSize: byPath.get("BasicEff.img/NoViolet0/Miss").size },
  uniformMapping: { outcomes: 201, uint32Space: 2 ** 32, acceptedWords: Math.floor(2 ** 32 / 201) * 201,
    rejectedWords: 2 ** 32 % 201, wordsPerOutcome: Math.floor(2 ** 32 / 201) },
  files: await Promise.all(files.map(async path => ({ path, sha256: sha(await readFile(resolve(root, path))) }))),
}, null, 2));
