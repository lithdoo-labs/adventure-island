/** Explicit M86 offline candidate. Never called by build-installation-bundle or the game. */
import { readFile, realpath, lstat, mkdir, writeFile, stat } from 'node:fs/promises';
import { resolve, join, relative, dirname, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { buildM85PreparedContent, serializeM85PreparedContent } from '../pwa/build-m85-prepared-content.mjs';
import { PINS, need, deriveM86Content, serializeM86Content, assertM86IsolatedContent, assertM86PublicationAllowed } from './derive-isolated-content.mjs';
import { sha256Hex } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const run = promisify(execFile);
export const DEFAULT_STAGE = join(ROOT, '.work/m8.6-dr01/acceptance-v2/first/[FSDB]adventure');
const inRoot = (root, target) => {
  const inside = relative(root, target);
  return inside && !isAbsolute(inside) && inside !== '..' && !inside.startsWith(`..${sep}`);
};
async function regular(root, path) {
  const lexical = join(root, path), actual = await realpath(lexical), facts = await lstat(lexical);
  need(inRoot(await realpath(root), actual) && facts.isFile() && !facts.isSymbolicLink(), 'source must be a contained regular file');
  return readFile(actual);
}
async function fileArchive(root, paths) {
  const result = [];
  for (let start = 0; start < paths.length; start += 32) result.push(...await Promise.all(paths.slice(start, start + 32).map(async path =>
    ({ path, body: (await regular(root, path)).toString('base64') }))));
  return result.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

/**
 * Build the offline M86 candidate from reviewed source views.
 *
 * `stage` must stay below the repository `.work` directory, so the read-only
 * verification runs the repository's own importer. `gameRoot` holds
 * `design/references` and `content/[FSDB]adventure`; the from-source pipeline
 * passes its isolated source view there. `sourceFsdb` is the formal FSDB the
 * importer verifies against (the default is the game root's own content).
 */
export async function buildM86IsolatedContent({
  stage = DEFAULT_STAGE, gameRoot = ROOT, sourceFsdb, python = process.env.PYTHON ?? 'python',
} = {}) {
  const work = await realpath(join(ROOT, '.work')), sourceStage = await realpath(resolve(stage));
  need(inRoot(work, sourceStage), 'staging must be under repository .work');
  const facts = {};
  for (const [name, path] of Object.entries({ audit: 'M8.6-CONTENT-AUDIT.json', adoption: 'M8.6-ADOPTION-REGISTRY.json', dr01: 'M8.6-DR01-SOURCE-IMPORT-VERIFICATION.json' })) {
    const bytes = await regular(join(gameRoot, 'design/references'), path);
    need(sha256Hex(bytes) === PINS[name], 'source fact identity changed'); facts[name] = bytes.toString('base64');
  }
  // The original source checker also verifies the unchanged 6,310-file formal FSDB.
  const verified = await run(python, ['-X', 'utf8', join(ROOT, 'scripts/wz_fsdb/import_mob_skill_content.py'), '--verify-only', '--out', sourceStage,
    ...(sourceFsdb === undefined ? [] : ['--source-fsdb', resolve(sourceFsdb)])],
    { cwd: ROOT, timeout: 300000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' });
  const sourceCheck = JSON.parse(verified.stdout);
  need(sourceCheck.definitions === 22 && sourceCheck.publicationBlockers === 9, 'DR01 staging verification incomplete');
  const audit = JSON.parse(Buffer.from(facts.audit, 'base64')), registry = JSON.parse(Buffer.from(facts.adoption, 'base64'));
  const proof = JSON.parse(Buffer.from(facts.dr01, 'base64'));
  const stageFiles = await fileArchive(sourceStage, Object.keys(proof.artifactFiles));
  const bodyPaths = new Set();
  for (const binding of registry.activeReferences.filter(r => r.status === 'ADOPT')) {
    bodyPaths.add(`[group]mob.ActionFrame/mob.${binding.templateId}.jsonl`);
    const template = audit.templates.find(t => t.templateId === binding.templateId);
    for (const frame of template.skillActions.find(a => a.action === binding.action).frames) bodyPaths.add(`[resource]Mob/${frame.resource}.png`);
  }
  const bodySourceFiles = await fileArchive(join(gameRoot, 'content/[FSDB]adventure'), [...bodyPaths].sort());
  const baseline = serializeM85PreparedContent(await buildM85PreparedContent({ gameRoot }));
  const inputs = { facts, baseline, stageFiles, bodySourceFiles };
  const derived = await deriveM86Content(inputs);
  return { candidate: serializeM86Content(inputs, derived), derived };
}

export function describeM86Content(candidate, checked) {
  const counts = {};
  for (const e of candidate.entries) counts[e.namespace] = (counts[e.namespace] ?? 0) + 1;
  const templates = new Map(checked.maps.flatMap(m => m.templates.map(t => [t.templateId, t])));
  return { kind: candidate.kind, versions: candidate.versions, maps: checked.maps.length, templates: templates.size,
    definitions: checked.skillPlan.definitions.length, activeReferences: checked.skillPlan.activeReferences.length,
    adoptedBindings: checked.skillPlan.templates.reduce((n, t) => n + t.bindings.length, 0),
    adoptedVisualResources: candidate.entries.filter(e => e.namespace === 'resource.MobSkill').length,
    carriedStatusResources: checked.skillPlan.playerStatusResources.length,
    bodyFrameReferences: checked.skillPlan.templates.flatMap(t => t.bindings).reduce((n, b) => n + b.clips.body.frames.length, 0),
    entries: candidate.entries.length, entriesByNamespace: counts, resourceCount: checked.resourceClosure.length,
    sourceStamp: checked.sourceStamp, contentStamp: checked.contentStamp,
    skillStamp: checked.skillPlan.compatibilityStamp, playerStamp: checked.playerPlan.compatibilityStamp,
    ordinaryStamp: checked.ordinaryPlan.compatibilityStamp,
    publishable: false, runtimeIntegrated: false, sourcePromotion: false,
    publicationBlockers: checked.publicationBlockers, upstreamOpenItems: checked.upstreamOpenItems,
    budgetScope: 'Exact candidate resource/Content closure only; no installation, scene Canvas or two-map budget approval' };
}

export async function newOutput(path) {
  const output = resolve(path), work = await realpath(join(ROOT, '.work'));
  need(output.endsWith('.json') && inRoot(work, output), 'output must be a new JSON file under repository .work');
  // Resolve the nearest existing ancestor before mkdir; no symlink escape through a new child.
  let parent = dirname(output);
  while (true) {
    try { parent = await realpath(parent); break; }
    catch (error) { if (error.code !== 'ENOENT') throw error; parent = dirname(parent); }
  }
  need(parent === work || inRoot(work, parent), 'output ancestor escapes repository .work');
  try { await stat(output); throw new TypeError('output already exists; choose a new path'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return output;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 2 && ['--verify', '--check-publication'].includes(args[0])) {
    const candidate = JSON.parse(await readFile(resolve(args[1]), 'utf8'));
    if (args[0] === '--check-publication') await assertM86PublicationAllowed(candidate);
    else console.log(JSON.stringify(describeM86Content(candidate, await assertM86IsolatedContent(candidate))));
    return;
  }
  need((args.length === 2 || args.length === 4) && args[0] === '--out' && (args.length === 2 || args[2] === '--stage'),
    'usage: --out <new .work/file.json> [--stage <verified DR01 FSDB>] | --verify <candidate> | --check-publication <candidate>');
  const output = await newOutput(args[1]);
  const { candidate } = await buildM86IsolatedContent({ ...(args.length === 4 ? { stage: args[3] } : {}) });
  // Verify the actual JSON/base64 representation before writing the isolated candidate.
  const bytes = Buffer.from(JSON.stringify(candidate)), checked = await assertM86IsolatedContent(JSON.parse(bytes));
  await mkdir(dirname(output), { recursive: true }); await writeFile(output, bytes, { flag: 'wx' });
  console.log(JSON.stringify({ path: relative(ROOT, output).replaceAll('\\', '/'), bytes: bytes.length,
    sha256: sha256Hex(bytes), ...describeM86Content(candidate, checked) }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
