import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

// Immutable pre-batch commit. Never regenerate or update a reference to pass a test.
export const baselineCommit = '84d6b873cb6504afe65f15163bbeb595d68fb889';
export const root = fileURLToPath(new URL('../../', import.meta.url));
export const evidenceDirectory = resolve(root, '.work/lrss-map-extraction');

export async function loadBaselineMapRuntime({ outputDirectory = evidenceDirectory, extraModules = [] } = {}) {
  await mkdir(outputDirectory, { recursive: true });
  const inputs = [], entry = 'projects/world-travel/systems/adventure-map/';
  const output = resolve(outputDirectory, 'baseline-runtime.mjs');
  await build({ stdin: { contents: ['map-session', 'map-combat-runtime', 'contact-random', ...extraModules].map(name =>
    `export * from './${entry}${name}.mjs';`).join('\n'), resolveDir: root },
    bundle: true, platform: 'node', format: 'esm', outfile: output,
    plugins: [{ name: 'immutable-git-reference', setup(builder) {
      // Resolve the historical graph before esbuild checks the current checkout.
      // The pinned commit below owns both the names and bytes of these modules.
      builder.onResolve({ filter: /^\.{1,2}\/.*\.mjs$/ }, ({ path, resolveDir }) => {
        const file = resolve(resolveDir, path);
        if (relative(root, file).replaceAll('\\', '/').startsWith(entry)) return { path: file };
        // Historical records import the original Simulation and Presentation trees.
        if (/^(?:lrss|msc)\//.test(relative(root, file).replaceAll('\\', '/'))) return { path: file };
      });
      builder.onLoad({ filter: /\.mjs$/ }, ({ path }) => {
        const sourcePath = relative(root, path).replaceAll('\\', '/');
        if (sourcePath.startsWith('../')) throw new Error('reference escaped repository');
        const baselinePath = sourcePath.startsWith('src/presentation/components/')
          ? sourcePath.replace('src/presentation/components/', 'msc/components/')
          : sourcePath.startsWith('src/presentation/projection/map-adapter/')
            ? sourcePath.replace('src/presentation/projection/map-adapter/', 'msc/components/ms-map-adapter/src/')
            : sourcePath;
        const contents = execFileSync('git', ['show', `${baselineCommit}:${baselinePath}`],
          { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
        inputs.push({ path: sourcePath, sha256: createHash('sha256').update(contents).digest('hex') });
        return { contents, loader: 'js', resolveDir: resolve(root, dirname(baselinePath)) };
      });
    } }],
  });
  await writeFile(resolve(outputDirectory, 'reference-inputs.json'), JSON.stringify({
    baselineCommit, inputs: inputs.sort((a, b) => a.path.localeCompare(b.path)),
  }, null, 2) + '\n');
  return import(pathToFileURL(output).href);
}
