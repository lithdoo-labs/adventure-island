/** DR-04 actual pure movement/skill integration checks, not live PWA acceptance. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyContactOutcomeToMovement } from '../../systems/adventure-map/combat/contact/contact-impulse.mjs';
import { movement, outcome, step } from '../../systems/adventure-map/test/contact-impulse-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tests = ['contact-impulse', 'contact-skill-boundary', 'movement-sim', 'movement-water',
  'movement-rope', 'skill-presentation', 'contact-state'].map(n => `systems/adventure-map/test/${n}.test.mjs`);
const args = ['--test', '--test-reporter=tap', ...tests];
const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
if (run.status !== 0) { process.stderr.write(run.stdout + run.stderr); throw run.error ?? new Error('DR-04 targeted tests failed'); }
const count = name => Number(run.stdout.match(new RegExp(`^# ${name} (\\d+)$`, 'm'))?.[1]);
assert.equal(count('tests'), 91); assert.equal(count('fail'), 0); assert.equal(count('skipped'), 0);
const summary = s => Object.fromEntries(['worldX','worldY','velocityX','velocityY','tickIndex','simulationTimeMs',
  'medium','mode','grounded','contact','ropeContact','seat','ignoredFootholdId','fallTerminalTicks','fallLanding'].map(k => [k, s[k] ?? null]));
const scenarios = [
  ['ground', movement({ velocityX: 180, velocityY: 100, fallTerminalTicks: 20 }), 200, 270, -270],
  ['air-opposed', movement({ grounded: false, contact: null, velocityX: -100, velocityY: 100 }), 1, 170, -170],
  ['air-strong', movement({ grounded: false, contact: null, velocityX: 400, velocityY: -400 }), 200, 400, -400],
  ['water', movement({ medium: 'water', grounded: false, contact: null, mode: 'swim', velocityX: -100, velocityY: 100 }), 200, 170, -170],
  ['rope', movement({ grounded: false, contact: null, mode: 'climb', ropeContact: { id: 1 }, velocityY: 150 }), 200, 270, -120],
  ['drop-through', movement({ grounded: false, contact: null, ignoredFootholdId: 1, velocityY: 100 }), 1, 270, -170],
  ['MISS-on-rope', movement({ grounded: false, contact: null, mode: 'climb', ropeContact: { id: 1 } }), 0, 0, 0],
];
const traces = scenarios.map(([name, before, amount, vx, vy]) => {
  const after = applyContactOutcomeToMovement(before, outcome(amount));
  assert.equal(after.velocityX, vx); assert.equal(after.velocityY, vy);
  for (const key of ['worldX', 'worldY', 'tickIndex', 'simulationTimeMs', 'medium']) assert.equal(after[key], before[key]);
  if (amount === 0) assert.equal(after, before);
  const next = amount === 0 ? null : step(after);
  if (next) { assert.equal(next.tickIndex, before.tickIndex + 1); assert.equal(next.simulationTimeMs, before.simulationTimeMs + 20); }
  return { name, amount, before: summary(before), afterContact: summary(after), afterNextPhysicsTick: next ? summary(next) : null };
});
const files = [...tests, 'systems/adventure-map/test/contact-impulse-fixture.mjs', 'systems/adventure-map/test/contact-state-fixture.mjs',
  'systems/adventure-map/combat/contact/contact-impulse.mjs',
  'systems/adventure-map/combat/contact/contact-state.mjs',
  'systems/adventure-map/combat/contact/contact-frame-selection.mjs',
  '../../src/simulation/movement/movement-step.mjs',
  '../../src/simulation/movement/movement-sim.mjs',
  '../../src/simulation/movement/movement-water.mjs',
  '../../src/simulation/movement/movement-rope.mjs',
  '../../src/simulation/movement/movement-dynamics.mjs',
  '../../src/simulation/movement/movement-intent.mjs',
  'systems/adventure-map/presentation/combat/skill-presentation.mjs',
  'scripts/research/verify_m83_contact_impulse.mjs'];
const fingerprints = await Promise.all(files.map(async path => ({ path,
  sha256: createHash('sha256').update(await readFile(new URL(`../../${path}`, import.meta.url))).digest('hex') })));
const report = { schema: 'm83-dr04-validation-v1', clientDate: '2026-12-04', generatedAt: new Date().toISOString(),
  branch: execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim(),
  baseCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  scope: 'DR-04 pure impulse consumer + real movement and skill modules; no live Subsystem integration',
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  tests: { command: `node ${args.join(' ')}`, total: count('tests'), pass: count('pass'), fail: count('fail'),
    skipped: count('skipped'), newDR04: 15, existingRegressions: 76,
    names: [...run.stdout.matchAll(/^ok \d+ - (.+)$/gm)].map(m => m[1]) },
  traces, fingerprints,
  notRun: ['live Subsystem contact/impulse connection', 'PWA rebuild or browser run (live source closure unchanged)',
    'DR-05/06 rendering pixels and visual anchor derivation', 'DR-07 readiness protocol',
    'DR-08/09/10 transactions, release and end-to-end acceptance', 'heap/soak/performance or original-client equivalence'] };
assert.equal(report.tests.names.length, report.tests.total);
const output = new URL('../../design/references/M8.3-DR04-VALIDATION.json', import.meta.url);
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ report: fileURLToPath(output), pass: report.tests.pass, traces: traces.length, fingerprints: fingerprints.length }));
