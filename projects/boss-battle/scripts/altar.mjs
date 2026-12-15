import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {DEPTH_BASE} from '../../../src/content/map/depth.mjs';
import {mobWorldOrderKey} from '../../../src/content/map/world-order.mjs';
import {footholdYAtX} from '../../../src/simulation/movement/foothold-collision-plan.mjs';
import {addEncounter} from './boss-plan.mjs';
import {projectRoot, sha256} from './content.mjs';

// Same order for static batch splitting and live ranking. See BB4.0 GEOMETRY.md.
const anchor = {layer: 5, platform: 0};
export const altarParts = [...Array.from({length: 8}, (_, i) => String(8800003 + i)), '8800000', '8800001', '8800002']
  .map((templateId, index) => {
    const placementId = 'boss:' + templateId + ':' + index;
    const ordinary = mobWorldOrderKey({placementId, sourceOrder: index, depthAnchor: anchor});
    const primary = DEPTH_BASE + 29985 + Math.min(4, Math.floor(index / 2)) + 10 * (anchor.layer * 3000 - anchor.platform);
    return {templateId, part: index < 8 ? 'arm' : 'core', orderKey: {...ordinary, primary}};
  });

// HP and passive healing share a scale. A hit reacts to one damage line, never the HP scale.
export function altarBalance({hpDivisor, hitThreshold}, damage) {
  const pushed = hitThreshold === 'minDamage' ? damage.min : hitThreshold;
  assert.ok(Number.isSafeInteger(hpDivisor) && hpDivisor > 0, 'invalid altar hpDivisor');
  assert.ok(Number.isSafeInteger(pushed) && pushed > 0, 'invalid altar hitThreshold');
  return {hpDivisor, pushed};
}

// BB trial rules only. CMS079 records signed radii and grid parameters, not their interpretation.
export function configureAltarAttacks(templates, {radiusMode, areaMode}, segments, x, y) {
  assert.ok(['off', 'absolute', 'directional'].includes(radiusMode), 'invalid altar radiusMode');
  assert.ok(['off', 'ground'].includes(areaMode), 'invalid altar areaMode');
  for (const source of templates) {
    for (const [name, attack] of Object.entries(source.attacks)) {
      if (attack.type === 0) continue;
      if ((attack.type === 1 ? radiusMode : areaMode) === 'off') {
        delete source.actions[name];
        delete source.attacks[name];
        delete source.audio['Attack' + name.slice(6)];
        delete source.audio['CharDam' + name.slice(6)];
      } else if (attack.type === 1) {
        attack.radiusMode = radiusMode;
      } else {
        assert.equal(attack.type, 3);
        const {start, areaCount, attackCount, lt, rb} = attack.range;
        const width = rb[0] - lt[0];
        attack.ground = [];
        for (let i = 0; i < areaCount; i++) {
          const worldX = x + width * (start + i + 0.5);
          const floors = segments.filter(s => s.layer === anchor.layer && s.platform === anchor.platform &&
              s.x1 <= worldX && worldX < s.x2)
            .map(s => footholdYAtX(s, worldX)).filter(Number.isFinite)
            .sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
          if (floors.length) attack.ground.push({worldX, worldY: Math.round(floors[0])});
        }
        assert.ok(attack.ground.length >= attackCount, 'not enough supported altar columns');
      }
    }
  }
}

export async function addAltar(field, placement, parser, root, damage, resources) {
  assert.equal(field.mapId, '280030000');
  const floor = field.footholdCollisionPlan.segments.find(s => s.id === placement.foothold);
  assert.deepEqual([floor?.layer, floor?.platform], [anchor.layer, anchor.platform]);
  const x = placement.x, ground = footholdYAtX(floor, x);
  assert.ok(Number.isFinite(ground));
  const y = Math.round(ground) - 1;
  const {archives, templates} = JSON.parse(execFileSync(process.env.PYTHON ?? 'python', [
    '-B', '-X', 'utf8', resolve(projectRoot, 'scripts/extract_altar.py'), '--parser-root', parser, '--out', root,
  ], {encoding: 'utf8'}));
  assert.deepEqual(templates.map(t => t.templateId), altarParts.map(p => p.templateId));
  const {hpDivisor, pushed} = altarBalance(placement, damage);
  const {armCastIntervalMs} = placement;
  assert.ok(Number.isSafeInteger(armCastIntervalMs) && armCastIntervalMs > 0, 'invalid altar armCastIntervalMs');
  const cores = templates.filter((_, i) => altarParts[i].part === 'core');
  for (const [i, core] of cores.entries()) assert.equal(core.info.revive, cores[i + 1]?.templateId);
  configureAltarAttacks(templates, placement.experimental, field.footholdCollisionPlan.segments, x, y);
  const inputs = templates.map(source => {
    const info = {...source.info, pushed};
    for (const key of ['maxHP', 'hpRecovery']) info[key] = Math.ceil(info[key] / hpDivisor);
    return {source: {...source, info}, root: resolve(root, 'altar', source.templateId), idle: 'stand'};
  });
  await addEncounter(field, {kind: placement.kind, hpDivisor, armCastIntervalMs, cores: cores.map(c => c.templateId)},
    inputs, altarParts.map(part => ({...part, x, y})), damage, resources);
  field.sourceSha256 = sha256(JSON.stringify([field.sourceSha256, placement, damage, archives, altarParts, templates]));
  return archives;
}
