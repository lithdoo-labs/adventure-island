import test from "node:test";
import assert from "node:assert/strict";
import { buildCanonicalAdventureSkillContent } from "../../../scripts/pwa/read-adventure-skill-content.mjs";
import { buildCanonicalAdventureMapSimulationPlanContent } from "../../../scripts/pwa/read-adventure-map-simulation-plan.mjs";
import { assertPublishedPlayerAttackContent } from "../../../scripts/pwa/validate-player-attack-content.mjs";
import { buildMapSimulationPlan } from "../content-build/map-simulation-plan-build.mjs";
import { planInput } from "./mob-plan-fixture.mjs";
import { createPresentationState, buildSkillPresentationPlan, admitSkill, applyAdmission } from "../presentation/combat/skill-presentation.mjs";
import { createAttackRandomSequence } from "../combat/player/player-attack-random.mjs";
import { createAttackMapState, createPlayerAttackState, beginPlayerAttack, cancelPlayerAttack,
  clearPlayerAttackError, stepPlayerAttackTick, stepPlayerAttackTicks } from "../combat/player/player-attack-state.mjs";

const built = await buildCanonicalAdventureSkillContent();
const contentPlan = assertPublishedPlayerAttackContent(built.entries);
function fixture({ words = Array(64).fill(0), count = 1, plan: supplied, sceneEpoch = 1, initialCounts = [] } = {}) {
  const source = planInput();
  source.placements = Array.from({ length: count }, (_, i) => ({ ...source.placements[0], sourceIndex: i }));
  const plan = supplied ?? buildMapSimulationPlan(source);
  let map = createAttackMapState({ plan, instanceGeneration: 1, attackRngState: createAttackRandomSequence(words) });
  if (initialCounts.length) map = createAttackMapState({ plan, instanceGeneration: 1, attackRngState: map.attackRngState,
    mobs: map.mobs.map((m, i) => ({ ...m, skillHitCount: initialCounts[i] ?? 0, life: initialCounts[i] === 3 ? "dying" : "alive" })) });
  return { map, state: createPlayerAttackState({ map, contentPlan, sceneEpoch }), sequence: 0,
    player: { worldX: 0, worldY: 0 },
    targets: map.mobs.map((m, i) => ({ instanceId: m.instanceId, worldX: -100 - i * 15, worldY: 0,
      facing: "left", action: plan.placements[i].kind === "free" ? "fly" : "stand", frameIndex: 0 })), numbers: [], outcomes: [], reactions: [] };
}
const castFor = (w, skillId = "5121004", serial = w.state.lastCastSerial + 1, facing = "left") => ({
  serial, skillId, sceneEpoch: w.state.sceneEpoch, facing, attackSpeed: 6, startedAtMs: w.state.atMs, elapsedMs: 0,
});
function start(w, skill = "5121004", facing = "left") {
  const accepted = beginPlayerAttack(w.state, castFor(w, skill, undefined, facing), { ready: true, crossMapPreparing: false });
  assert.equal(accepted.accepted, true); w.state = accepted.state;
}
function inputFor(w, overrides = {}) {
  const atMs = w.state.atMs + 20;
  return { sceneEpoch: w.state.sceneEpoch, mapGeneration: 1, atMs, player: { ...w.player },
    targets: structuredClone(w.targets), cancel: null, eventSequence: w.sequence,
    numberSlots: 8 - w.numbers.filter(n => atMs - n.committedAtMs < 1000).length, ...overrides };
}
function tick(w, patch = {}) {
  const r = stepPlayerAttackTick(w.state, w.map, inputFor(w, patch));
  assert.notEqual(r.kind, "stale");
  w.state = r.state; w.map = r.map; w.sequence = r.eventSequence;
  w.outcomes.push(...r.outcomes); w.reactions.push(...r.reactions);
  w.numbers = [...w.numbers.filter(n => w.state.atMs - n.committedAtMs < 1000), ...r.outcomes];
  return r;
}
function until(w, atMs) { while (w.state.atMs < atMs) assert.equal(tick(w).kind, "stepped"); }

