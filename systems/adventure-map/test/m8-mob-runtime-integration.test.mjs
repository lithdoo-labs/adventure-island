import assert from "node:assert/strict";
import test from "node:test";

import { buildAllCanonicalAdventureFieldPlans } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import { createMobPool, mobCurrentFrame, projectMobWorldNodes, stepMobPool } from "../mob-runtime.mjs";
import { unifiedWorldChildren } from "../world-projection.mjs";
import { validateFieldTree } from "../../../components/ms-field/src/validate.mjs";
import { M8_2_MEASURED_RUNTIME, M8_2_RUNTIME_BUDGETS } from "../m8-runtime-budgets.mjs";

const built = await buildAllCanonicalAdventureFieldPlans();

test("all 122 published maps carry the complete M8.1 Mob closure", () => {
  assert.equal(built.plans.length, 122);
  const placements = built.plans.flatMap((plan) => plan.mobPlan.placements);
  const templateIds = new Set(built.plans.flatMap((plan) => plan.mobPlan.templates.map((template) => template.mobId)));
  const mapsWithMobs = built.plans.filter((plan) => plan.mobPlan.placements.length > 0);
  const resources = built.entries.filter((entry) => entry.namespace === "resource.MobPack");
  assert.equal(placements.length, 2_133);
  assert.equal(templateIds.size, 68);
  assert.equal(mapsWithMobs.length, 87);
  assert.equal(resources.length, M8_2_MEASURED_RUNTIME.publishedMobPacks);
  assert.equal(resources.reduce((sum, entry) => sum + entry.bytes.length, 0), M8_2_MEASURED_RUNTIME.publishedMobPackBytes);
  const sourceMembers = new Set(built.plans.flatMap((plan) => plan.mobPlan.templates)
    .flatMap((template) => Object.values(template.actions).flat())
    .map((frame) => frame.resourceMember));
  assert.equal(sourceMembers.size, M8_2_MEASURED_RUNTIME.sourceMobResources);
  assert.equal(Math.max(...built.plans.map((plan) => plan.mobPlan.placements.length)), 59);
});

test("the 68-template source audit preserves flags, movement classes, footholds, timing and geometry missingness", () => {
  const templates = new Map();
  const placements = [];
  for (const plan of built.plans) {
    for (const template of plan.mobPlan.templates) templates.set(template.mobId, template);
    placements.push(...plan.mobPlan.placements);
  }
  const values = [...templates.values()];
  assert.equal(values.length, 68);
  assert.equal(values.filter(({ movementClass }) => movementClass === "grounded").length, 62);
  assert.equal(values.filter(({ movementClass }) => movementClass === "flying").length, 6);
  assert.equal(values.filter(({ movementClass }) => movementClass === "unsupported").length, 0);
  assert.equal(values.filter(({ bodyAttack }) => bodyAttack === true).length, 62);
  assert.equal(values.filter(({ bodyAttack }) => bodyAttack === false).length, 5);
  assert.equal(values.filter(({ bodyAttack }) => bodyAttack === null).length, 1);
  assert.equal(values.filter(({ boss }) => boss === true).length, 8);
  assert.equal(values.filter(({ noFlip }) => noFlip === true).length, 1);
  assert.equal(values.filter(({ skillRestrictionStatus }) => skillRestrictionStatus === "unsupported-null").length, 16);
  assert.equal(values.filter(({ invincible }) => invincible !== null).length, 0);
  assert.equal(values.filter(({ notAttack }) => notAttack !== null).length, 0);

  const frames = values.flatMap((template) => Object.entries(template.actions)
    .flatMap(([action, actionFrames]) => actionFrames.map((frame) => ({ mobId: template.mobId, action, frame }))));
  assert.equal(frames.length, 1_888);
  assert.equal(frames.filter(({ frame }) => frame.bodyRect === null).length, 445);
  assert.equal(frames.filter(({ frame }) => frame.delayMs === null).length, 22);
  assert.deepEqual(frames.filter(({ action, frame }) => action === "die1" && frame.delayMs === null)
    .map(({ mobId }) => mobId), ["3210450"]);

  assert.equal(placements.length, 2_133);
  for (const placement of placements) {
    assert.equal(placement.foothold.id, placement.footholdId);
    assert.equal(placement.foothold.layer, placement.layer);
    assert.equal(placement.foothold.platform, placement.platform);
    assert.ok(placement.rx0 <= placement.rx1);
  }
});

