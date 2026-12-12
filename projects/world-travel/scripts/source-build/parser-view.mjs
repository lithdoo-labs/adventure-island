/**
 * Parser view: the pinned wz-python package with its reviewed byte identity.
 *
 * The M8.6 skill importer records the SHA-256 of every parser source file in
 * its staging manifest, and the M8.7 auditor records three of them inside the
 * NPC source audit. Those identities were taken from a CRLF checkout, while a
 * fresh Linux clone is LF. The view restores the reviewed bytes, and accepts a
 * file only when its LF or CRLF variant reproduces the recorded identity, so
 * both platforms feed byte-identical parser sources to the staged importers.
 */

import { execFile } from "node:child_process";
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { repositoryBytes, reviewedBytes, sha256Hex } from "./reviewed.mjs";

const run = promisify(execFile);
const STAMP_FILE = ".parser-view.json";

async function listFiles(root, directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (["__pycache__", ".git"].includes(entry.name)) continue;
    if (entry.isSymbolicLink()) throw new TypeError(`parser view refuses symlinks: ${path}`);
    if (entry.isDirectory()) files.push(...await listFiles(root, path));
    else if (entry.isFile()) files.push(path.slice(root.length + 1).split("\\").join("/"));
  }
  return files.sort();
}

/**
 * Materialize (or reuse) `<parent>/parser` from the `checkout` root.
 *
 * @param {{checkout:string, parent:string, pins:{revision:string, files:Record<string,string>}}} options
 *   `checkout` is the wz-python repository root that holds the `wzpy` package.
 */
export async function ensureParserView({ checkout, parent, pins }) {
  const source = await realpath(checkout);
  const facts = await lstat(join(source, "wzpy")).catch(() => null);
  if (!facts?.isDirectory()) throw new TypeError(`no wzpy package below ${checkout}`);
  const revision = (await run("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" })).stdout.trim();
  if (revision !== pins.revision) {
    throw new TypeError(`wz-python checkout is ${revision}, reviewed revision is ${pins.revision}`);
  }
  const files = new Map();
  for (const path of await listFiles(join(source, "wzpy"), join(source, "wzpy"))) {
    const name = `wzpy/${path}`;
    const bytes = await readFile(join(source, name));
    const expected = pins.files[name];
    files.set(name, expected === undefined ? repositoryBytes(bytes, name) : reviewedBytes(bytes, expected, name));
  }
  const missing = Object.keys(pins.files).filter((name) => !files.has(name));
  if (missing.length !== 0) throw new TypeError(`reviewed parser sources are missing: ${missing.join(", ")}`);
  if (files.size !== Object.keys(pins.files).length) {
    throw new TypeError(`the parser package has ${files.size} files, the review pinned ${Object.keys(pins.files).length}`);
  }
  const order = [...files.keys()].sort();
  const stamp = sha256Hex(Buffer.from(order.map((name) => `${name}\0${sha256Hex(files.get(name))}\n`).join(""), "utf8"));
  const directory = join(parent, "parser");
  const stampPath = join(directory, STAMP_FILE);
  const current = await readFile(stampPath, "utf8").then((text) => JSON.parse(text), () => null);
  if (current?.stamp !== stamp) {
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    for (const name of order) {
      await mkdir(dirname(join(directory, name)), { recursive: true });
      await writeFile(join(directory, name), files.get(name));
    }
    await writeFile(stampPath, `${JSON.stringify({ stamp, revision, files: files.size }, null, 2)}\n`);
  }
  return { directory: await realpath(directory), revision, files: files.size, stamp };
}
