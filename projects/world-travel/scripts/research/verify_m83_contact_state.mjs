/** Executes the actual DR-03 modules and focused tests; no browser/runtime wiring. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createContactRandom, createContactRandomSequence } from '../../systems/adventure-map/combat/contact/contact-random.mjs';
import { createContactState, stepContactTick, contactFeedback } from '../../systems/adventure-map/combat/contact/contact-state.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tests = ['contact-geometry', 'contact-random', 'contact-state', 'contact-content',
  'contact-plan', 'skill-presentation', 'simulation-scheduler'].map(name => `systems/adventure-map/test/${name}.test.mjs`);
const command = ['--test', '--test-reporter=tap', ...tests];
const run = spawnSync(process.execPath, command, { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
if (run.status !== 0) { process.stderr.write(run.stdout + run.stderr); throw run.error ?? new Error('DR-03 targeted tests failed'); }
const count = label => Number(run.stdout.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1]);
assert.equal(count('fail'), 0); assert.equal(count('skipped'), 0); assert.equal(count('tests'), 50);
const rect = { left: -50, top: -100, right: 50, bottom: 0 };
const frame = { facing: 'left', mainRect: rect, contactRects: [] };
const motion = { previous: { worldX: 0, worldY: 0 }, current: { worldX: 0, worldY: 0 }, discontinuous: false };
const traces = [];
for (const amount of [0, 1, 200]) {
  let state = createContactState({ resultRandom: createContactRandomSequence({ id: 'results', words: [amount, amount, amount] }),
    jitterRandom: createContactRandom({ id: 'jitter', seed: 123 }), admission: 'ready' });
  const accepted = [], milestones = [];
  for (let tick = 0; tick <= 150; tick++) {
    const result = stepContactTick(state, { tick, sceneEpoch: 0, geometryRevision: 0,
      player: { targetId: state.targetId, frame, motion, numberAnchor: { worldX: 0, worldY: -105 } },
      candidates: [{ instanceId: 'mob:1', sourcePlacementId: 'placement:1', sourceOrder: 1,
        sceneEpoch: 0, active: true, frame: { ...frame, eligible: true }, motion }] });
    state = result.state;
    if (result.outcome) accepted.push({ eventId: result.outcome.eventId, contactAtMs: result.outcome.contactAtMs,
      amount: result.outcome.amount, randomTrace: result.outcome.randomTrace, jitter: result.outcome.jitter });
    if ([0,1,2,3,4,5,6,7,19,20,48,49,73,74,75,149,150].includes(tick)) milestones.push({
      contactAtMs: tick * 20, publishedAtMs: (tick + 1) * 20, decision: result.reason,
      protectionRemainingMs: state.protectionRemainingMs, alertRemainingMs: state.alertRemainingMs,
      blinkPhase: state.blinkPhase, blinkRemainderMs: state.blinkRemainderMs,
      bodyTint: contactFeedback(state, { bodyKind: 'avatar', idle: true, skillActive: false }).bodyTint,
      numberAges: state.numbers.map(n => n.ageMs) });
  }
  assert.deepEqual(accepted.map(e => e.contactAtMs), [0, 1500, 3000]);
  assert.equal(milestones[0].protectionRemainingMs, 1480);
  traces.push({ amount, accepted, milestones });
}
const files = [...tests, 'systems/adventure-map/test/contact-state-fixture.mjs',
  'systems/adventure-map/combat/contact/contact-state.mjs',
  'systems/adventure-map/combat/contact/contact-random.mjs',
  'systems/adventure-map/combat/contact/contact-geometry.mjs',
  'systems/adventure-map/combat/contact/contact-plan.mjs',
  'systems/adventure-map/combat/contact/contact-frame-selection.mjs',
  'systems/adventure-map/combat/mob/mob-contract.mjs',
  'systems/adventure-map/presentation/combat/skill-presentation.mjs',
  '../../src/simulation/movement/simulation-scheduler.mjs',
  'scripts/research/verify_m83_contact_state.mjs'];
const fingerprints = await Promise.all(files.map(async path => ({ path,
  sha256: createHash('sha256').update(await readFile(new URL(`../../${path}`, import.meta.url))).digest('hex') })));
const report = {
  schema: 'm83-dr03-validation-v1', clientDate: '2026-12-04', generatedAt: new Date().toISOString(),
  branch: execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim(),
  baseCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  scope: 'DR-03 pure business only; live Subsystem/Renderer/impulse integration is not tested or enabled',
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  tests: { command: `node ${command.join(' ')}`, total: count('tests'), pass: count('pass'), fail: count('fail'),
    skipped: count('skipped'), newDR03: 28, existingRegressions: 22, names: [...run.stdout.matchAll(/^ok \d+ - (.+)$/gm)].map(m => m[1]) },
  boundaries: { maxActualTicks: 8, maxCandidates: 128, maxNumbers: 8, maxPendingCandidate: 1,
    maxRandomDraws: 32, maxInjectedWords: 65536, acceptUint32Below: 4294967196 },
  traces, fingerprints,
  notRun: ['PWA rebuild/browser run (new pure modules are not imported by the live entry)',
    'DR-04 physical impulse/skill integration', 'DR-05/06 pixel feedback and number layout',
    'DR-07 readiness identity protocol', 'DR-08/09/10 live integration/release/end-to-end acceptance',
    'long soak, heap or performance validation; CMS079 equivalence'],
};
assert.equal(report.tests.names.length, report.tests.total);
const output = new URL('../../design/references/M8.3-DR03-VALIDATION.json', import.meta.url);
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ report: fileURLToPath(output), pass: report.tests.pass, traces: traces.length, fingerprints: fingerprints.length }));
