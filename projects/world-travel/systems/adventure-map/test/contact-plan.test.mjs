import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { validateMapSimulationPlan } from "../map/map-simulation-plan.mjs";
import { deriveContactFrame } from "../combat/contact/contact-plan.mjs";
import { selectMobContactFrame, selectPlayerContactFrame } from "../combat/contact/contact-frame-selection.mjs";
import { contactBodySelection } from "../combat/contact/contact-runtime.mjs";
import { createContactState } from "../combat/contact/contact-state.mjs";
import { createContactRandom } from "../combat/contact/contact-random.mjs";
import { buildDamageGlyphPlan, validateDamageGlyphRows } from "../presentation/combat/damage-glyph-plan.mjs";
import { createMapRuntime, createMapInstanceAllocator, captureSnapshot, restoreSnapshot } from "../map/map-runtime-state.mjs";
import { createPresentationState, loadSkillPresentationPlan, attackClipAtSpeed, skillResourcesRenderNode, presentationPhase } from "../presentation/combat/skill-presentation.mjs";
import { planInput, stamp } from "./mob-plan-fixture.mjs";
import { buildCanonicalAdventureSkillContent } from "../../../scripts/pwa/read-adventure-skill-content.mjs";
import { buildCanonicalAdventureAvatarContent } from "../../../scripts/pwa/read-adventure-fsdb.mjs";
import { validateSkillResources } from "../../../../../src/presentation/components/ms-skill-visual/src/skill-resource-cache.mjs";

const sha = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const built = await buildCanonicalAdventureSkillContent();
const entries = new Map(built.entries.map(e => [`${e.namespace}/${e.key}`, e]));
const content = {
  async group(db, ns, key) { return { rows: entries.get(`${ns}/${key}`).bytes.toString().trim().split('\n').map(JSON.parse) }; },
  async resource(db, ns, key) { return { contentVersion: sha(entries.get(`${ns}/${key}`).bytes) }; },
};
const skills = await loadSkillPresentationPlan(content, undefined, { includeDamageGlyphs: true });

test('ladder contact context uses the same morph action and source frame as the rendered body', () => {
  const state = createPresentationState(); state.activeBody.kind = 'morph';
  state.locomotionElapsedMs = 160;
  const contact = createContactState({resultRandom:createContactRandom({id:'test:result',seed:1}),
    jitterRandom:createContactRandom({id:'test:jitter',seed:2})});
  for (const [l, action] of [[1, 'ladder'], [0, 'rope']]) {
    const field = {player:{locomotion:'climb',facing:'left'},movement:{ropeContact:{l}}};
    const selected = contactBodySelection(contact,state,field,null,skills);
    assert.equal(selected.phase.action, action);
    assert.equal(selected.bodyAttrs.action, action);
    const frame = selectPlayerContactFrame(state,{...selected.context,facing:'left'});
    assert.equal(frame.action,action);
    assert.equal(frame.frameIndex,selected.phase.frameIndex);
    assert.deepEqual(frame.mainRect,skills.contact.morph[action][frame.frameIndex].mainRect);
    assert.equal(frame.sourceFrame,skills.contact.morph[action][frame.frameIndex].sourceFrame);
  }
});

test('contact source lists preserve empty-main semantics and reject lossy/partial/invalid source data', () => {
  const source = { frame: '10', bodyRectStatus: 'source-absent', properties: { rect: { '2': { lt: [-10,-20], rb: [30,0] } } } };
  const frame = deriveContactFrame(source, { mob: true });
  assert.equal(frame.mainRect, null); assert.equal(frame.sourceFrame, '10');
  assert.deepEqual(frame.contactRects, [{ index: 2, left: -10, top: -20, right: 30, bottom: 0 }]);
  for (const properties of [{ rect: null }, { lt: [0,0] }, { lt: [0,0], rb: [0,1] },
    { rect: { '01': { lt: [0,0], rb: [1,1] } } }, { rect: { '0': { lt: [0,0], rb: [1,1], extra: 0 } } }]) {
    assert.throws(() => deriveContactFrame({ ...source, properties }, { mob: true }));
  }
});

test('contact flags and source rectangles invalidate cache; old plan versions fail closed', () => {
  const input = planInput(); input.templateSources[0].record.info.bodyAttack = 1;
  const original = buildMapSimulationPlan(input);
  const snapshot = captureSnapshot(createMapRuntime(original, createMapInstanceAllocator()));
  for (const mutate of [p => p.templateSources[0].record.info.notAttack = 1,
    p => p.templateSources[0].frames[0].properties.lt[0]--,
    p => p.templateSources[0].frames[0].properties.rect = { '0': { lt: [-30,-20], rb: [30,0] } }]) {
    const changed = structuredClone(input); mutate(changed);
    const plan = buildMapSimulationPlan(changed);
    assert.notEqual(plan.compatibilityStamp, original.compatibilityStamp);
    assert.equal(restoreSnapshot(plan, snapshot).kind, 'invalid-snapshot');
  }
  assert.equal(original.templates[0].contact.eligible, true);
  assert.throws(() => validateMapSimulationPlan({ ...original, formatVersion: 1 }));
  const bad = structuredClone(original); bad.templates[0].contact.actions.stand[1].sourceFrame = '8';
  assert.throws(() => validateMapSimulationPlan(bad), /mapping/);
  bad.templates[0].contact.actions.stand[1].sourceFrame = '1'; bad.policy.contactPolicy = 'unknown';
  assert.throws(() => validateMapSimulationPlan(bad));
});

