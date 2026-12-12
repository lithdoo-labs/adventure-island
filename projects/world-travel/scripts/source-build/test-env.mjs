/**
 * Test fixture wiring for the from-source build.
 *
 *   node scripts/source-build/test-env.mjs [--out DIR] [--check]
 *
 * Prints `NAME=path` lines for every fixture of `scripts/source-build/build.mjs`
 * (GitHub Actions `$GITHUB_ENV` format). `--check` only verifies that the
 * report exists and every fixture file is present.
 */
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const check = args.includes("--check");
const at = args.indexOf("--out");
const reportPath = resolve(at === -1 ? ".work/source-build/out" : args[at + 1], "source-build.json");

let report;
try {
  report = JSON.parse(await readFile(reportPath, "utf8"));
} catch (error) {
  console.error(`test-env: no from-source build report at ${reportPath}; run \`npm run pwa:staging\` first (${error.message})`);
  process.exit(1);
}
const names = Object.keys(report.fixtures ?? {});
if (names.length === 0) {
  console.error("test-env: the build report lists no fixtures");
  process.exit(1);
}
for (const name of names) {
  const path = report.fixtures[name];
  const facts = await stat(path).catch(() => null);
  const present = facts?.isDirectory() || (facts?.isFile() && facts.size > 0);
  if (!present) {
    console.error(`test-env: fixture ${name} is missing or empty: ${path}`);
    process.exit(1);
  }
  if (!check) console.log(`${name}=${path}`);
}
if (check) console.log(`test-env: ${names.length} from-source fixtures present`);
