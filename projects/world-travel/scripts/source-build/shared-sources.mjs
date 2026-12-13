/** Shared inputs for the isolated World Travel build. Paths are game-relative. */
import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import { join, posix, relative, resolve, sep } from "node:path";
import { repositoryBytes } from "./reviewed.mjs";

const SKIPPED_SEGMENTS = new Set(["test", "tests", "node_modules", "__pycache__", ".tmp-fsdb"]);
const PRESENTATION_COMPONENTS = [
  "cms-actor", "ms-avatar", "ms-field", "ms-mob", "ms-npc", "ms-skill-visual", "ms-viewport",
];
const COMPONENT_ALIASES = new Map(PRESENTATION_COMPONENTS.map(name =>
  [`components/${name}`, `../../src/presentation/components/${name}`]));

/** UTF-8 byte order; equals Python's code-point order for these ASCII paths. */
export function compareCodePoints(a, b) {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

async function walk(root, directory, files, aliases) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (SKIPPED_SEGMENTS.has(entry.name) || entry.name.startsWith(".git")) continue;
    const path = join(directory, entry.name);
    const facts = await lstat(path);
    const rel = relative(root, path).split(sep).join("/");
    const target = aliases?.get(rel);
    if (target) {
      // Git can check out a symlink as a text file (core.symlinks=false).
      // Validate the exact alias without traversing it in either case.
      const actual = facts.isSymbolicLink() ? await readlink(path)
        : facts.isFile() ? await readFile(path, "utf8") : null;
      if (actual !== target) throw new TypeError(`unexpected component alias: ${rel}`);
      continue;
    }
    if (facts.isSymbolicLink()) throw new TypeError(`source view refuses symlinks: ${rel}`);
    if (facts.isDirectory()) await walk(root, path, files, aliases);
    else if (facts.isFile()) files.push(rel);
  }
}

export async function listFiles(repoRoot, directory, aliases) {
  const files = [];
  await walk(repoRoot, join(repoRoot, directory), files, aliases);
  return files.sort(compareCodePoints);
}

export async function collectSharedSources(gameRoot, files) {
  const sharedTrees = ["msc", "lrss", "src/simulation", "src/presentation", "src/content"];
  for (const shared of sharedTrees) {
    const root = resolve(gameRoot, "../..", shared);
    const aliases = shared === "msc" ? COMPONENT_ALIASES : undefined;
    for (const name of await listFiles(root, ".", aliases)) {
      const path = `../../${shared}/${name}`;
      const bytes = repositoryBytes(await readFile(join(root, name)), path);
      files.set(path, bytes);
      if (shared !== "src/presentation") continue;
      const [group, component, kind] = name.split("/");
      if (group !== "components" || !COMPONENT_ALIASES.has(`components/${component}`)) continue;
      const legacy = `../../msc/${name}`;
      // ESM must resolve its imports from the canonical directory. Copying its
      // bytes to another depth would break the imports and split module state.
      if (kind === "src" && name.endsWith(".mjs")) {
        const specifier = posix.relative(posix.dirname(`msc/${name}`), `${shared}/${name}`);
        files.set(legacy, Buffer.from(`export * from ${JSON.stringify(specifier)};\n`));
      } else if (kind === "browser" || kind === "presentation.json") {
        files.set(legacy, bytes);
      }
    }
  }
}
