import assert from 'node:assert/strict';
import {
  createMapInstanceAllocator,
  createMapRuntime,
  mobPosition,
  validateMapRuntime,
} from '../../systems/adventure-map/map/map-runtime-state.mjs';
import { stepMobSimulation } from '../../systems/adventure-map/combat/mob/mob-simulation.mjs';
import {
  beginMobOrdinaryOccupancy,
  finishMobOrdinaryOccupancy,
} from '../../systems/adventure-map/combat/mob/mob-combat-state.mjs';
import { stepMobOrdinaryAttacks } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-runtime.mjs';
import { validateMobAttack } from '../../systems/adventure-map/combat/mob/mob-attack-plan.mjs';
import { validateMobContact } from '../../systems/adventure-map/combat/contact/contact-plan.mjs';
import { validateOrdinaryAttack } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';

export function verifyWestCombat(fields) {
  const allocator = createMapInstanceAllocator();
  const context = {
    playerId: 'player:adventure',
    playerSessionToken: 'west-test',
    sceneEpoch: 1,
    contextRevision: 0,
  };
  let placements = 0,
    residents = 0,
    casts = 0;
  const templates = new Set();
  for (const { mobPlan: plan, npcPlan } of fields) {
    const runtime = createMapRuntime(plan, allocator, { combatContext: context, skillSeed: 17 });
    validateMapRuntime(runtime);
    placements += runtime.mobs.length;
    residents += npcPlan.placements.length;
    for (const t of plan.templates) {
      templates.add(t.templateId);
      validateMobAttack(t.attack, t);
      validateMobContact(t.contact, t.actions);
      assert.ok(t.contact.eligible);
      for (const a of t.ordinaryAttacks) validateOrdinaryAttack(a, t);
      assert.equal(t.ordinaryAttacks.length, t.templateId === '3230103' ? 1 : 0);
    }
    const caster = runtime.mobs.find((m) => m.templateId === '3230103');
    if (!caster) {
      stepMobSimulation(runtime);
      validateMapRuntime(runtime);
      continue;
    }
    caster.ai.target = { ...context };
    caster.ai.aggroRemainingMs = 12000;
    beginMobOrdinaryOccupancy(plan, caster, 0, 'left');
    const pos = mobPosition(plan, caster);
    const point = { worldX: pos.worldX - 85, worldY: pos.worldY - 18 };
    const player = {
      targetId: context.playerId,
      numberAnchor: null,
      frame: { facing: 'right', mainRect: { left: -5, top: -20, right: 5, bottom: 0 }, contactRects: [] },
      motion: { previous: point, current: point, discontinuous: false },
    };
    let hits = 0;
    for (let tick = 1; tick <= 75; tick++) {
      stepMobSimulation(runtime);
      const { candidates } = stepMobOrdinaryAttacks(runtime, {
        context,
        tick,
        geometryRevision: 0,
        player,
        ready: true,
        ordinaryPrepared: true,
        travelPending: false,
      });
      if (tick < 54) assert.equal(caster.projectile, null);
      if (tick === 54) assert.equal(caster.projectile?.ageMs, 0);
      finishMobOrdinaryOccupancy(plan, caster);
      hits += candidates.filter((c) => c.sourceInstanceId === caster.instanceId).length;
    }
    assert.equal(hits, 1);
    assert.equal(caster.projectile, null);
    casts++;
  }
  assert.deepEqual([placements, residents, templates.size], [771, 42, 14]);
  assert.equal(casts, 2);
  console.log({ placements, residents, templates: templates.size, casts });
}
