/** Compile western v5 maps without mutating the accepted M8 skill and combat catalogs. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectionHash as hash, contentVersionOf } from '../../../../src/content/identity/hash.mjs';
import { buildCanonicalAdventureMapSimulationPlanContent as build } from '../pwa/read-adventure-map-simulation-plan.mjs';
import {
  deriveMobContact,
  validateMobContact,
} from '../../systems/adventure-map/combat/contact/contact-plan.mjs';
import {
  deriveMobAttack,
  validateMobAttack,
} from '../../systems/adventure-map/combat/mob/mob-attack-plan.mjs';
import {
  ordinaryBodyAppearance,
  ordinaryTickCeil,
  validateOrdinaryAttack,
} from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import { MOB_ORDINARY_POLICY as policy } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-policy.mjs';
import { readReviewedBaseline } from '../test-hub/reviewed-baseline.mjs';

const route = JSON.parse(
  await readFile(new URL('../../design/references/M9-HELIOS-ROUTE.json', import.meta.url)),
);
export const westIds = route.west.map(String);
const descriptor = (f) => ({ ...f.resource, width: f.width, height: f.height });
const stamped = (value) => ({ ...value, compatibilityStamp: hash(value) });
const images = (rows) =>
  [...new Map(rows.map((i) => [i.namespace + '/' + i.key, i])).values()].sort(
    (a, b) => a.namespace.localeCompare(b.namespace) || a.key.localeCompare(b.key),
  );

async function deriveAttack(read, rows) {
  const source = JSON.parse(await read('[group]mob.Attack/mob.3230103.jsonl'));
  const { properties: p } = source;
  assert.deepEqual(p, {
    type: 2,
    range: { sp: [-25, -28], r: 290 },
    conMP: 1,
    attackAfter: 1080,
    magic: 1,
  });
  async function clip(kind, sourceRows) {
    const frames = await Promise.all(
      sourceRows.map(async (row) => {
        const path =
          'Mob.wz/3230103.img/attack1/' + (kind === 'body' ? '' : 'info/' + kind + '/') + row.frame;
        const { delay, origin, a0, a1 } = row.properties;
        const png = await read('[resource]Mob/' + row.resource + '.png');
        assert.equal(png.readUInt32BE(16), row.width);
        assert.equal(png.readUInt32BE(20), row.height);
        return {
          sourceFrame: row.frame,
          source: path,
          resolvedSource: kind === 'body' ? null : path,
          sourceDelay: delay,
          delayBasis: 'source',
          durationMs: delay,
          width: row.width,
          height: row.height,
          origin,
          alpha: a0 == null && a1 == null ? null : { a0, a1 },
          resource: { namespace: 'resource.Mob', key: row.resource, contentVersion: contentVersionOf(png) },
        };
      }),
    );
    return {
      sourceFacing: 'left',
      playback: { mode: kind === 'body' ? 'once' : kind === 'ball' ? 'loop' : 'hold' },
      durationMs: frames.reduce((n, f) => n + f.durationMs, 0),
      properties: {},
      frames,
    };
  }
  const body = await clip(
    'body',
    rows.filter((f) => f.action === 'attack1'),
  );
  const clips = { ball: await clip('ball', source.clips.ball), hit: await clip('hit', source.clips.hit) };
  assert.deepEqual(
    [body.frames.length, body.durationMs, clips.ball.durationMs, clips.hit.durationMs],
    [10, 1400, 300, 330],
  );
  const releaseAgeMs = ordinaryTickCeil(p.attackAfter),
    speed = policy.projectileDefaultSpeedPxPerSec;
  return {
    action: 'attack1',
    sourceType: p.type,
    geometry: { kind: 'circle-admission', sp: p.range.sp, radius: p.range.r },
    attackAfterMs: p.attackAfter,
    releaseAgeMs,
    bodyDurationMs: body.durationMs,
    bodyExitAgeMs: Math.max(ordinaryTickCeil(body.durationMs), releaseAgeMs + policy.tickMs),
    effectStartAgeMs: null,
    recoveryMs: policy.recoveryAfterBodyMs,
    projectile: {
      speed,
      maxDistance: p.range.r,
      maxAge: ordinaryTickCeil((p.range.r / speed) * 1000),
      collision: 'relative-point-strict-main-rect',
    },
    body,
    clips,
    sourceStamp: hash(source),
    adoptionStamp: hash(policy),
  };
}

async function compileTemplate(read, base) {
  const tid = base.templateId;
  const source = JSON.parse(await read('[struct]mob.Mob/mob.' + tid + '.json'));
  const rows = (await read('[group]mob.ActionFrame/mob.' + tid + '.jsonl'))
    .toString()
    .trim()
    .split(/\r?\n/u)
    .map(JSON.parse);
  assert.equal(source.info.skill, undefined);
  assert.deepEqual(
    source.actions.filter((a) => /^(attack|skill)/u.test(a)),
    tid === '3230103' ? ['attack1'] : [],
  );
  const t = {
    ...structuredClone(base),
    artworkId: source.artworkId,
    ordinaryAttacks: [],
    auxiliaryResources: [],
    skillBindings: [],
    skillResources: [],
  };
  if (tid === '3230103') {
    const attack = await deriveAttack(read, rows);
    validateOrdinaryAttack(attack, t);
    t.ordinaryAttacks.push(attack);
    t.actions.attack1 = ordinaryBodyAppearance(attack.body);
    t.auxiliaryResources = images(Object.values(attack.clips).flatMap((c) => c.frames.map(descriptor)));
    t.contact = deriveMobContact(source, rows, t.actions);
    t.attack = deriveMobAttack(source, rows, t.actions);
  }
  validateMobContact(t.contact, t.actions);
  validateMobAttack(t.attack, t);
  t.contentStamp = hash({ base: base.contentStamp, attacks: t.ordinaryAttacks, bindings: t.skillBindings });
  return t;
}

export async function westernMobs(gameRoot, fields) {
  const read = (path) => readFile(join(gameRoot, 'content/[FSDB]adventure', path));
  const manifest = (await readFile(join(gameRoot, 'west.txt'), 'utf8')).trim().split(/\s+/u);
  assert.deepEqual(manifest, westIds);
  const reference = fields.find((f) => f.mapId === '222020100').mobPlan;
  assert.deepEqual(reference.skillPreparationResources, reference.playerStatusResources);
  const maps = new Map(),
    templates = new Map();
  let count = 0;
  for (const mapId of westIds) {
    const { plan } = await build({ gameRoot, mapId });
    assert.deepEqual(plan.excludedPlacements, []);
    count += plan.placements.length;
    const next = { ...reference };
    for (const key of [
      'mapId',
      'worldBounds',
      'boundsSource',
      'mapEnvironment',
      'footholdCollisionPlan',
      'motionConfig',
      'placements',
      'routes',
      'excludedPlacements',
      'placementSourceVersion',
    ])
      next[key] = plan[key];
    delete next.compatibilityStamp;
    next.templates = [];
    for (const t of plan.templates) {
      if (!templates.has(t.templateId)) templates.set(t.templateId, await compileTemplate(read, t));
      next.templates.push(templates.get(t.templateId));
    }
    next.preparedImages = images([
      ...next.skillPreparationResources,
      ...next.templates.flatMap((t) => [
        ...t.auxiliaryResources,
        ...Object.values(t.actions).flatMap((a) => a.frames.map(descriptor)),
      ]),
    ]);
    assert.ok(
      next.preparedImages.length <= 256 &&
        next.preparedImages.reduce((sum, f) => sum + 4 * f.width * f.height, 0) <= 16 * 1024 * 1024,
      mapId,
    );
    maps.set(mapId, next);
  }
  assert.equal(templates.size, 14);
  assert.equal(count, 771);
  const catalog = stamped({
    formatVersion: 1,
    baseSkillStamp: reference.skillContentStamp,
    ordinaryContentStamp: reference.ordinaryContentStamp,
    templates: [...templates.values()]
      .sort((a, b) => a.templateId.localeCompare(b.templateId))
      .map((t) => ({
        templateId: t.templateId,
        bindings: t.skillBindings,
        contentStamp: t.contentStamp,
        ordinaryAttacks: t.ordinaryAttacks,
      })),
  });
  for (const [id, m] of maps)
    maps.set(id, stamped({ ...m, skillContentStamp: catalog.compatibilityStamp }));
  return { maps, catalog };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const base = await readReviewedBaseline();
  const fields = base.content
    .filter((e) => e.namespace === 'struct.AdventureFieldPlan')
    .map((e) => JSON.parse(Buffer.from(e.body, 'base64')));
  const { maps, catalog } = await westernMobs(resolve(process.argv[2]), fields);
  const text =
    '// Generated by scripts/m9/derive-western-mobs.mjs from the reviewed CMS079 corridor.\nexport const westMapStamps = Object.freeze({\n' +
    [...maps].map(([id, m]) => "  '" + id + "': '" + m.compatibilityStamp + "',").join('\n') +
    "\n});\nexport const westCatalogStamp = '" +
    catalog.compatibilityStamp +
    "';\n";
  const target = new URL('../../systems/adventure-map/combat/mob/west-map-stamps.mjs', import.meta.url);
  if (process.argv.includes('--write')) await writeFile(target, text);
  assert.equal((await readFile(target, 'utf8')).replace(/\r\n/gu, '\n'), text);
  console.log({ maps: maps.size, templates: catalog.templates.length, stamp: catalog.compatibilityStamp });
}
