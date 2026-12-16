import test from 'node:test';
import assert from 'node:assert/strict';
import {waveReach} from '../combat/player/player-attack-resolver.mjs';
import {waveDeadlines} from '../avatar/form-skills.mjs';
import {executionNodeDue} from '../../../../../src/simulation/skills/skill-execution.mjs';
import {repeatAttack} from '../../../../../src/simulation/skills/skill-timing.mjs';

test('wave probes are directional, height bounded, and capped at five steps',()=>{
  const ground = (x1,x2,y) => ({x1,x2,y1:y,y2:y});
  assert.equal(waveReach([],0,0,1),0);
  assert.equal(waveReach([ground(0,350,30)],0,0,1),0);
  assert.equal(waveReach([ground(0,350,29)],0,0,1),305);
  assert.equal(waveReach([ground(-100,0,0)],0,0,-1),140);
  assert.equal(waveReach([ground(-100,0,0)],0,0,1),85);
  assert.deepEqual(waveDeadlines,[1380,1450,1520,1590,1660,1660]);
});

test('a fresh attack key starts repetition, release cancels it and entry never re-arms it',()=>{
  const eligible=key=>key==='L'||key==='R';
  assert.equal(repeatAttack(null,[],['L'],eligible),null);
  assert.equal(repeatAttack(null,['W'],['W'],eligible),null);
  assert.equal(repeatAttack(null,['L'],['L'],eligible),'L');
  assert.equal(repeatAttack('L',['R'],['L','R'],eligible),'R');
  assert.equal(repeatAttack('R',[],['L'],eligible),null);
});

test('a zero-time first strike can be retried before commit, never replayed after commit',()=>{
  const schedule=[0,300,690,1080,1380,1590,1800,2010];
  const start={nextNodeIndex:0,elapsedMs:0};
  assert.ok(executionNodeDue(start,schedule,20,assert.ok));
  assert.ok(executionNodeDue(start,schedule,20,assert.ok));
  const next={nextNodeIndex:1,elapsedMs:20};
  assert.equal(executionNodeDue(next,schedule,40,assert.ok),false);
  assert.ok(executionNodeDue({...next,elapsedMs:280},schedule,300,assert.ok));
  assert.throws(()=>executionNodeDue({...start,elapsedMs:20},schedule,40,assert.ok),/cursor inconsistent/);
});