test("X consumes eight exact nodes; V consumes 270 at tick 280; no body/Use shortening", () => {
  const x = fixture(); start(x); until(x, 520); assert.equal(x.outcomes.length, 0);
  until(x, 1800);
  assert.deepEqual(x.outcomes.map(o => o.committedAtMs), [540,720,900,1080,1260,1440,1620,1800]);
  assert.deepEqual(x.outcomes.map(o => o.nodeIndex), [0,1,2,3,4,5,6,7]); assert.equal(x.state.cast, null);
  assert.equal(x.map.attackRngState.cursor, 8); assert.equal(x.map.mobs[0].skillHitCount, 0);
  assert.deepEqual(x.outcomes.map(o => o.numberAnchor.worldY), [-35,-50,-65,-80,-95,-110,-125,-140]);
  const v = fixture(); const active = castFor(v, "5121005"), before = structuredClone(active);
  v.state = beginPlayerAttack(v.state, active, { ready: true, crossMapPreparing: false }).state;
  until(v, 260); assert.equal(v.outcomes.length, 0); tick(v);
  assert.equal(v.outcomes[0].committedAtMs, 280); assert.equal(v.state.cast, null); assert.deepEqual(active, before);
});

test("three complete X casts count once each; all eight final-cast nodes precede death", () => {
  const w = fixture({ words: Array(24).fill(101) });
  for (let cast = 1; cast <= 3; cast++) {
    start(w); const end = w.state.atMs + 1800; until(w, end - 20);
    assert.equal(w.map.mobs[0].skillHitCount, cast - 1); assert.equal(w.map.mobs[0].life, "alive");
    const r = tick(w); assert.equal(r.settlements.length, 1);
    assert.equal(r.settlements[0].countAfter, cast); assert.equal(r.settlements[0].lethal, cast === 3);
    assert.equal(w.map.mobs[0].skillHitCount, cast);
  }
  assert.equal(w.outcomes.length, 24); assert.equal(w.map.attackRngState.cursor, 24);
  assert.equal(w.map.mobs[0].life, "dying"); assert.equal(w.sequence, 24);
  assert.ok(w.outcomes.every(o => !("lethal" in o) && !("countAfter" in o)));
  assert.equal(w.reactions.at(-1).recoil, "preserve");
});

test("mixed X counts once, full MISS counts zero; a third cast with final MISS or skipped node still kills", () => {
  const mixed = fixture({ words: [0,100,101,1,0,0,0,0] }); start(mixed); until(mixed, 1800);
  assert.equal(mixed.map.mobs[0].skillHitCount, 1);
  for (const skipped of [false, true]) {
    const w = fixture({ words: [101,0,0,0,0,0,0,0], initialCounts: [2] }); start(w); until(w, 1780);
    assert.equal(w.map.mobs[0].life, "alive");
    if (skipped) w.targets[0].worldX = 999;
    const r = tick(w); assert.equal(r.settlements[0].lethal, true);
    assert.equal(w.map.mobs[0].skillHitCount, 3); assert.equal(r.outcomes.length, skipped ? 0 : 1);
  }
});

test("cancel wins a node tie and settles prior positives once, without consuming pending random or sequence", () => {
  for (const initial of [0,2]) {
    const w = fixture({ words: [101,200], initialCounts: [initial] }); start(w); until(w,700);
    const r = tick(w, { cancel: "morph-expired", targets: [] });
    assert.equal(r.settlements.length,1); assert.equal(w.map.mobs[0].skillHitCount,initial+1);
    assert.equal(w.map.mobs[0].life,initial===2?"dying":"alive");
    assert.equal(w.sequence,1); assert.equal(w.map.attackRngState.cursor,1);
    const again=tick(w,{cancel:"morph-expired"}); assert.equal(again.settlements.length,0);
  }
});

test("V chooses at most six nearest instances with stable tie order, independent counters and shared sequence", () => {
  const w = fixture({ count: 8, words: [0,1,100,101,200,50], initialCounts: [0,1,0,2,0,2,0,0] });
  w.targets.forEach(t => t.worldX = -100); w.targets.reverse(); w.sequence = 40;
  start(w, "5121005"); until(w, 280);
  assert.deepEqual(w.outcomes.map(o => o.targetInstanceId), w.map.mobs.slice(0,6).map(m => m.instanceId));
  assert.deepEqual(w.map.mobs.map(m => m.skillHitCount), [0,2,1,3,1,3,0,0]);
  assert.deepEqual(w.outcomes.map(o => o.eventId), ["1:41","1:42","1:43","1:44","1:45","1:46"]);
  assert.equal(w.sequence, 46); assert.equal(w.map.attackRngState.cursor, 6);
  assert.equal(new Set(w.outcomes.map(o => o.eventId)).size, 6);
});

