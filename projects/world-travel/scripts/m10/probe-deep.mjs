/** Run from the product root with --parser-root DIR and optionally --wz-root DIR. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {groundColumns, groundAreaStep, intersectsGroundAreas} from '../../../../src/simulation/contact/ground-areas.mjs';
import {MOB_RENDER_LIMITS} from '../../../../src/presentation/components/ms-mob/src/limits.mjs';

const input = JSON.parse(execFileSync(process.env.PYTHON ?? 'python', ['-B','-X','utf8',
  fileURLToPath(new URL('./probe-deep.py',import.meta.url)), ...process.argv.slice(2)], {encoding:'utf8'}));

function sample({spawns, segments, grid, hitMs, warningMs, template}) {
  assert.deepEqual([grid.areaCount, grid.attackCount, hitMs, warningMs],
    template === '8143000' ? [9,3,520,780] : [9,5,1080,720]);
  const releases = [];
  for (let age = 20; age <= Math.max(hitMs, warningMs); age += 20) {
    const step = groundAreaStep(age, 20, hitMs, warningMs);
    if (step.release) releases.push(age);
    assert.equal(step.finished, age === Math.max(hitMs, warningMs));
  }
  assert.deepEqual(releases, [hitMs]);
  const points = new Map();
  for (const spawn of spawns) {
    const origin = segments.find(s => s.id === spawn.fh);
    assert.ok(origin);
    for (let x = spawn.rx0; x <= spawn.rx1; x++) {
      const floor = segments.find(s => s.layer === origin.layer && s.platform === origin.platform &&
        s.x1 < s.x2 && s.x1 <= x && s.x2 >= x);
      if (!floor) continue;
      const y = floor.y1 + Math.trunc((floor.y2-floor.y1)*(x-floor.x1)/(floor.x2-floor.x1));
      points.set([x,y,origin.layer,origin.platform].join('/'), {x,y});
    }
  }
  const directions = {};
  for (const direction of [1,-1]) {
    const facing = direction === 1 ? 'left' : 'right';
    const count = ({x,y}) => {
      const columns = groundColumns(segments, x, y, grid, direction);
      const areas = columns.filter(Boolean);
      for (const {worldX,worldY} of areas) {
        const rect = {left:worldX-1, right:worldX+1, top:worldY-1, bottom:worldY+1};
        assert.ok(intersectsGroundAreas(areas, grid, facing, rect));
      }
      return areas.length;
    };
    const spawnColumns = spawns.map(s => count({x:s.x, y:s.cy}));
    const patrol = [...points.values()].map(count);
    directions[facing] = {minSpawn:Math.min(...spawnColumns), minPatrol:Math.min(...patrol),
      belowRequested:patrol.filter(n => n < grid.attackCount).length,
      emptyDrawPossible:patrol.filter(n => grid.areaCount - n >= grid.attackCount).length};
    assert.ok(directions[facing].minSpawn >= grid.attackCount && patrol.length > 0);
  }
  return {spawns:spawns.length, patrol:points.size, hitMs, warningMs, directions};
}

const report = {};
for (const [id,data] of Object.entries(input)) {
  const {template, actions, withSkillVisuals:visuals} = data;
  report[id] = {template, actions, withSkillVisuals:visuals,
    headroomIfShared:MOB_RENDER_LIMITS.maxDecodedBytes - visuals.pixelBytes,
    ...(data.grid ? sample(data) : {})};
  assert.ok(visuals.distinct <= MOB_RENDER_LIMITS.maxImages);
  assert.ok(visuals.pixelBytes <= MOB_RENDER_LIMITS.maxDecodedBytes,
    'Even the pixel-deduplicated set exceeds the existing decoded byte limit');
}
console.log(JSON.stringify(report,null,2));
