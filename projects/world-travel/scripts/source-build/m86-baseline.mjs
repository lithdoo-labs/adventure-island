/**
 * Source-route identity of the M8.6 package that M8.7 builds upon.
 *
 * The historical M8.7 compiler accepts exactly one reviewed M8.6 installation
 * package, identified by the SHA-256 of the frozen file. The from-source
 * pipeline assembles that package in the same run, so its identity is proved
 * instead of looked up:
 *
 *   1. the complete-skill candidate is re-derived from its own closed inputs
 *      (reviewed facts, M8.5 source view, DR-01 staging, skill bodies, repairs);
 *   2. the M8.5 v4 base carries every prepared M8.5 record and resource the
 *      candidate was derived from, byte for byte;
 *   3. the package equals the reviewed measurement composition plus the
 *      handoff overlay: the production worker is the bundle of the current
 *      sanctioned source, and the skill-visual script is the current artifact.
 *
 * No frozen file is read. The executables are compared with a fresh bundle of
 * this repository's own `systems/` sources, which equals the bundle of the
 * source view because esbuild output does not depend on line endings.
 */

import { fileURLToPath } from "node:url";
import { lfBytes } from "./reviewed.mjs";
import { canonicalJson, sha256Hex } from "../../../../msc/components/ms-map-adapter/src/hash.mjs";
import { CONTENT_SCRIPT_SOURCE_BINDINGS } from "../pwa/build-installation-bundle.mjs";
import { buildHandoffOverlay } from "../m86/build-handoff-overlay.mjs";
import { measurementPayload } from "../m86/cost-candidate.mjs";
import { verifyCompleteSkills } from "../m86/derive-complete-skills.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ENVELOPE = ["content", "executables", "formatVersion", "gameEntryText", "launchManifestText", "presentation"];
const SCRIPTS = new Set(Object.keys(CONTENT_SCRIPT_SOURCE_BINDINGS).map((id) => id.split("\0").slice(1).join("/")));
const need = (ok, why) => { if (!ok) throw new TypeError("NPC_CONTENT_UNREVIEWED: " + why); };
const same = (a, b, why) => need(canonicalJson(a) === canonicalJson(b), why);
const identity = (e) => `${e.kind}\0${e.namespace}\0${e.key}`;

/**
 * Prove that `baselineText` is the M8.6 package assembled from the M8.5 v4
 * base (`proof.m85BaseText`) and the verified complete-skill candidate
 * (`proof.completeCandidate`).
 *
 * @param {string} baselineText serialized package payload (no installation identity)
 * @param {{completeCandidate:object, m85BaseText:string}} proof
 * @returns {Promise<{contentCount:number, executables:number, sha256:string}>}
 */
export async function verifySourceM86Baseline(baselineText, proof) {
  need(typeof baselineText === "string" && baselineText.length > 0, "accepted M86 package bytes are missing");
  need(proof && typeof proof === "object", "accepted M86 package bytes need the closed source baseline");
  same(Object.keys(proof).sort(), ["completeCandidate", "m85BaseText"], "closed source baseline");
  need(typeof proof.m85BaseText === "string" && proof.m85BaseText.length > 0, "missing source M8.5 base");
  await verifyCompleteSkills(proof.completeCandidate);
  const base = JSON.parse(proof.m85BaseText);
  const payload = JSON.parse(baselineText);
  same(Object.keys(base).sort(), ENVELOPE, "M8.5 base envelope");
  same(Object.keys(payload).sort(), ENVELOPE, "accepted M86 package bytes envelope");

  // The v4 base must carry exactly the prepared M8.5 records and resources the candidate was derived from.
  const baseEntries = new Map(base.content.map((e) => [identity(e), e.body]));
  for (const entry of proof.completeCandidate.inputs.base.baseline.entries) {
    need(baseEntries.get(identity(entry)) === entry.body, `M8.5 base differs from the prepared source view at ${entry.namespace}/${entry.key}`);
  }

  const expected = await buildHandoffOverlay(measurementPayload(base, proof.completeCandidate), { gameRoot: REPO_ROOT });
  for (const key of ["formatVersion", "gameEntryText", "launchManifestText", "presentation"]) {
    same(payload[key], expected[key], `accepted M86 package bytes differ in the ${key} envelope`);
  }
  need(Array.isArray(payload.executables) && payload.executables.length === expected.executables.length,
    "accepted M86 package bytes differ in the executable set");
  payload.executables.forEach((executable, index) => {
    same(executable, expected.executables[index], `accepted M86 package bytes differ in executable ${executable?.logicalModule}`);
  });
  need(Array.isArray(payload.content) && payload.content.length === expected.content.length,
    "accepted M86 package bytes differ in the Content count");
  for (let index = 0; index < expected.content.length; index += 1) {
    const actual = payload.content[index];
    const reviewed = expected.content[index];
    const id = `${actual?.namespace}/${actual?.key}`;
    need(actual.kind === reviewed.kind && actual.namespace === reviewed.namespace && actual.key === reviewed.key
      && actual.mime === reviewed.mime && actual.encoding === reviewed.encoding && actual.databasePath === reviewed.databasePath,
    `accepted M86 package bytes differ at Content ${id}`);
    // Classic scripts are stored LF in the source view; their text is compared modulo line endings.
    const equal = actual.body === reviewed.body
      || (SCRIPTS.has(id) && lfBytes(Buffer.from(actual.body, "base64")).equals(lfBytes(Buffer.from(reviewed.body, "base64"))));
    need(equal, `accepted M86 package bytes differ at Content ${id}`);
  }
  return { contentCount: payload.content.length, executables: payload.executables.length, sha256: sha256Hex(Buffer.from(baselineText, "utf8")) };
}
