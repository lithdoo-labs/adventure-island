import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildCanonicalAdventureSkillContent } from '../../../scripts/pwa/read-adventure-skill-content.mjs';
import { buildMapSimulationPlan } from '../content-build/map-simulation-plan-build.mjs';
import { createMapRuntime, createMapInstanceAllocator } from '../map/map-runtime-state.mjs';
import { createPresentationState, loadSkillPresentationPlan, attackClipAtSpeed } from '../presentation/combat/skill-presentation.mjs';
import { deriveContactFrame } from '../combat/contact/contact-plan.mjs';
import { selectMobContactFrame, selectPlayerContactFrame } from '../combat/contact/contact-frame-selection.mjs';
import { contactPairIntersection } from '../combat/contact/contact-geometry.mjs';
import { stepContactTick } from '../combat/contact/contact-state.mjs';
import { planInput } from './mob-plan-fixture.mjs';
import { inputFor, stateWith, rect, shape, point, motion } from './contact-state-fixture.mjs';

const built = await buildCanonicalAdventureSkillContent();
const entries = new Map(built.entries.map(e => [`${e.namespace}/${e.key}`, e]));
const content = {
  async group(db, ns, key) { return { rows: entries.get(`${ns}/${key}`).bytes.toString().trim().split('\n').map(JSON.parse) }; },
  async resource(db, ns, key) { return { contentVersion: `sha256:${createHash('sha256').update(entries.get(`${ns}/${key}`).bytes).digest('hex')}` }; },
};
const skills = await loadSkillPresentationPlan(content);

test('actual speed-scaled X/V frame selectors feed contact without changing cast, effects or reuse clocks', () => {
  for (const action of ['demolition', 'snatch']) for (const speed of [2, 6, 8]) {
    const presentation = createPresentationState(); presentation.activeBody.kind = 'morph';
    const clip = attackClipAtSpeed(skills.morph.actions[action], speed);
    presentation.activeCast = { serial: 42, skillId: action === 'demolition' ? '5121004' : '5121005',
      body: { action, clip }, elapsedMs: 0, facing: 'left' };
    let time = 0;
    for (let i = 0; i < clip.frames.length; i++) {
      presentation.activeCast.elapsedMs = time; const before = structuredClone(presentation);
      const frame = selectPlayerContactFrame(presentation, { plan: skills, locomotion: 'stand', facing: 'right' });
      const initial = stateWith([200]), input = inputFor(initial); input.player.frame = frame;
      input.candidates[0].frame.mainRect = rect(-10000, -10000, 10000, 10000);
      const result = stepContactTick(initial, input), empty = action === 'demolition' && [1, 2, 3].includes(i);
      assert.equal(result.reason, empty ? 'empty-player-body' : 'accepted');
      assert.equal(result.state.resultRandom.cursor, empty ? 0 : 1);
      assert.equal(result.outcome?.amount ?? null, empty ? null : 200);
      assert.deepEqual(presentation, before); time += clip.frames[i].durationMs;
    }
  }
});

test('all 56 imported patrol rects of the three templates reach geometry in both directions', async () => {
  const counts = {};
  for (const templateId of ['4230123', '4230124', '7130102']) {
    const rows = (await readFile(new URL(`../../../content/[FSDB]adventure/[group]mob.ActionFrame/mob.${templateId}.jsonl`, import.meta.url), 'utf8')).trim().split('\n').map(JSON.parse);
    let count = 0;
    for (const row of rows.filter(r => ['stand', 'move', 'fly'].includes(r.action))) {
      const frame = deriveContactFrame(row, { mob: true }); if (!frame.contactRects.length) continue;
      count++;
      for (const facing of ['left', 'right']) {
        const extra = frame.contactRects[0], sign = facing === 'left' ? 1 : -1;
        const middle = point(100 + sign * (extra.left + extra.right) / 2, 50 + (extra.top + extra.bottom) / 2);
        assert.deepEqual(contactPairIntersection(shape(rect(-1, -1, 1, 1)), motion(middle),
          { ...frame, facing }, motion(point(100, 50))), { kind: 'extra', index: extra.index });
      }
    }
    counts[templateId] = count;
  }
  assert.deepEqual(counts, { '4230123': 24, '4230124': 24, '7130102': 8 });
});

test('derived eligible flags control contact; PADamage zero remains eligible and noFlip stays fixed', () => {
  for (const [flags, eligible] of [[{ bodyAttack: 1, PADamage: 0, noFlip: 1 }, true],
    [{ bodyAttack: 1, notAttack: 1 }, false], [{ bodyAttack: 0 }, false]]) {
    const source = planInput(); Object.assign(source.templateSources[0].record.info, flags);
    const plan = buildMapSimulationPlan(source), runtime = createMapRuntime(plan, createMapInstanceAllocator());
    const frame = selectMobContactFrame(plan, runtime.mobs[0]);
    const initial = stateWith([1]), input = inputFor(initial); input.candidates[0].frame = frame;
    assert.equal(frame.eligible, eligible);
    if (flags.noFlip) assert.equal(frame.facing, 'left');
    assert.equal(stepContactTick(initial, input).reason, eligible ? 'accepted' : 'no-contact');
  }
});
