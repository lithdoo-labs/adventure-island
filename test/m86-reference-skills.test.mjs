import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceEncounter, stepReferenceEncounter, referenceFrame, referenceScene,
  referenceLevels, referenceHit, referenceAdoption } from '../scripts/m86/reference-skills.mjs';
import { prepareReferenceSkills } from '../scripts/m86/prepare-reference-skills.mjs';

const floor = { id: 1, layer: 0, platform: 0, x1: -1800, x2: 1800, y1: 0, y2: 0, prev: 0, next: 0 };
function map(mapId, templateId = '5100000') {
  return { mapId, worldBounds: { left: -1800, right: 1800, top: -1000, bottom: 900 },
    footholdCollisionPlan: { segments: [floor] }, templates: [{ templateId: '5100000', actions: {
      stand: { frames: [{ durationMs: 300, resource: { key: 'mob/5100000/stand/0' } }] } } }],
    placements: [{ placementId: 'caster', templateId, worldX: 0, worldY: 0, facing: 'left' }] };
}
function scenario(key, seed = 1, maps, plan, placement) {
  plan ??= map('123456789', referenceLevels[key].bindings[0].templateId);
  maps ??= new Map([plan, map('211000000'), map('222000000')].map(p => [p.mapId, p]));
  placement ??= plan.placements[0];
  const owner = placement.placementId, x = placement.worldX, y = placement.worldY;
  let state = createReferenceEncounter(plan, { seed, morph: true, rect: { left: x - 1, right: x + 1, top: y - 5, bottom: y } });
  const tick = input => {
    const result = stepReferenceEncounter(maps, state, input);
    state = result.state;
    return result.events;
  };
  const wait = ms => { const events = []; for (let n = 0; n < ms; n += 20) events.push(...tick()); return events; };
  const start = () => tick({ positiveHit: owner, cast: { owner, key } });
  return { maps, tick, wait, start, owner, key, get state() { return state; },
    get room() { return state.rooms[state.mapId]; }, get actor() { return this.room.actors[owner]; } };
}

for (const [key, destination, count] of [['129/4', '211000000', 9], ['129/9', '222000000', 6]]) {
  test(key + ' selects its own authored destination once and preserves the source cooldown', () => {
    const s = scenario(key);
    assert.equal(s.tick({ cast: { owner: s.owner, key } })[0].accepted, false);
    assert.equal(s.start()[0].accepted, true);
    const previous = s.state;
    assert.throws(() => stepReferenceEncounter(new Map([[previous.mapId, s.maps.get(previous.mapId)]]), previous), /destination/);
    assert.equal(s.tick().filter(e => e.kind === 'banish').length, 1);
    assert.equal(s.state.mapId, destination);
    assert.equal(referenceLevels[key].sourceRepair.matchingPortals.length, count);
    assert.equal(s.state.arrival.sourceIndex, 0);
    assert.equal(s.state.rooms[previous.mapId].actors[s.owner].cast, null);
    assert.ok(s.state.rooms[previous.mapId].actors[s.owner].ready[key] > previous.time);
    assert.equal(referenceScene(s.state, s.maps)[0].kind, 'affected');
    assert.equal(s.tick().length, 0);
    assert.equal(s.state.rooms[previous.mapId].age, previous.rooms[previous.mapId].age + 20);
  });
}
test('travel accepted before banishment cancels its pending release', () => {
  const s = scenario('129/4'); s.start();
  assert.deepEqual(s.tick({ acceptedTravel: { mapId: '222000000', point: { sourceIndex: 2, x: 0, y: 0 } } }), []);
  assert.equal(s.state.mapId, '222000000');
  assert.equal(s.state.arrival.sourceIndex, 2);
});
test('127/3 removes the current transform once, preserves in-flight attacks and a 100 ms source clip', () => {
  const s = scenario('127/3'); s.start();
  s.tick({ beginPlayerCast: { serial: 1, skillId: '5121004', targets: [s.owner] } });
  assert.equal(s.state.morph, false);
  assert.equal(s.state.playerCast.serial, 1);
  assert.equal(referenceScene(s.state, s.maps).find(e => e.kind === 'affected').frame.resolvedSource,
    'Skill.wz/MobSkill.img/127/level/1/affected/0');
  s.tick({ playerNodes: [{ serial: 1, target: s.owner, amount: 101 }], settleSerial: 1 });
  assert.equal(s.actor.hitCasts, 1);
  assert.throws(() => s.tick({ beginPlayerCast: { serial: 2, skillId: '5121004', targets: [s.owner] } }));
  s.wait(80);
  assert.ok(!referenceScene(s.state, s.maps).some(e => e.kind === 'affected'));
});
test('geometry is rechecked at release; dead or wrong-template sources cannot substitute a cast', () => {
  const s = scenario('127/3'); s.start();
  assert.deepEqual(s.tick({ rect: { left: 301, right: 315, top: -5, bottom: 0 } }), []);
  assert.equal(s.state.morph, true);
  const dead = scenario('129/9'); dead.start(); dead.tick({ retire: [dead.owner] });
  assert.equal(dead.actor.alive, false);
  assert.throws(() => dead.tick({ cast: { owner: dead.owner, key: '131/7' } }), /bound/);
});

