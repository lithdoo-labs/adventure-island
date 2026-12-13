/** Explicit M8.5 build entry. Does not change the shipping PWA/main-loop selection. */
import { lstat, readFile, realpath, readdir } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentVersionOf } from '../../../../src/content/identity/hash.mjs';
import { ORDINARY_SOURCE_VERSIONS, ORDINARY_ADOPTION } from '../../systems/adventure-map/content-build/mob-ordinary-attack-adoption.mjs';
import { assertOrdinarySourceBytes, buildMobOrdinaryAttackPlan, assertMobOrdinaryAttackPlanHash } from '../../systems/adventure-map/content-build/mob-ordinary-attack-plan-build.mjs';
import { MOB_ORDINARY_PLAN_KEY, MOB_ORDINARY_PLAN_NAMESPACE } from '../../systems/adventure-map/combat/mob/mob-ordinary-attack-plan.mjs';
import { requireMob } from '../../systems/adventure-map/combat/mob/mob-contract.mjs';
import { reviewedBytes } from '../source-build/reviewed.mjs';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
const rows = bytes => bytes.toString('utf8').trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const identity = entry => `${entry.kind}\0${entry.namespace}\0${entry.key}`;
/**
 * Restore the reviewed LF/CRLF bytes when reading a checked-out text source
 * file from disk (Git stores LF while some reviewed pins were hashed as CRLF).
 * Real content differences and any PNG difference still reject as unreviewed.
 */
export function readReviewedOrdinarySourceBytes(path, bytes) {
  const expected = ORDINARY_SOURCE_VERSIONS[path];
  requireMob(expected !== undefined, `unreviewed ordinary source bytes: ${path}`);
  if (contentVersionOf(bytes) === expected) return bytes;
  if (!path.endsWith('.png')) {
    try { return reviewedBytes(bytes, expected, path); } catch {}
  }
  assertOrdinarySourceBytes(path, bytes);
  return bytes;
}
export function ordinaryPublishedBodyBytes(record, bytes) {
  const names = record.actions;
  const admitted = new Set([...(names.includes('fly') ? ['fly'] : names.includes('move') ? ['stand', 'move'] : ['stand']),
    'hit1', 'die1', ...ORDINARY_ADOPTION.actions.filter(a => a.templateId === record.mobId).map(a => a.action)]);
  return Buffer.from(bytes.toString('utf8').split('\n').filter(line => line && admitted.has(JSON.parse(line).action)).join('\n') + '\n', 'utf8');
}
export function ordinaryEntryIdentity(path) {
  const match = /^\[(struct|group|resource)\]([^/]+)\/(.+)\.(json|jsonl|png)$/u.exec(path);
  requireMob(match, 'invalid ordinary source filename');
  const [, kind, table, key, extension] = match;
  return { kind: kind === 'struct' ? 'record' : kind, namespace: `${kind}.${table}`, key,
    mime: extension === 'png' ? 'image/png' : extension === 'jsonl' ? 'application/x-ndjson; charset=utf-8' : 'application/json; charset=utf-8' };
}

export function compileMobOrdinaryEntries(entries) {
  const byKey = new Map();
  for (const entry of entries) {
    const key = identity(entry), prior = byKey.get(key);
    requireMob(!prior, `duplicate published Content identity: ${entry.namespace}/${entry.key}`);
    byKey.set(key, entry);
  }
  const sourceVersions = {}, sourceBytes = new Map(), resources = new Map();
  for (const path of Object.keys(ORDINARY_SOURCE_VERSIONS)) {
    const ref = ordinaryEntryIdentity(path), entry = byKey.get(identity(ref));
    requireMob(entry, `missing ordinary source entry: ${path}`);
    requireMob(entry.mime === ref.mime, 'ordinary source MIME mismatch');
    const bytes = entry.bytes ?? Buffer.from(entry.body, 'base64');
    assertOrdinarySourceBytes(path, bytes, { published: true });
    const version = contentVersionOf(bytes);
    if (entry.contentVersion !== undefined) requireMob(entry.contentVersion === version, 'ordinary source version mismatch');
    sourceVersions[path] = version; sourceBytes.set(path, bytes);
    if (entry.kind === 'resource') {
      requireMob(bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
        && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR', 'invalid ordinary source PNG');
      resources.set(ref.key, { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), contentVersion: version });
    }
  }
  for (const entry of entries) {
    requireMob(!/MobSkill/iu.test(`${entry.namespace}/${entry.key}`), 'MobSkill is outside M8.5');
    if (['struct.mob.Mob', 'group.mob.ActionFrame', 'group.mob.Attack', 'group.mob.AttackVisualFrame', 'resource.Mob'].includes(entry.namespace)) {
      const [kind, ...name] = entry.namespace.split('.'), table = name.join('.');
      const path = `[${kind}]${table}/${entry.key}.${kind === 'struct' ? 'json' : kind === 'group' ? 'jsonl' : 'png'}`;
      requireMob(Object.hasOwn(ORDINARY_SOURCE_VERSIONS, path), 'unreviewed ordinary source entry');
    }
  }
  const ids = [...new Set([...ORDINARY_ADOPTION.actions.map(a => a.templateId), ...ORDINARY_ADOPTION.noOrdinaryAttackTemplates])].sort();
  const templateSources = ids.map(id => ({
    record: JSON.parse(sourceBytes.get(`[struct]mob.Mob/mob.${id}.json`)),
    frames: rows(sourceBytes.get(`[group]mob.ActionFrame/mob.${id}.jsonl`)),
    definitions: sourceBytes.has(`[group]mob.Attack/mob.${id}.jsonl`) ? rows(sourceBytes.get(`[group]mob.Attack/mob.${id}.jsonl`)) : [],
    visuals: sourceBytes.has(`[group]mob.AttackVisualFrame/mob.${id}.jsonl`) ? rows(sourceBytes.get(`[group]mob.AttackVisualFrame/mob.${id}.jsonl`)) : [],
  }));
  const plan = buildMobOrdinaryAttackPlan({ templateSources, resources, sourceVersions });
  return { plan, templateSources, resources };
}

