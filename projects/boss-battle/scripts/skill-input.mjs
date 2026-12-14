import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {projectRoot} from './content.mjs';
import {stageParser} from './parser.mjs';

const report = resolve(projectRoot, 'research/skills/evidence.json');

export function extractSkills(parser, output) {
  const args = ['-B', '-X', 'utf8', resolve(projectRoot, 'scripts/extract_skills.py'), '--parser-root', parser];
  if (output) args.push('--out', output);
  return JSON.parse(execFileSync(process.env.PYTHON ?? 'python', args, {encoding: 'utf8'}));
}

export async function verifySkills(data) {
  assert.deepEqual(data, JSON.parse(await readFile(report, 'utf8')), 'CMS079 skill evidence drift');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const write = process.argv[2] === '--write-evidence';
  assert.deepEqual(process.argv.slice(2), write ? ['--write-evidence'] : []);
  const work = resolve(projectRoot, '.work');
  await mkdir(work, {recursive: true});
  const tmp = await mkdtemp(resolve(work, 'skill-audit-'));
  try {
    const data = extractSkills(await stageParser(tmp));
    if (write) {
      await mkdir(resolve(projectRoot, 'research/skills'), {recursive: true});
      await writeFile(report, JSON.stringify(data, null, 2) + '\n');
    }
    await verifySkills(data);
    console.log({skills: Object.keys(data.skills), images: Object.keys(data.images).length, actions: data.actions});
  } finally {
    await rm(tmp, {recursive: true, force: true});
  }
}