for (const [key, releaseMs, duration, domain] of [
  ['140/3', 1100, 10000, 'physical'], ['140/4', 20, 8000, 'physical'], ['141/3', 1100, 10000, 'magic'],
]) {
  test(key + ' respects its release, domain, static icon and expiry without HP', () => {
    const s = scenario(key); s.start();
    s.wait(releaseMs - 20); assert.equal(s.actor.immunity, null);
    s.tick(); assert.equal(s.actor.immunity.domain, domain);
    for (const attackDomain of ['physical', 'magic']) {
      for (let amount = 0; amount <= 200; amount++) {
        assert.deepEqual(referenceHit(s.actor, attackDomain, amount),
          { amount, qualifiesForCast: amount !== 0, recoil: amount > 100 });
      }
    }
    assert.equal(referenceScene(s.state, s.maps).find(e => e.kind === 'mob').frame.sourceDelay, null);
    s.wait(duration - 20); assert.ok(s.actor.immunity); s.tick(); assert.equal(s.actor.immunity, null);
  });
}
test('immune non-MISS nodes count once per frozen cast; the third settled cast retires the source', () => {
  const s = scenario('140/4'); s.start(); s.tick();
  const casts = [[180, 0, 170], [0, 0, 0], [100], [101]];
  for (const [index, amounts] of casts.entries()) {
    const serial = index + 1;
    const events = s.tick({ beginPlayerCast: { serial, skillId: '5121004', targets: [s.owner] },
      playerNodes: amounts.map(amount => ({ serial, target: s.owner, amount })), settleSerial: serial });
    assert.deepEqual(events.map(e => e.amount), amounts);
    assert.deepEqual(events.map(e => e.recoil), amounts.map(amount => amount > 100));
    assert.equal(s.actor.hitCasts, [1, 1, 2, 3][index]);
    assert.equal(s.actor.alive, serial < 4);
  }
  assert.equal(s.actor.alive, false);
});

for (const [key, releaseMs, duration] of [['131/3', 760, 5000], ['131/7', 20, 10000]]) {
  test(key + ' creates a finite shared region, selects two-frame variants and settles one incoming hit per entry', () => {
    let ok = false, miss = false;
    for (let seed = 1; seed <= 60 && !(ok && miss); seed++) {
      const s = scenario(key, seed); s.start();
      s.wait(releaseMs - 20); assert.equal(s.room.areas.length, 0);
      const result = s.tick();
      if (!result.some(e => e.kind === 'mist')) { miss = true; continue; }
      ok = true;
      const area = s.room.areas[0], first = result.find(e => e.kind === 'mist-contact');
      assert.equal(first.outcome.sourceKind, 'mob-mist'); assert.ok(first.outcome.amount >= 0 && first.outcome.amount <= 200);
      assert.ok(area.tiles.length > 1);
      assert.ok(referenceScene(s.state, s.maps).filter(e => e.kind === 'tile').every(e => /tile\/\d+\/0$/.test(e.frame.path)));
      assert.ok(!s.wait(1600).some(e => e.kind === 'mist-contact'));
      const rect = s.state.rect;
      s.tick({ rect: { left: 901, right: 905, top: -5, bottom: 0 } });
      assert.ok(s.tick({ rect }).some(e => e.kind === 'mist-contact'));
      s.wait(duration - 1640); assert.equal(s.room.areas.length, 0);
    }
    assert.ok(ok && miss, 'both successful and unsuccessful deterministic casts covered');
  });
}
test('200/77 keeps two slots, support, quota, distinct identities, return-cache and cleanup', () => {
  const s = scenario('200/77'); s.start();
  const { children } = s.tick()[0];
  assert.equal(new Set(children).size, 2);
  assert.ok(children.every(id => s.room.actors[id].templateId === '5100000' && s.room.actors[id].footholdId === 1));
  assert.equal(referenceScene(s.state, s.maps).filter(e => e.kind === 'summoned-body').length, 2);
  for (const age of [0, 100, 200, 300]) assert.equal(referenceFrame('200/77', 'externalSummon', age).index, age / 100);
  assert.equal(referenceFrame('200/77', 'externalSummon', 400), null);
  const home = s.state.mapId;
  const go = mapId => s.tick({ acceptedTravel: { mapId, point: { x: 0, y: 0, sourceIndex: 0 } } });
  go('211000000'); go(home);
  assert.ok(children.every(id => s.room.actors[id].alive));
  s.tick({ retire: [children[0]] }); assert.ok(!s.room.actors[children[0]]);
  s.tick({ retire: [s.owner] }); assert.ok(!s.room.actors[children[1]]);
});
test('summon rejects unsupported ground and obeys the map cap including partial success', () => {
  for (const [count, hasFloor, expected] of [[1, false, 0], [80, true, 0], [79, true, 1]]) {
    const p = map('123456789', '8220001');
    if (!hasFloor) p.footholdCollisionPlan.segments = [];
    for (let i = 1; i < count; i++) p.placements.push({ ...p.placements[0], placementId: 'other-' + i, templateId: '5100000' });
    const s = scenario('200/77', 1, new Map([[p.mapId, p]]), p); s.start();
    assert.equal(s.tick()[0].children.length, expected);
  }
});