test("V distance ordering precedes placement order and a rejected preparing request is never queued", () => {
  const w = fixture({ count: 8, words: [0,0,0,0,0,0] });
  const blocked = castFor(w, "5121005");
  const attempt = beginPlayerAttack(w.state, blocked, { ready: true, crossMapPreparing: true });
  assert.equal(attempt.accepted, false); w.state = attempt.state;
  assert.equal(beginPlayerAttack(w.state, blocked, { ready: true, crossMapPreparing: false }).accepted, false);
  [-150,-250,-60,-100,-180,-120,-280,-80].forEach((x, i) => w.targets[i].worldX = x);
  start(w, "5121005"); until(w, 280);
  assert.deepEqual(w.outcomes.map(o => o.targetInstanceId), [2,7,3,5,0,4].map(i => w.map.mobs[i].instanceId));
});

test("first node freezes moved origin/targets; later X never reacquires or backfills, but permits reentry", () => {
  const w = fixture({ count: 2, words: [100,101,1] }); start(w); until(w, 520);
  w.player.worldX = 50; w.targets[0].worldX = -50; tick(w);
  assert.equal(w.state.cast.selection.originX, 50); const target = w.state.cast.selection.targets[0];
  w.player.worldX = 1000; w.targets[0].worldX = -1000; w.targets[1].worldX = -40;
  until(w, 720); assert.equal(w.outcomes.length, 1); assert.equal(w.map.attackRngState.cursor, 1);
  w.targets[0].worldX = -50; until(w, 1080);
  assert.deepEqual(w.outcomes.map(o => o.targetInstanceId), [target,target,target]);
  assert.equal(w.map.mobs[1].skillHitCount, 0); assert.equal(w.map.mobs[0].life, "alive");
  assert.equal(w.map.mobs[0].skillHitCount, 0);
  const empty = fixture({ words: [] }); empty.targets[0].worldX = 500; start(empty); until(empty, 540);
  assert.deepEqual(empty.state.cast.selection.targets, []); empty.targets[0].worldX = -100; until(empty, 1800);
  assert.equal(empty.outcomes.length, 0); assert.equal(empty.map.attackRngState.cursor, 0);
});

test("selection uses current main rect only, strict edges, frozen facing and noFlip", () => {
  const source = planInput(); source.placements = [source.placements[0]];
  for (const row of source.templateSources[0].frames) {
    row.properties.lt = [-30,-20]; row.properties.rb = [-10,0];
    row.properties.rect = { "0": { lt: [-500,-100], rb: [500,0] } };
  }
  for (const [fixed, facing, worldX, expected] of [[false,"left",10,0],[false,"left",9,1],[false,"right",9,0],[true,"right",9,1]]) {
    const input = structuredClone(source); input.templateSources[0].record.info.noFlip = fixed ? 1 : 0;
    const w = fixture({ plan: buildMapSimulationPlan(input) }); w.targets[0].worldX = worldX; w.targets[0].facing = facing;
    start(w); until(w, 540); assert.equal(w.outcomes.length, expected);
  }
  const right = fixture(); right.targets[0].worldX = 100; start(right, "5121004", "right"); until(right, 540);
  assert.equal(right.outcomes.length, 1); assert.equal(right.outcomes[0].numberAnchor.worldX, 100);
  const high = fixture({ words: [] }); high.targets[0].worldY = -200; start(high); until(high, 540); assert.equal(high.outcomes.length, 0);
});

test("current action frame geometry is re-read each node; no previous-position sweep", () => {
  const source = planInput(); source.placements = [source.placements[0]];
  source.templateSources[0].frames.find(f => f.action === "hit1" && f.frame === "1").properties.lt = [300,-20];
  source.templateSources[0].frames.find(f => f.action === "hit1" && f.frame === "1").properties.rb = [320,0];
  const w = fixture({ plan: buildMapSimulationPlan(source), words: [100,100] }); start(w); until(w, 540);
  w.targets[0].action = "hit1"; w.targets[0].frameIndex = 1; until(w, 720); assert.equal(w.outcomes.length, 1);
  w.targets[0].frameIndex = 0; until(w, 900); assert.equal(w.outcomes.length, 2);
});

