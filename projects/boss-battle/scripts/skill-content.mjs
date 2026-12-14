import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {projectRoot, sha256} from './content.mjs';
import {buildCanonicalAdventureAvatarContent} from '../../world-travel/scripts/pwa/read-adventure-fsdb.mjs';
import {buildPlayerAvatarSubtree} from '../../../src/presentation/components/ms-field/src/avatar-field-projection.mjs';
import {stageParser} from './parser.mjs';
import {extractSkills, verifySkills} from './skill-input.mjs';
import {validateEffectData} from '../../../src/presentation/components/ms-skill-visual/src/validate.mjs';

export const output = resolve(projectRoot, '.work/skill-assets.json');

export function resourceEntry(namespace, key, mime, bytes) {
  return {databasePath: 'adventure', kind: 'resource', namespace, key, mime, encoding: 'base64',
    body: bytes.toString('base64')};
}

function reference(entry, bytes) {
  return {namespace: entry.namespace, key: entry.key, contentVersion: 'sha256:' + sha256(bytes)};
}

// Source clips are independent. No assumption about cast timing, hit order or eligibility.
export async function buildSkillContent(root, evidence, player = {nodeKey: 'player:preview'}) {
  const resources = [], clips = {}, sounds = {};
  for (const [path, {size: [width, height]}] of Object.entries(evidence.images)) {
    const bytes = await readFile(resolve(root, path + '.png'));
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
    const entry = resourceEntry('resource.Skill', 'skill/' + path, 'image/png', bytes);
    resources.push(entry);
    const [id, ...parts] = path.split('/');
    if (parts[0].startsWith('icon')) continue;
    const properties = parts.reduce((node, key) => node[key], evidence.skills[id].data);
    const clipKey = path.slice(0, path.lastIndexOf('/'));
    const clip = clips[clipKey] ??= {sourceFacing: 'left', playback: {mode: 'hold'}, frames: []};
    assert.equal(String(clip.frames.length), parts.at(-1), path);
    const durationMs = Number(properties.delay);
    assert.ok(Number.isSafeInteger(durationMs) && durationMs > 0, path);
    clip.frames.push({durationMs, width, height, origin: properties.origin, resource: reference(entry, bytes)});
  }
  for (const clip of Object.values(clips)) validateEffectData({clip});
  for (const [id, {useSound}] of Object.entries(evidence.skills)) {
    const bytes = await readFile(resolve(root, id, 'Use.mp3'));
    assert.equal(sha256(bytes), useSound.sha256, id);
    const entry = resourceEntry('resource.Sound', 'skill/' + id + '/Use', 'audio/mpeg', bytes);
    resources.push(entry);
    sounds[id] = reference(entry, bytes);
  }
  const {keys, parts, hashes} = JSON.parse(await readFile(resolve(root, 'avatar.json')));
  assert.equal(parts.weapon, evidence.weaponId);
  assert.equal(parts.body, evidence.body);
  const {plan, entries, feedbackPlans} = await buildCanonicalAdventureAvatarContent({
    gameRoot: root, parts: keys, additionalActions: evidence.actions, includeContactFeedback: true,
  });
  const avatar = buildPlayerAvatarSubtree(player, plan, feedbackPlans);
  for (const {kind, namespace, key, mime, bytes} of entries) {
    if (kind === 'resource') resources.push(resourceEntry(namespace, key, mime, bytes));
  }
  return {formatVersion: 1, evidence, clips, sounds, avatar, parts, hashes, resources, locomotion: plan.locomotionActions};
}

export async function buildSkillBundle() {
  const work = resolve(projectRoot, '.work');
  await mkdir(work, {recursive: true});
  const root = await mkdtemp(resolve(work, 'skills-'));
  try {
    const parser = await stageParser(root);
    const evidence = extractSkills(parser, root);
    await verifySkills(evidence);
    const bundle = await buildSkillContent(root, evidence);
    const json = JSON.stringify(bundle);
    await writeFile(output, json);
    return {clips: Object.keys(bundle.clips).length, resources: bundle.resources.length,
      bytes: Buffer.byteLength(json), sha256: sha256(json)};
  } finally {
    await rm(root, {recursive: true, force: true, maxRetries: 4});
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  console.log(await buildSkillBundle());
}
