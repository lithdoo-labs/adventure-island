import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { skillFrames, verifyRegionArtifacts } from './skill-frames.mjs';
import { readReviewedBaseline } from '../test-hub/reviewed-baseline.mjs';
import { compileRegion } from '../m9/derive-western-mobs.mjs';
import batches from './maps.json' with { type: 'json' };

const factoryIds = batches[3];

export async function factoryMobs(gameRoot, fields) {
  const read = (path) => readFile(join(gameRoot, 'content/[FSDB]adventure', path));
  const data = JSON.parse(await readFile(join(gameRoot, 'factory.json')));
  assert.deepEqual(data.buff, { x: 115, mpCon: 5, interval: 40, time: 30 });
  assert.deepEqual(data.effectMeta, { pos: 3 });
  assert.deepEqual(data.mobMeta, { pos: 2, icon: 1 });
  async function makeBinding(rows) {
    const body = await skillFrames(
      read,
      rows.filter((f) => f.action === 'skill1'),
      'Mob',
      'Mob.wz/3230305.img/skill1/',
      100,
      9,
    );
    const prefix = 'Skill.wz/MobSkill.img/100/level/1/';
    const effect = await skillFrames(read, data.effect, 'MobSkill', prefix + 'effect/', 100, 8);
    const mob = await skillFrames(read, data.mob, 'MobSkill', prefix + 'mob/', null, 1);
    return {
      skillId: 100,
      level: 1,
      family: 'selfBuff',
      sourceIndex: 0,
      action: 'skill1',
      releaseAgeMs: 20,
      bodyExitAgeMs: 900,
      bodyDurationMs: 900,
      cooldownMs: data.buff.interval * 1000,
      sourceFields: data.buff,
      probabilityPercent: 100,
      clips: {
        body: { sourceFacing: 'left', playback: { mode: 'once' }, durationMs: 900, frames: body },
        effect: { ...data.effectMeta, frames: effect },
        mob: { ...data.mobMeta, frames: mob },
      },
    };
  }
  const region = await compileRegion(
    gameRoot,
    fields,
    factoryIds,
    { placements: 721, templates: 7, dependencies: 0 },
    data,
    { 3230305: makeBinding },
  );
  return { ...region, reactors: data.reactors };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const base = await readReviewedBaseline();
  const fields = base.content
    .filter((e) => e.namespace === 'struct.AdventureFieldPlan')
    .map((e) => JSON.parse(Buffer.from(e.body, 'base64')));
  const { maps, catalog } = await factoryMobs(resolve(process.argv[2]), fields);
  await verifyRegionArtifacts('factory', maps, catalog, process.argv.includes('--write'));
}