test("audited zoo missing main boxes and already dying/retired targets never draw or produce fake MISS", async () => {
  const { plan } = await buildCanonicalAdventureMapSimulationPlanContent({ mapId: "230000003" });
  const zoo = fixture({ plan, words: [] }); start(zoo, "5121005"); until(zoo, 280); assert.equal(zoo.outcomes.length, 0);
  const dead = fixture({ count: 2, words: [], initialCounts: [3,3] }); dead.targets = []; start(dead); until(dead, 1800);
  assert.equal(dead.outcomes.length, 0); assert.equal(dead.map.attackRngState.cursor, 0);
  const map = createAttackMapState({ plan: dead.map.plan, instanceGeneration: 1, attackRngState: dead.map.attackRngState,
    mobs: dead.map.mobs.map(m => ({ ...m, life: "retired" })) });
  assert.ok(map.mobs.every(m => m.life === "retired" && m.skillHitCount === 3));
});

test("node commit is all-or-nothing on later-target RNG error; error cancels queue and retains prior commits", () => {
  const v = fixture({ count: 6, words: [100] }); start(v, "5121005"); until(v, 260);
  const map = v.map; const failed = tick(v, { eventSequence: 37 });
  assert.equal(failed.kind, "error"); assert.equal(v.map, map); assert.equal(v.sequence, 37);
  assert.equal(v.outcomes.length, 0); assert.equal(v.map.attackRngState.cursor, 0);
  assert.equal(v.state.cast, null); assert.ok(v.state.error);
  const x = fixture({ words: [100] }); start(x); until(x, 700); const saved = x.map;
  assert.equal(tick(x).kind, "error"); assert.notEqual(x.map, saved); assert.equal(x.map.mobs[0].skillHitCount, 1);
  x.state = clearPlayerAttackError(x.state); until(x, 900); assert.equal(x.outcomes.length, 1);
  assert.equal(beginPlayerAttack(x.state, castFor(x, "5121004", 1), { ready: true, crossMapPreparing: false }).accepted, false);
});

test("capacity, sequence exhaustion and malformed current geometry fail before any new result commits", () => {
  for (const patch of [() => ({ numberSlots: 0 }), () => ({ eventSequence: Number.MAX_SAFE_INTEGER }),
    w => ({ targets: [w.targets[0], w.targets[0]] }), () => ({ targets: [] }),
    w => ({ targets: [{ ...w.targets[0], instanceId: "foreign" }] }), w => ({ targets: [{ ...w.targets[0], frameIndex: 999 }] })]) {
    const w = fixture({ words: [1] }); start(w); until(w, 520); const map = w.map;
    assert.equal(tick(w, patch(w)).kind, "error"); assert.equal(w.map, map); assert.equal(w.map.attackRngState.cursor, 0);
    assert.equal(w.outcomes.length, 0); assert.equal(w.state.cast, null);
  }
});

test("Morph cancellation wins same-tick node; no resource-ready or Retry callback can replay a consumed cast", () => {
  const w = fixture({ words: [1] }); const active = castFor(w);
  let attempt = beginPlayerAttack(w.state, active, { ready: false, crossMapPreparing: false });
  assert.equal(attempt.accepted, false); w.state = attempt.state;
  attempt = beginPlayerAttack(w.state, active, { ready: true, crossMapPreparing: false }); assert.equal(attempt.accepted, false);
  start(w); until(w, 520); assert.equal(tick(w, { cancel: "morph-expired", targets: [] }).kind, "stepped");
  assert.equal(w.state.cast, null); assert.equal(w.map.attackRngState.cursor, 0);
  until(w, 900); assert.equal(w.outcomes.length, 0);
  start(w); w.state = cancelPlayerAttack(w.state); assert.equal(w.state.cast, null);
});

