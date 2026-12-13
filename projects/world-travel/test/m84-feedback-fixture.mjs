import { buildCanonicalAdventureSkillContent } from "../scripts/pwa/read-adventure-skill-content.mjs";
import { assertPublishedPlayerAttackContent } from "../scripts/pwa/validate-player-attack-content.mjs";
import { planInput } from "../systems/adventure-map/test/mob-plan-fixture.mjs";
import { buildMapSimulationPlan } from "../systems/adventure-map/content-build/map-simulation-plan-build.mjs";
import { createMapRuntime, createMapInstanceAllocator } from "../systems/adventure-map/map/map-runtime-state.mjs";
import { createAttackRandomSequence } from "../systems/adventure-map/combat/player/player-attack-random.mjs";
import { createMapAttackState, stepMapAttackTick } from "../systems/adventure-map/combat/map-attack-runtime.mjs";
import { beginPlayerAttack } from "../systems/adventure-map/combat/player/player-attack-state.mjs";
import { stepMobSimulation } from "../systems/adventure-map/combat/mob/mob-simulation.mjs";
import { createAttackFeedback, advanceAttackFeedback, commitAttackFeedback, attackFeedbackSlots } from "../systems/adventure-map/combat/player/attack-feedback.mjs";

export const built = await buildCanonicalAdventureSkillContent();
export const content = assertPublishedPlayerAttackContent(built.entries);
export function feedbackWorld(words = [1, 1, 1], count = 1, initialSkillHits = 0) {
  const input = planInput();
  input.placements = Array.from({ length: count }, (_, sourceIndex) => ({ ...input.placements[2], sourceIndex }));
  for (const source of input.templateSources) for (const f of source.frames) {
    if (f.action === "hit1") f.properties.delay = 300;
    if (f.action === "die1") f.properties.delay = 450;
    if (f.action === "hit1" && f.frame === "0") Object.assign(f.properties, { a0: 255, a1: 0 });
    if (f.action === "die1") Object.assign(f.properties, { a0: 200, a1: 0 });
  }
  const runtime = createMapRuntime(buildMapSimulationPlan(input), createMapInstanceAllocator(), { attackRngState: createAttackRandomSequence(words) });
  runtime.mobs.forEach(m => m.combat.skillHitCount = initialSkillHits);
  return { runtime, attack: createMapAttackState(runtime, { contentPlan: content, sceneEpoch: 0 }),
    feedback: createAttackFeedback({ contentPlan: content, runtime, sceneEpoch: 0 }), last: null };
}
export function start(w, skillId = "5121004", facing = "left") {
  const r = beginPlayerAttack(w.attack, { sceneEpoch: 0, serial: w.attack.lastCastSerial + 1, skillId,
    facing, attackSpeed: 6, startedAtMs: w.attack.atMs, elapsedMs: 0 }, { ready: true, crossMapPreparing: false });
  if (!r.accepted) throw new Error(r.reason); w.attack = r.state;
}
export function tick(w) {
  stepMobSimulation(w.runtime);
  w.feedback = advanceAttackFeedback(w.feedback, w.runtime, w.feedback.atMs + 20);
  w.last = stepMapAttackTick(w.runtime, w.attack, { sceneEpoch: 0, mapGeneration: w.runtime.instanceGeneration,
    atMs: w.attack.atMs + 20, player: { worldX: 110, worldY: 50 }, cancel: null,
    eventSequence: w.attack.eventSequenceFloor, numberSlots: attackFeedbackSlots(w.feedback) });
  if (w.last.kind !== "stepped") throw new Error(JSON.stringify(w.last.state.error));
  w.attack = w.last.state; w.feedback = commitAttackFeedback(w.feedback, w.runtime, w.last);
}
export function until(w, atMs) { while (w.attack.atMs < atMs) tick(w); }
