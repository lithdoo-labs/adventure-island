/** Collect inputs once. --verify re-derives using only the provided JSON and compiler modules. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { newOutput } from './build-isolated-content.mjs';
import { assertM86IsolatedContent, need } from './derive-isolated-content.mjs';
import { deriveCompleteSkills, neededBodies, readRepair, serializeCompleteSkills, verifyCompleteSkills } from './derive-complete-skills.mjs';
import { sha256Hex } from '../../../../msc/components/ms-map-adapter/src/hash.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** `gameRoot` holds the reviewed references and content; the from-source pipeline passes its source view. */
export async function collectCompleteInputs(path, { gameRoot = root } = {}) {
  const legacy = JSON.parse(await readFile(path, 'utf8'));
  await assertM86IsolatedContent(legacy);
  const repairs = (await readFile(resolve(gameRoot, 'design/references/M8.6-BLOCKED-SOURCE-REPAIRS.json'))).toString('base64');
  const extraBodies = {};
  for (const name of neededBodies(readRepair(repairs), legacy.inputs)) {
    extraBodies[name] = (await readFile(resolve(gameRoot, 'content/[FSDB]adventure', name))).toString('base64');
  }
  return { base: legacy.inputs, repairs, extraBodies };
}

export function describeCompleteSkills(d) {
  const bindings = d.skill.templates.flatMap(t => t.bindings);
  return { sourceStamp: d.sourceStamp, contentStamp: d.contentStamp, skillStamp: d.skill.compatibilityStamp,
    entries: d.entries.length, images: d.entries.filter(e => e.kind === 'resource').length,
    maps: d.maps.length, templates: d.skill.templates.length, adoptedDefinitions: d.skill.definitions.filter(x => x.status === 'ADOPT').length,
    disabledDefinitions: d.skill.definitions.filter(x => x.status === 'DISABLE').length, activeBindings: bindings.length,
    aliasedBodyFrames: bindings.flatMap(b => b.clips.body.frames).filter(f => f.sourceResource).length,
    largestMap: [...d.qualifications].sort((a, b) => b.rgbaBytes - a.rgbaBytes)[0], upstreamOpenItems: d.upstreamOpenItems,
    runtimeIntegrated: false, publishable: false };
}

async function main(args) {
  need(args.length === 2 && ['--out', '--verify', '--check-publication'].includes(args[0]), 'usage: --out <new .work/file.json> | --verify <file> | --check-publication <file>');
  if (args[0] !== '--out') {
    const bytes = await readFile(resolve(args[1]));
    const checked = await verifyCompleteSkills(JSON.parse(bytes));
    if (args[0] === '--check-publication') throw new Error('M86_FULL_ISOLATED_ONLY: derived source archive; installation requires the packaged executable and final acceptance');
    console.log(JSON.stringify({ bytes: bytes.length, sha256: sha256Hex(bytes), ...describeCompleteSkills(checked) }));
    return;
  }
  const output = await newOutput(args[1]);
  const inputs = await collectCompleteInputs(resolve(root, '.work/m8.6-dr02/candidate.json'));
  const candidate = serializeCompleteSkills(inputs, await deriveCompleteSkills(inputs));
  const bytes = Buffer.from(JSON.stringify(candidate));
  const checked = await verifyCompleteSkills(JSON.parse(bytes));
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, bytes, { flag: 'wx' });
  console.log(JSON.stringify({ bytes: bytes.length, sha256: sha256Hex(bytes), ...describeCompleteSkills(checked) }));
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main(process.argv.slice(2));