/** Recompile from final serialized Content bytes, including PNGs, without consulting the FSDB. */
export function assertPublishedMobOrdinaryAttackContent(entries) {
  const result = compileMobOrdinaryEntries(entries);
  const records = entries.filter(e => e.namespace === MOB_ORDINARY_PLAN_NAMESPACE && e.key === MOB_ORDINARY_PLAN_KEY && e.kind === 'record');
  requireMob(records.length === 1, 'missing/duplicate ordinary content plan');
  const entry = records[0], bytes = entry.bytes ?? Buffer.from(entry.body, 'base64');
  if (entry.contentVersion !== undefined) requireMob(entry.contentVersion === contentVersionOf(bytes), 'ordinary plan Content version mismatch');
  const actual = JSON.parse(bytes); assertMobOrdinaryAttackPlanHash(actual);
  requireMob(actual.compatibilityStamp === result.plan.compatibilityStamp, 'published ordinary plan differs from final source bytes');
  return result;
}

export async function buildCanonicalMobOrdinaryAttackContent({ gameRoot = defaultRoot } = {}) {
  const root = await realpath(join(resolve(gameRoot), 'content', '[FSDB]adventure'));
  for (const table of ['[group]mob.Attack', '[group]mob.AttackVisualFrame']) {
    const actual = (await readdir(join(root, table))).filter(name => name.endsWith('.jsonl')).sort();
    const expected = Object.keys(ORDINARY_SOURCE_VERSIONS).filter(path => path.startsWith(`${table}/`)).map(path => path.slice(table.length + 1)).sort();
    requireMob(JSON.stringify(actual) === JSON.stringify(expected), 'unreviewed ordinary source group population');
  }
  const paths = Object.keys(ORDINARY_SOURCE_VERSIONS), entries = [];
  // Bounded file-read concurrency; this invocation owns the source snapshot, no persistent global cache.
  for (let start = 0; start < paths.length; start += 32) {
    entries.push(...await Promise.all(paths.slice(start, start + 32).map(async path => {
      const lexical = join(root, path), actual = await realpath(lexical), inside = relative(root, actual), facts = await lstat(lexical);
      requireMob(inside && !isAbsolute(inside) && inside !== '..' && !inside.startsWith(`..${sep}`)
        && facts.isFile() && !facts.isSymbolicLink(), 'ordinary source must be a contained regular file');
      let bytes = readReviewedOrdinarySourceBytes(path, await readFile(actual));
      assertOrdinarySourceBytes(path, bytes);
      if (path.startsWith('[group]mob.ActionFrame/')) {
        const id = /mob\.([0-9]{7})\.jsonl$/u.exec(path)[1];
        const record = JSON.parse(await readFile(join(root, `[struct]mob.Mob/mob.${id}.json`)));
        bytes = ordinaryPublishedBodyBytes(record, bytes);
      }
      return { ...ordinaryEntryIdentity(path), bytes };
    })));
  }
  const derived = compileMobOrdinaryEntries(entries);
  entries.push({ kind: 'record', namespace: MOB_ORDINARY_PLAN_NAMESPACE, key: MOB_ORDINARY_PLAN_KEY,
    mime: 'application/json; charset=utf-8', bytes: Buffer.from(JSON.stringify(derived.plan), 'utf8') });
  entries.sort((a, b) => identity(a) < identity(b) ? -1 : identity(a) > identity(b) ? 1 : 0);
  return { ...derived, entries, sources: paths.map(path => `content/[FSDB]adventure/${path}`).sort() };
}
