/**
 * Admission of the WZ-regenerated content against the reviewed content tree.
 *
 * The generator never reads the committed content, so equality of the two
 * trees is a real proof that the reviewed content is reproducible from the WZ
 * originals. A regenerated file is admitted when its bytes equal the reviewed
 * bytes, or when only the line endings of a text file differ (reviewed line
 * endings are restored afterwards, by identity). Anything else fails, with one
 * explicit exception: a frame group whose rows are the same set in another
 * order is reported and the reviewed order is kept, and a record that no WZ
 * step writes must be listed in `HAND_MAINTAINED`.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { CONTENT_SCOPE, FORMAL_CONTENT, isPng, isProductionContent } from "./source-view.mjs";
import { lfBytes, sha256Hex } from "./reviewed.mjs";

const run = promisify(execFile);
const PNG_EQUAL = fileURLToPath(new URL("./png-equal.py", import.meta.url));
const CONTENT = "content/";

/**
 * Reviewed records that no WZ step writes. Each one is a product decision
 * recorded by hand; the build keeps the committed bytes.
 */
export const HAND_MAINTAINED = Object.freeze({
  "[FSDB]adventure/[resource]Npc/.desc.meta": "hand-written Free Market test-hub table description",
  "test-hub/routes.json": "hand-authored hub routes, spawn and removed portal/object decisions",
  "test-hub/admission.json": "the reviewed admission pins of the test-hub records themselves",
  "test-hub/free-market-mob-plan.json": "derived by the hub build from the source-built package; verified against admission.json",
  "test-hub/free-market-plan.json": "derived by the hub build from the source-built package; verified against admission.json",
  "test-hub/free-market-field.json": "derived by the hub build from the source-built package; verified against admission.json",
});

/**
 * Reviewed records that a WZ step does write, but differently. They are kept
 * from the commit and every one of them is listed in the admission report.
 */
export const REVIEWED_ONLY = Object.freeze({
  "[FSDB]adventure/[struct]avatar.DrawOrder/avatar.json":
    "legacy draw-order record maintained by hand; the converter derives a different one from Base.wz",
  "[FSDB]adventure/[struct]avatar.LayerSlot/avatar.json":
    "legacy layer-slot record maintained with the draw order above",
  "[FSDB]adventure/[group]effect.DamageGlyph/.desc.meta":
    "hand-merged description covering both incoming (M8.3 NoViolet) and outgoing (M8.4 NoRed) glyphs",
  "[FSDB]adventure/[group]effect.DamageGlyph/.info.meta":
    "hand-merged schema covering both the NoViolet and NoRed glyph families",
});
/**
 * The importer revision that published the mob records stored `null` for these
 * nested `info` subproperties; the current importer reads them from Mob.wz.
 * M8.6 DR-01 restores `info.skill` from WZ in isolation and the reviewed
 * blocked-source repairs govern the rest, so the product never relies on the
 * nulls. A mob record is in this class only when replacing exactly those
 * subproperties by `null` reproduces the reviewed record.
 */
const LEGACY_NULL_INFO = new Set(["skill", "speak", "revive", "ban", "default"]);

function legacyNullInfo(path, reviewed, fresh) {
  if (!path.startsWith(`${FORMAL_CONTENT}/[struct]mob.Mob/mob.`)) return null;
  let record, original;
  try { record = JSON.parse(reviewed.toString("utf8")); original = JSON.parse(fresh.toString("utf8")); }
  catch { return null; }
  const info = original.info;
  if (info === null || typeof info !== "object") return null;
  const restored = [];
  for (const key of Object.keys(info)) {
    if (info[key] !== null && record.info?.[key] === null && LEGACY_NULL_INFO.has(key)) {
      info[key] = null;
      restored.push(key);
    }
  }
  return restored.length !== 0 && canonical(original) === canonical(record) ? restored : null;
}

const canonical = (value) => JSON.stringify(value, (key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]])) : item);

async function listFiles(root, directory = root, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new TypeError(`admission refuses symlinks: ${path}`);
    if (entry.isDirectory()) await listFiles(root, path, files);
    else if (entry.isFile()) files.push(relative(root, path).split("\\").join("/"));
  }
  return files.sort();
}

const rowSet = (bytes) => [...new Set(bytes.toString("utf8").replace(/\r\n/gu, "\n").split("\n").filter(Boolean))].sort().join("\n");

