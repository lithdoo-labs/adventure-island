import assert from 'node:assert/strict';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {sourceTestProof,reuseMergedSourceTests,saveSourceProof} from './source-test-proof.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)), game = resolve(root, 'projects/world-travel');
const report = JSON.parse(await readFile(resolve(game, '.work/source-build/out/source-build.json')));
const pkg = JSON.parse(await readFile(resolve(game, 'package.json')));
assert.ok(pkg.scripts.test.startsWith('node --test '));
const milestones = process.argv.includes('--milestones');
const proof=!milestones&&process.env.GITHUB_ACTIONS==='true'?await sourceTestProof(root,report.fixtures):null;
if(proof&&await reuseMergedSourceTests(root,proof))process.exit(0);
const files = milestones ? [
  'mob-skill-staging-fsdb', 'npc-staging-fsdb', 'm86-isolated-content', 'm86-complete-skills',
  'm86-skill-effects', 'm86-skill-render', 'm86-skill-session', 'm86-reference-skills',
  'm87-isolated-content', 'm87-npc-registration', 'test-hub-content',
].map(name => 'test/' + name + '.test.mjs') : pkg.scripts.test.slice('node --test '.length).split(/\s+/);
const args = ['--max-old-space-size=4096', '--test', '--test-reporter=tap',
  ...(milestones ? ['--test-concurrency=1'] : []), ...files];
const child = spawn(process.execPath, args, {cwd: game, env: {...process.env, ...report.fixtures}, stdio: ['ignore', 'pipe', 'pipe']});
let output = '';
child.stdout.on('data', data => {output += data; process.stdout.write(data);});
child.stderr.on('data', data => {output += data; process.stderr.write(data);});
const code = await new Promise((resolve, reject) => {child.once('error', reject); child.once('close', resolve);});
await mkdir(resolve(root, '.work/pages'), {recursive: true});
await writeFile(resolve(root, '.work/pages/' + (milestones ? 'source-milestones.tap' : 'source-tests.tap')), output);
assert.equal(code, 0, 'from-source product regression failed');
assert.match(output, /^# fail 0$/m);
assert.match(output, /^# skipped 0$/m, 'source acceptance requires every historical fixture');
if(proof)await saveSourceProof(root,proof,output);