test("duplicate ticks, foreign scene/generation and stale map revisions cannot repeat counts or cancel newer work", () => {
  const w = fixture({ words: [100,100] }); start(w); until(w, 520);
  const oldMap = w.map, input = inputFor(w); tick(w); const committed = w.map;
  for (const patch of [{}, { sceneEpoch: 2, atMs: 560 }, { mapGeneration: 2, atMs: 560 }]) {
    const r = stepPlayerAttackTick(w.state, w.map, { ...input, ...patch });
    assert.equal(r.kind, "stale"); assert.equal(r.state, w.state); assert.equal(r.map, committed); assert.equal(r.outcomes.length, 0);
  }
  const staleMap = stepPlayerAttackTick(w.state, oldMap, inputFor(w)); assert.equal(staleMap.kind, "stale"); assert.equal(staleMap.map, committed);
  assert.equal(w.map.mobs[0].skillHitCount, 0); assert.equal(w.map.attackRngState.cursor, 1);
  assert.throws(() => createAttackMapState({ plan: w.map.plan, instanceGeneration: 2, attackRngState: w.map.attackRngState, mobs: w.map.mobs }));
});

test("16 actual snapshots equal single-tick execution; batch failure retains prior node commit and respects feedback capacity", () => {
  const single = fixture({ words: [100,100] }), batch = fixture({ words: [100,100] }); start(single); start(batch);
  until(single, 500); until(batch, 500);
  const snapshots = Array.from({ length: 16 }, (_, i) => inputFor(batch, { atMs: 520 + i * 20, numberSlots: 8 }));
  const r = stepPlayerAttackTicks(batch.state, batch.map, snapshots); until(single, 820);
  assert.deepEqual(r.state, single.state); assert.deepEqual(r.map.mobs, single.map.mobs);
  assert.deepEqual(r.map.attackRngState, single.map.attackRngState); assert.deepEqual(r.outcomes, single.outcomes);
  const limited = fixture({ words: [100,100] }); start(limited); until(limited, 500);
  const failed = stepPlayerAttackTicks(limited.state, limited.map, snapshots.map(s => ({ ...s, numberSlots: 1 })));
  assert.equal(failed.kind, "error"); assert.equal(failed.outcomes.length, 1); assert.equal(failed.map.mobs[0].skillHitCount, 1);
  assert.equal(failed.map.attackRngState.cursor, 1); assert.equal(failed.state.cast, null);
  const jump = fixture(); start(jump); assert.equal(tick(jump, { atMs: 320 }).kind, "error");
});

test("map counts and RNG serialize for future cache integration; next cast cannot revive a dead instance", () => {
  const w = fixture({ words: Array(8).fill(100), initialCounts: [2] }); start(w); until(w, 1800);
  const saved = JSON.parse(JSON.stringify({ mobs: w.map.mobs, attackRngState: w.map.attackRngState }));
  const restored = createAttackMapState({ plan: w.map.plan, instanceGeneration: 1, ...saved });
  assert.deepEqual(restored.mobs, w.map.mobs); assert.deepEqual(restored.attackRngState, w.map.attackRngState);
  w.map = restored; w.state = createPlayerAttackState({ map: restored, contentPlan, sceneEpoch: 2, eventSequence: 0 });
  w.sequence = 0; w.outcomes = []; w.numbers = []; w.targets = []; start(w); until(w, 1800);
  assert.equal(w.outcomes.length, 0); assert.equal(w.map.mobs[0].skillHitCount, 3);
});

test("many empty casts retain bounded cursors and one selection, no permanent result/history set", () => {
  const w = fixture({ words: [] }); w.targets[0].worldX = 999;
  for (let i = 0; i < 80; i++) { start(w, "5121005"); until(w, w.state.atMs + 280); }
  assert.equal(w.state.cast, null); assert.equal(w.state.lastCastSerial, 80); assert.equal(w.map.mobs.length, 1);
  assert.ok(JSON.stringify(w.state).length < 350); assert.equal(w.map.attackRngState.cursor, 0);
});