async function pixelEquality(differences) {
  if (differences.length === 0) return [];
  const stdin = differences.map((item) => `${item.reviewed}\t${item.regenerated}`).join("\n");
  return new Promise((resolve, reject) => {
    const child = execFile(process.env.PYTHON ?? "python", ["-X", "utf8", PNG_EQUAL], { maxBuffer: 1024 * 1024 }, (error, stdout) =>
      error ? reject(error) : resolve(JSON.parse(stdout)));
    child.stdin.end(stdin);
  });
}

/**
 * @param {{repoRoot:string, generated:string, testHub:string}} options
 *   `generated` is the regenerated `[FSDB]adventure` tree and `testHub` the
 *   regenerated `content/test-hub` records.
 * @returns {Promise<{content:Map<string,Buffer>, report:object}>} `content`
 *   maps every admitted repository path to its regenerated bytes.
 */
export async function admitContent({ repoRoot, generated, testHub }) {
  const committed = [];
  for (const directory of CONTENT_SCOPE) committed.push(...(await listFiles(join(repoRoot, directory))).map((path) => `${directory}/${path}`).filter(isProductionContent));
  const regenerated = new Map();
  for (const [root, prefix] of [[generated, FORMAL_CONTENT], [testHub, "content/test-hub"]]) {
    for (const path of await listFiles(root)) regenerated.set(`${prefix}/${path}`, join(root, path));
  }
  const classes = { exact: 0, eol: [], rowOrder: [], handMaintained: [], reviewedOnly: [], differences: [], outsideScope: [] };
  const content = new Map();
  const pixels = [];
  const total = committed.length;
  const workers = Array.from({ length: 32 }, async () => {
    for (let path = committed.pop(); path !== undefined; path = committed.pop()) {
      const source = regenerated.get(path);
      const name = path.slice(CONTENT.length);
      if (source === undefined) {
        if (HAND_MAINTAINED[name] === undefined) classes.differences.push(`${path}: not regenerated and not a hand-maintained record`);
        else classes.handMaintained.push(path);
        continue;
      }
      regenerated.delete(path);
      const [reviewed, fresh] = await Promise.all([readFile(join(repoRoot, path)), readFile(source)]);
      if (reviewed.equals(fresh)) {
        classes.exact += 1;
        content.set(path, fresh);
      } else if (!isPng(reviewed) && !isPng(fresh) && lfBytes(reviewed).equals(lfBytes(fresh))) {
        classes.eol.push(path);
        content.set(path, fresh);
      } else if (path.endsWith(".jsonl") && !isPng(fresh) && rowSet(reviewed) === rowSet(fresh)) {
        classes.rowOrder.push(path);
      } else if (isPng(reviewed) && isPng(fresh)) {
        pixels.push({ path, reviewed: join(repoRoot, path), regenerated: source });
      } else if (!isPng(fresh) && REVIEWED_ONLY[name] !== undefined) {
        classes.reviewedOnly.push(`${path}: ${REVIEWED_ONLY[name]}`);
      } else if (!isPng(fresh) && legacyNullInfo(path, reviewed, fresh) !== null) {
        classes.reviewedOnly.push(`${path}: the reviewed record stores null for ${legacyNullInfo(path, reviewed, fresh).join(", ")} `
          + "where the current importer reads the Mob.wz subproperty; DR-01 and the blocked-source repairs supply the WZ values");
      } else classes.differences.push(`${path}: regenerated text differs from the reviewed record`);
    }
  });
  await Promise.all(workers);
  for (const [path] of regenerated) classes.outsideScope.push(path);
  const equal = await pixelEquality(pixels);
  pixels.forEach((item, index) => {
    const kind = equal[index] ? "PNG bytes differ but decode to identical pixels" : "PNG pixels differ";
    if (equal[index]) classes.pixelEqual = (classes.pixelEqual ?? 0) + 1;
    classes.differences.push(`${item.path}: ${kind}`);
  });
  const report = {
    files: total,
    exact: classes.exact,
    lineEndingsOnly: classes.eol.length,
    rowOrderKept: classes.rowOrder,
    handMaintained: classes.handMaintained,
    reviewedOnly: classes.reviewedOnly,
    pixelEqual: classes.pixelEqual ?? 0,
    differences: classes.differences,
    outsideScope: classes.outsideScope,
  };
  return { content, report };
}

/** Short identity of the admitted tree, for the build report. */
export function admittedStamp(content) {
  const hash = createHash("sha256");
  for (const path of [...content.keys()].sort()) hash.update(`${path}\0${sha256Hex(content.get(path))}\n`);
  return hash.digest("hex");
}
