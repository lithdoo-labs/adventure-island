/** Read-only M8.3 ABI inspection. Run from the M8.3 workspace; JSON to stdout. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { buildCanonicalAdventureAvatarContent } from "../pwa/read-adventure-fsdb.mjs";
import { projectAvatarFromPlan } from "../../../../src/presentation/components/ms-avatar/src/plan-projection.mjs";
import { validateAvatarAttrs, validateWorldAttrs } from "../../../../src/presentation/components/ms-field/src/validate.mjs";
import { MsAvatar } from "../../../../src/presentation/components/ms-avatar/src/ms-avatar.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const built = await buildCanonicalAdventureAvatarContent({ gameRoot: root });
const avatar = projectAvatarFromPlan(built.plan);
let paints = 0;
let recomposes = 0;
// Exercise the real callback with a minimal host. This does not simulate browser pixels.
const host = {
  _connected: true,
  _subsystemClock: true,
  _plan: { expression: { name: "default" } },
  _requestPaint() { paints += 1; },
  _recomposePlanFromDom() { recomposes += 1; },
};
MsAvatar.prototype.attributeChangedCallback.call(host, "expression", "default", "hit");
const files = [
  "scripts/research/audit_m83_render_contract.mjs",
  "scripts/pwa/read-adventure-fsdb.mjs",
  "../../src/presentation/components/ms-avatar/src/ms-avatar.mjs",
  "../../src/presentation/components/ms-avatar/src/avatar-render-data.mjs",
  "../../src/presentation/components/ms-avatar/src/plan-projection.mjs",
  "../../src/presentation/components/ms-field/src/validate.mjs",
  "../../src/presentation/components/ms-field/src/elements.mjs",
  "../../src/presentation/components/ms-skill-visual/src/validate.mjs",
  "../../src/presentation/components/ms-skill-visual/src/ms-skill-visual.mjs",
  "../../src/presentation/components/ms-viewport/src/scene-preparation.mjs",
  "../../src/presentation/components/ms-viewport/src/element.mjs",
  "systems/adventure-map/subsystem.mjs",
  "systems/adventure-map/presentation/field/viewport-frame.mjs",
];
const hashes = await Promise.all(files.map(async (path) => ({
  path,
  sha256: createHash("sha256").update(await readFile(resolve(root, path))).digest("hex"),
})));
console.log(JSON.stringify({
  scope: "Read-only source/validator/canonical-plan probes; no browser, runtime modification or parity claim",
  canonicalExpression: built.plan.expression?.name,
  publishedExpressions: Object.keys(avatar.data.expressions),
  expressionAttributeOnly: { paintRequests: paints, recompositions: recomposes, retainedPlan: host._plan.expression.name },
  avatarAttrs: {
    existing: validateAvatarAttrs(avatar.attrs),
    withExistingOpacity: validateAvatarAttrs({ ...avatar.attrs, opacity: "255" }),
    missingExpressionName: validateAvatarAttrs({ ...avatar.attrs, expression: "not-published" }),
  },
  proposedWorldTint: validateWorldAttrs({
    "world-x": "0", "world-y": "0", "stack-rank": "1", visible: "true", "body-tint": "#808080",
  }),
  files: hashes,
}, null, 2));