test("the real M8.1 admission/activeCast passes unchanged into DR-02; no independent body or reuse ownership", () => {
  const rows = (ns, key) => built.entries.find(e => e.namespace === ns && e.key === key).bytes.toString().trim().split("\n").map(JSON.parse);
  const presentationPlan = buildSkillPresentationPlan({ morphFrames: rows("group.skill.MorphFrame", "morph.1001"),
    effectFrames: Object.fromEntries(["5121004", "5121005"].map(id => [id, rows("group.skill.VisualFrame", `skill.${id}`)])),
    contentVersionFor: () => `sha256:${"1".repeat(64)}` });
  const presentation = createPresentationState(1); presentation.activeBody = { kind: "morph", morphId: "1001", key: "body" };
  const admission = admitSkill(presentation, { button: "east", repeat: false, locomotion: "stand", facing: "left", plan: presentationPlan });
  assert.equal(admission.accepted, true); applyAdmission(presentation, admission, presentationPlan);
  const w = fixture({ words: [100] });
  w.state = beginPlayerAttack(w.state, presentation.activeCast, { ready: true, crossMapPreparing: false }).state;
  const before = structuredClone(presentation); until(w, 540);
  assert.equal(w.outcomes[0].castSerial, presentation.activeCast.serial); assert.deepEqual(presentation, before);
  assert.equal(presentation.activeCast.body.durationMs, 3120); assert.equal(presentation.reuseDeadlineBySkill["5121004"], 4020);
  assert.equal(admitSkill(presentation, { button: "east", plan: presentationPlan }).code, "busy");
});

test("source bodyAttack/notAttack/pushed do not veto outgoing selection; result anchors and inputs remain immutable", () => {
  const source = planInput(); source.placements = [source.placements[0]];
  Object.assign(source.templateSources[0].record.info, { bodyAttack: 0, notAttack: 1, pushed: 99999, boss: 1 });
  const w = fixture({ plan: buildMapSimulationPlan(source), words: [101] }); start(w); until(w, 520);
  const input = inputFor(w), copy = structuredClone(input), before = JSON.stringify(w.map.mobs);
  const output = stepPlayerAttackTick(w.state, w.map, input);
  assert.equal(output.outcomes.length, 1); assert.equal(output.reactions[0].recoil, "replace");
  assert.deepEqual(input, copy); assert.equal(JSON.stringify(w.map.mobs), before);
  input.targets[0].worldX = 999; assert.equal(output.outcomes[0].numberAnchor.worldX, -100);
  assert.ok(Object.isFrozen(output.outcomes[0].jitter)); assert.ok(Object.isFrozen(output.outcomes[0].numberAnchor));
  assert.ok(Object.isFrozen(output.map.mobs[0]));
});


test("X and V share per-target skill counts; a full-MISS cast preserves two prior hits", () => {
  const w=fixture({words:[...Array(8).fill(1),1,...Array(8).fill(0),...Array(8).fill(1)]});
  start(w);until(w,1800);assert.equal(w.map.mobs[0].skillHitCount,1);
  start(w,"5121005");until(w,2080);assert.equal(w.map.mobs[0].skillHitCount,2);
  until(w,3080);start(w);until(w,4880);assert.equal(w.map.mobs[0].skillHitCount,2);assert.equal(w.map.mobs[0].life,"alive");
  start(w);until(w,6680);assert.equal(w.map.mobs[0].skillHitCount,3);assert.equal(w.map.mobs[0].life,"dying");
});

test('darkness applies to each node without advancing the cast hit count for all MISS', () => {
  for (const darkness of [true,false]) {
    const w = fixture({ words: Array(8).fill(200) });
    start(w);
    for(let tick=0;tick<90;tick++){
      const r=stepPlayerAttackTick(w.state,w.map,inputFor(w),darkness);
      assert.equal(r.kind,'stepped');
      w.state=r.state;w.map=r.map;w.sequence=r.eventSequence;
      w.outcomes.push(...r.outcomes);
    }
    assert.equal(w.outcomes.length,8);
    assert.ok(w.outcomes.every(hit=>hit.amount===(darkness?0:200)));
    assert.equal(w.map.mobs[0].skillHitCount,darkness?0:1);
    assert.equal(w.map.attackRngState.cursor,8);
  }
});

test('darkness uses one result per target and replays an uncommitted six-target node',()=>{
  const w=fixture({count:6,words:[0,600,599,799,400,700]});
  start(w,'5121005');
  until(w,260);
  const run=()=>stepPlayerAttackTick(w.state,w.map,inputFor(w),true);
  const first=run(),retry=run();
  assert.deepEqual(first.outcomes,retry.outcomes);
  assert.deepEqual(first.outcomes.map(hit=>hit.amount),[0,1,0,200,0,101]);
  assert.equal(w.map.attackRngState.cursor,0);
  assert.equal(retry.map.attackRngState.cursor,6);
  assert.deepEqual(retry.map.mobs.map(m=>m.skillHitCount),[0,1,0,1,0,1]);
});
