import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { buildCanonicalAdventureFieldPlanContent } from "../../../scripts/pwa/read-adventure-field-plan.mjs";
import { createMovementStateForMap, stepMovementForMap } from "../../../../../src/simulation/movement/movement-step.mjs";
import { stepSwimMapMovement } from "../../../../../src/simulation/movement/movement-water.mjs";
import { movementIntentFromHeld } from "../../../../../src/simulation/movement/movement-intent.mjs";
import { createAutomaticPortalGate, playerInAutomaticPortal } from "../portal/logic/portal-automatic.mjs";
import { evaluatePortalCandidate, evaluatePortalOnUpEdge } from "../portal/host/portal-runtime-bridge.mjs";
import { resolveTravelTarget } from "../portal/logic/portal-target-resolve.mjs";
import { buildPortalLogicalIndex, validatePortalLogicalIndex } from "../portal/logic/portal-logical-index.mjs";
import { mergeContactImpulse } from "../combat/contact/contact-impulse.mjs";
const gameRoot = fileURLToPath(new URL("../../../", import.meta.url));
const ids = ["230010200", "230010201", "230020200", "230020201", "230030100", "230030101", "230040000"];
const plans = new Map(await Promise.all(ids.map(async mapId => [mapId,
  (await buildCanonicalAdventureFieldPlanContent({ gameRoot, mapId })).plan])));
const intent = keys => movementIntentFromHeld(keys);
const step = (p, s, keys, edges = {}) => stepMovementForMap(s, intent(keys), p.footholdCollisionPlan,
  p.ropeCollisionPlan, p.movementConfig, p.mapEnvironment, edges);
function entry(p, r) {
  return { ...createMovementStateForMap({ mapEnvironment: p.mapEnvironment,
    worldX: r.x, worldY: (r.y1 + r.y2) / 2, segments: p.footholdCollisionPlan.segments }), velocityY: 50 };
}

for (const id of ["230010200", "230020200", "230030100", "230040000"]) {
  test(`real water map ${id}: capture, hold, climb, detach and damage retain water physics`, () => {
    const p = plans.get(id), r = p.ropeCollisionPlan.segments[0], s = entry(p, r);
    assert.equal(step(p, { ...s, velocityY: -100 }, ["up"]).ropeContact, null);
    assert.equal(step(p, s, ["down"]).ropeContact, null);
    const caught = step(p, s, ["up"]);
    assert.equal(caught.mode, "climb"); assert.equal(caught.medium, "water");
    assert.equal(caught.ropeContact.l, r.l); assert.equal(caught.worldX, r.x);
    const held = step(p, caught, []), climbed = step(p, held, ["up"]);
    assert.equal(held.worldY, caught.worldY); assert.equal(climbed.worldY, held.worldY - 3);
    assert.equal(climbed.simulationTimeMs - s.simulationTimeMs, 60);
    const top = { ...caught, worldY: r.y1, ropeContact: { ...caught.ropeContact, uf: 0 } };
    assert.equal(step(p, top, ["up"]).worldY, r.y1);
    assert.equal(step(p, top, ["up"]).mode, "climb");
    const released = step(p, { ...top, ropeContact: { ...top.ropeContact, uf: 1 } }, ["up"]);
    assert.equal(released.worldY, r.y1 - 5); assert.equal(released.mode, "swim");
    const bottom = step(p, { ...caught, worldY: r.y2 }, ["down"]);
    assert.equal(bottom.worldY, r.y2 + 1); assert.equal(bottom.ropeContact, null);
    const jumped = step(p, caught, ["right", "south"], { jumpPressed: true, jumpHeld: true });
    const expected = stepSwimMapMovement({ ...caught, velocityX: p.movementConfig.walkSpeed * 1.3,
      velocityY: -p.movementConfig.jumpSpeed * .3, grounded: false, contact: null, ropeContact: null,
      mode: "swim", locomotion: "swim", jumpRepeatMs: 300 }, intent(["right", "south"]),
    p.footholdCollisionPlan, p.movementConfig, { jumpPressed: false, jumpHeld: false });
    assert.deepEqual(jumped, expected); assert.equal(jumped.tickIndex, caught.tickIndex + 1);
    const hurt = mergeContactImpulse(caught, { velocityX: 270, velocityY: -270 });
    assert.equal(hurt.ropeContact, null);
    assert.deepEqual(step(p, hurt, []), stepSwimMapMovement(hurt, intent([]), p.footholdCollisionPlan, p.movementConfig));
  });
}