test("every map-local pool has unique template/placement/runtime generations and deterministic clocks", () => {
  let runtimeCount = 0;
  let missingBodyRects = 0;
  for (const plan of built.plans) {
    const pool = createMobPool(plan.mobPlan, 7);
    assert.equal(pool.mobs.length, plan.mobPlan.placements.length);
    assert.equal(new Set(pool.mobs.map((mob) => mob.runtimeId)).size, pool.mobs.length);
    for (const mob of pool.mobs) {
      assert.match(mob.runtimeId, /:e7:g1$/u);
      assert.equal(mob.generation, 1);
      for (const frames of Object.values(mob.template.actions)) {
        missingBodyRects += frames.filter((frame) => frame.bodyRect === null).length;
      }
    }
    stepMobPool(pool, 20);
    for (const mob of pool.mobs) if (mob.life === "alive") assert.equal(mob.actionElapsedMs, 20);
    runtimeCount += pool.mobs.length;
  }
  assert.equal(runtimeCount, 2_133);
  // Count per unique template, not per placement duplication.
  const unique = new Map();
  for (const plan of built.plans) for (const template of plan.mobPlan.templates) unique.set(template.mobId, template);
  const sourceAbsent = [...unique.values()].flatMap((template) => Object.values(template.actions).flat())
    .filter((frame) => frame.bodyRect === null).length;
  assert.equal(sourceAbsent, 445, "every source-absent action frame stays absent");
  assert.ok(missingBodyRects >= sourceAbsent);
});

test("all-map Mob projection stays inside the measured business/visual budgets", () => {
  const started = performance.now();
  let maxLogicalPixels = 0;
  let maxLogicalPixelsMapId = null;
  for (const plan of built.plans) {
    const pool = createMobPool(plan.mobPlan, 0);
    const nodes = projectMobWorldNodes(pool);
    assert.equal(nodes.length, pool.mobs.filter((mob) => mob.life === "alive").length * 2);
    assert.ok(nodes.length <= M8_2_RUNTIME_BUDGETS.maxMapWorldUnits, `map ${plan.mapId} exceeded the Mob/nameplate budget`);
    const logicalPixels = pool.mobs.reduce((sum, mob) => {
      const frame = mobCurrentFrame(mob);
      return sum + (frame ? frame.width * frame.height : 0);
    }, 0);
    if (logicalPixels > maxLogicalPixels) { maxLogicalPixels = logicalPixels; maxLogicalPixelsMapId = plan.mapId; }
    const merged = unifiedWorldChildren(plan.root.children, nodes);
    assert.equal(new Set(merged.map((node) => node.attrs["stack-rank"])).size, merged.length);
    assert.deepEqual(merged.map((node) => Number(node.attrs["stack-rank"])), merged.map((_, index) => index + 1));
    assert.equal(validateFieldTree(Object.freeze({ ...plan.root, children: merged })).ok, true);
  }
  assert.ok(maxLogicalPixels <= M8_2_RUNTIME_BUDGETS.maxLogicalMobPixels);
  assert.equal(maxLogicalPixels, M8_2_MEASURED_RUNTIME.maxLogicalMobPixels);
  assert.equal(maxLogicalPixelsMapId, M8_2_MEASURED_RUNTIME.maxLogicalMobPixelsMapId);
  assert.ok(performance.now() - started <= M8_2_RUNTIME_BUDGETS.maxAllMapRuntimeProjectionMs);
});

test("Mob visual validation rejects an oversized or unstamped runtime frame", () => {
  const plan = built.plans.find((candidate) => candidate.mobPlan.placements.length > 0);
  const root = structuredClone(Object.freeze({
    ...plan.root,
    children: unifiedWorldChildren(plan.root.children, projectMobWorldNodes(createMobPool(plan.mobPlan))),
  }));
  const mob = root.children.find((node) => node.children?.[0]?.tag === "ms-mob").children[0];
  mob.data.clip.frames[0].width = 65_536;
  assert.equal(validateFieldTree(root).ok, false);
});