test('fixed/noFlip and missing-delay selection matches existing mob playback', () => {
  const input = planInput(); input.templateSources[0].record.info.noFlip = 1;
  delete input.templateSources[0].frames.find(f => f.action === 'move').properties.delay;
  const plan = buildMapSimulationPlan(input), mob = createMapRuntime(plan, createMapInstanceAllocator()).mobs[0];
  mob.actionElapsedMs = 5000;
  const contact = selectMobContactFrame(plan, mob);
  assert.equal(contact.facing, 'left'); assert.equal(contact.frameIndex, 0);
  assert.equal(contact.sourceFrame, '0');
});

test('X sparse empty boxes and V boxes follow the scaled cast clip at every boundary', () => {
  for (const action of ['demolition', 'snatch']) for (const speed of [2,6,8]) {
    const state = createPresentationState(); state.activeBody.kind = 'morph';
    const clip = attackClipAtSpeed(skills.morph.actions[action], speed);
    state.activeCast = { body: { action, clip }, elapsedMs: 0, facing: 'left' };
    const context = { plan: skills, locomotion: 'stand', facing: 'right' };
    let time = 0;
    for (let i = 0; i < clip.frames.length; i++) {
      state.activeCast.elapsedMs = time;
      const selected = selectPlayerContactFrame(state, context);
      assert.equal(selected.frameIndex, i);
      assert.equal(selected.frameIndex, presentationPhase(state, context).frameIndex);
      assert.equal(selected.facing, 'left');
      assert.equal(selected.mainRect === null, action === 'demolition' && [1,2,3].includes(i));
      state.activeCast.elapsedMs = time + clip.frames[i].durationMs - 1;
      assert.equal(selectPlayerContactFrame(state, context).frameIndex, i);
      time += clip.frames[i].durationMs;
    }
    state.activeCast.elapsedMs = time + 100;
    assert.equal(selectPlayerContactFrame(state, context).frameIndex, clip.frames.length - 1);
  }
});

test('ordinary standing/prone and morph locomotion use immutable distinct geometry', () => {
  const state = createPresentationState();
  const context = { plan: skills, locomotion: 'stand', facing: 'right', avatarAction: 'stand1' };
  assert.deepEqual(selectPlayerContactFrame(state, context).mainRect, { left: -22, top: -65, right: 22, bottom: 0 });
  assert.equal(selectPlayerContactFrame(state, context).sourceFrame, null, 'product-fixed bounds do not invent a WZ frame identity');
  assert.deepEqual(selectPlayerContactFrame(state, { ...context, avatarAction: 'prone' }).mainRect, { left: -46, top: -31, right: 0, bottom: 0 });
  state.activeBody.kind = 'morph'; state.locomotionElapsedMs = 150;
  assert.equal(selectPlayerContactFrame(state, { ...context, locomotion: 'walk' }).frameIndex, 1);
  assert.ok(Object.isFrozen(skills.contact.morph.walk[0].mainRect));
});

test('21 published glyphs use actual PNG identities and merge into the existing preload budget', async () => {
  const rows = (await content.group('adventure','group.effect.DamageGlyph','incoming.violet')).rows;
  assert.equal(skills.damageGlyphs.length, 21);
  const audit = JSON.parse(await readFile(new URL('../../../design/references/M8.3-CONTENT-IMPORT-RESULT.json', import.meta.url)));
  const original = JSON.parse(await readFile(new URL('../../../design/references/M8.3-DAMAGE-CONTENT-AUDIT.json', import.meta.url)));
  for (const glyph of skills.damageGlyphs) {
    const entry = entries.get(`${glyph.resource.namespace}/${glyph.resource.key}`);
    assert.equal(glyph.resource.contentVersion, sha(entry.bytes));
    assert.equal(entry.bytes.readUInt32BE(16), glyph.width); assert.equal(entry.bytes.readUInt32BE(20), glyph.height);
    const published = audit.glyphs.find(g => g.resource === glyph.resource.key);
    assert.equal(`sha256:${published.pngSha256}`, glyph.resource.contentVersion);
    assert.equal(published.rgbaSha256, original.glyphs.find(g => `Effect.wz/${g.path}` === published.source).rgbaSha256);
  }
  const manifest = skillResourcesRenderNode(skills).data;
  assert.equal(validateSkillResources(manifest).size, 133);
  assert.equal(manifest.resources.reduce((sum,f) => sum + f.width*f.height*4, 0), 4745736);
  for (const mutate of [r => r.pop(), r => r[0].symbol = 0, r => r[0].variant = 2,
    r => r[1] = r[0], r => r[0].resource = '../evil', r => r[0].height = 65]) {
    const bad = structuredClone(rows); mutate(bad); assert.throws(() => validateDamageGlyphRows(bad));
  }
  assert.throws(() => buildDamageGlyphPlan(rows, () => 'rgba-hash'));
});

test('canonical Avatar content contains alert and a real hit plan with a closed PNG set', async () => {
  const built = await buildCanonicalAdventureAvatarContent();
  assert.ok(built.plan.actions.alert.frames.length > 0); assert.equal(built.plan.actions.alert.loop, true);
  assert.equal(built.plan.expression.name, 'default'); assert.equal(built.feedbackPlans.hit.expression.name, 'hit');
  const resources = new Map(built.entries.filter(e => e.kind === 'resource').map(e => [e.key,e]));
  for (const plan of [built.plan,built.feedbackPlans.hit]) {
    for (const frame of [...Object.values(plan.actions).flatMap(a => a.frames),...plan.expression.frames]) {
      for (const layer of frame.layers) assert.equal(layer.resource.contentVersion, sha(resources.get(layer.resource.key).bytes));
    }
  }
  assert.ok(built.entries.some(e => e.namespace === 'struct.AdventureAvatarPlan' && e.key === 'feedback.hit'));
});