test('v2 covers every old level and reference while retaining all eight explicit disables', () => {
  const { definitions, activeReferences } = referenceAdoption;
  assert.equal(definitions.length, 22); assert.equal(activeReferences.length, 24);
  assert.equal(definitions.filter(d => d.status === 'ADOPT').length, 14);
  assert.equal(activeReferences.filter(r => r.status === 'ADOPT').length, 15);
  const repaired = activeReferences.filter(r => r.previousStatus === 'BLOCK');
  assert.equal(repaired.length, 10);
  for (const ref of repaired) {
    assert.equal(ref.bodyExitAgeMs, Math.ceil(ref.bodyDurationMs / 20) * 20);
    assert.ok(ref.adoptedReleaseAgeMs > 0 && ref.adoptedReleaseAgeMs <= ref.bodyExitAgeMs);
  }
  assert.equal(definitions.filter(d => d.status === 'DISABLE').length, 8);
  assert.equal(referenceAdoption.publishable, false);
});
test('the per-summoner quota is live population; retiring one permits exactly one replacement', () => {
  const s = scenario('200/77');
  for (let i = 0; i < 16; i++) {
    s.start(); assert.equal(s.tick()[0].children.length, i < 15 ? 2 : 0);
    s.wait(9960);
  }
  const children = Object.entries(s.room.actors).filter(([, a]) => a.owner === s.owner);
  assert.equal(children.length, 30);
  s.tick({ retire: [children[0][0]] }); s.start();
  assert.equal(s.tick()[0].children.length, 1);
});
test('replaying a failed portal preparation preserves the whole prior state and RNG', () => {
  const s = scenario('129/9'); s.start();
  const previous = s.state;
  assert.throws(() => stepReferenceEncounter(new Map([[previous.mapId, s.maps.get(previous.mapId)]]), previous));
  assert.deepEqual(stepReferenceEncounter(s.maps, previous), stepReferenceEncounter(s.maps, previous));
  assert.equal(previous.rooms[previous.mapId].actors[s.owner].cast.resolved, false);
});
test('immunity excludes the other domain, retains its static frame in a cached room and expires on its own clock', () => {
  const s = scenario('140/3'); s.start(); s.wait(1100);
  const home = s.state.mapId, until = s.actor.immunity.until;
  const travel = mapId => s.tick({ acceptedTravel: { mapId, point: { x: 0, y: 0, sourceIndex: 0 } } });
  travel('211000000'); s.wait(600); travel(home);
  assert.equal(s.actor.immunity.until, until);
  assert.ok(referenceScene(s.state, s.maps).some(e => e.kind === 'mob'));
  s.wait(1020); s.tick({ cast: { owner: s.owner, key: '141/3' } }); s.wait(1100);
  assert.equal(s.actor.immunity.domain, 'physical'); assert.equal(s.actor.immunity.until, until);
});

test('real v5 content prepares all ten bindings; every source can release on its authored map', {
  skip: !process.env.M86_DR02_CANDIDATE,
}, async () => {
  const p = await prepareReferenceSkills(process.env.M86_DR02_CANDIDATE);
  assert.equal(p.maps.size, 122); assert.equal(p.repairedTemplates.size, 2);
  assert.deepEqual(p.summary.overBudget.map(q => q.mapId), ['211040101']);
  let tested = 0;
  for (const [key, spec] of Object.entries(referenceLevels)) for (const binding of spec.bindings) {
    const plan = [...p.maps.values()].find(m => m.placements.some(t => t.templateId === binding.templateId));
    const placement = plan.placements.find(t => t.templateId === binding.templateId);
    let seen = false;
    for (let seed = 1; seed <= 30 && !seen; seed++) {
      const s = scenario(key, seed, p.maps, plan, placement);
      assert.equal(s.start()[0].accepted, true);
      const events = s.wait(binding.releaseMs);
      seen = events.some(e => e.key === key && (spec.family !== 'summon' || e.children?.length === 2));
      if (seen) assert.ok(referenceScene(s.state, p.maps).length > 0);
    }
    assert.ok(seen, key); tested++;
  }
  assert.equal(tested, 10);
});