for (const id of ["230010200", "230020200", "230030100"]) {
  test(`real ladder-top ${id}/out00: automatic travel without Up or foothold`, () => {
    const p = plans.get(id), r = p.ropeCollisionPlan.segments[0];
    let s = step(p, entry(p, r), ["up"]), candidate;
    const gate = createAutomaticPortalGate();
    for (let n = 0; n < 200 && !candidate; n++) {
      s = step(p, s, ["up"]);
      candidate = gate.poll(p.portalLogicalIndex, s);
    }
    assert.equal(candidate?.name, "out00"); assert.equal(s.mode, "climb");
    assert.equal(s.grounded, false);
    const args = { activePlan: p, portalIndex: p.portalLogicalIndex,
      fieldState: { ...p.fieldState, player: s }, movementState: s, viewport: { width: 800, height: 600 } };
    assert.equal(evaluatePortalOnUpEdge(args).type, "none");
    const decision = evaluatePortalCandidate({ ...args, candidate });
    assert.equal(decision.type, "cross-map");
    assert.equal(resolveTravelTarget(candidate, plans.get(String(candidate.targetMap)).portalLogicalIndex).ok, true);
    assert.equal(evaluatePortalCandidate({ ...args, candidate, fieldState: decision.fieldState }).type, "none");
    assert.equal(gate.poll(p.portalLogicalIndex, s), null, "failed/successful attempt cannot flood while overlapping");
    gate.poll(p.portalLogicalIndex, { ...s, worldX: s.worldX + 200 });
    assert.equal(gate.poll(p.portalLogicalIndex, s)?.name, "out00");
    gate.arrive(p.portalLogicalIndex, s);
    assert.equal(gate.poll(p.portalLogicalIndex, s), null, "arrival cannot immediately bounce back");
  });
}

test("automatic ranges preserve omission/zero, integer feet, exclusive edges and reverse source order", () => {
  const base = { sourceOrder: 0, pn: "auto", pt: 3, x: 0, y: 0, tm: 230010201, tn: "st00" };
  const index = buildPortalLogicalIndex("230010200", [base, { ...base, sourceOrder: 1, pn: "later", hRange: 41, vRange: 61 }], new Set(["230010201"]));
  assert.equal(index.entries[0].hRange, null);
  assert.equal(playerInAutomaticPortal({ worldX: -20.9, worldY: -30 }, index.entries[1]), true);
  assert.equal(playerInAutomaticPortal({ worldX: 20, worldY: 0 }, index.entries[1]), false);
  assert.equal(playerInAutomaticPortal({ worldX: 0, worldY: 30 }, index.entries[1]), false);
  assert.equal(playerInAutomaticPortal({ worldX: 0, worldY: 0 }, { ...index.entries[0], hRange: 0 }), false);
  const gate = createAutomaticPortalGate(), pos = { worldX: 0, worldY: 0 };
  assert.equal(gate.poll(index, pos, true), null);
  assert.equal(gate.poll(index, pos)?.name, "later");
  for (const type of [0, 1, 2, 9, 12, 13]) {
    assert.equal(createAutomaticPortalGate().poll({ ...index, entries: [{ ...index.entries[0], type }] }, pos), null);
  }
  for (const hRange of [-1, NaN, Infinity, "100", 1.5]) {
    assert.throws(() => buildPortalLogicalIndex("230010200", [{ ...base, hRange }], new Set()), /hRange/);
    assert.throws(() => validatePortalLogicalIndex({ ...index, entries: [{ ...index.entries[0], hRange }] }, index.mapId), /hRange/);
  }
});
