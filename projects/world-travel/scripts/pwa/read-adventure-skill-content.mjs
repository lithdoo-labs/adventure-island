/**
 * Publish the skill tables and pictures C, X, and V actually display.
 *
 * The groups are the repository files, byte for byte. Pictures are only the
 * frames those three skills use: the morph locomotion and skill actions, plus
 * the Use/Hit/mob clips and both 21-glyph damage families. Morph hit
 * frames are not added by this reader; Avatar feedback has its own closure.
 */
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { contentVersionOf, projectionHash } from "../../../../src/content/identity/hash.mjs";
import { derivePlayerAttackContent, validatePlayerAttackContentPlan, PLAYER_ATTACK_PLAN_NAMESPACE, PLAYER_ATTACK_PLAN_KEY, M85_PLAYER_ATTACK_PLAN_KEY } from "../../systems/adventure-map/combat/player/player-attack-content-plan.mjs";
import { MORPH_ACTIONS } from "../../systems/adventure-map/presentation/combat/skill-presentation.mjs";
import { validateDamageGlyphRows } from "../../systems/adventure-map/presentation/combat/damage-glyph-plan.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const GROUP_MIME = "application/x-ndjson; charset=utf-8";
const PNG_MIME = "image/png";
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEY_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/u;

const GROUPS = Object.freeze([
  Object.freeze({ namespace: "group.effect.DamageGlyph", key: "outgoing.red", dir: "[group]effect.DamageGlyph" }),
  Object.freeze({ namespace: "group.skill.Level", key: "skill.5121004", dir: "[group]skill.Level" }),
  Object.freeze({ namespace: "group.skill.Level", key: "skill.5121005", dir: "[group]skill.Level" }),
  Object.freeze({ namespace: "group.effect.DamageGlyph", key: "incoming.violet", dir: "[group]effect.DamageGlyph" }),
  Object.freeze({ namespace: "group.effect.Frame", key: "basic.Transform", dir: "[group]effect.Frame" }),
  Object.freeze({ namespace: "group.effect.Frame", key: "basic.TransformOnLadder", dir: "[group]effect.Frame" }),
  Object.freeze({ namespace: "group.skill.MorphFrame", key: "morph.1001", dir: "[group]skill.MorphFrame" }),
  Object.freeze({ namespace: "group.skill.Level", key: "skill.5121003", dir: "[group]skill.Level" }),
  Object.freeze({ namespace: "group.skill.VisualFrame", key: "skill.5121005", dir: "[group]skill.VisualFrame" }),
  Object.freeze({ namespace: "group.skill.VisualFrame", key: "skill.5121004", dir: "[group]skill.VisualFrame" }),
]);

function assertKey(key, label) {
  if (typeof key !== "string" || key.length === 0) throw new TypeError(`${label} is empty`);
  for (const segment of key.split("/")) {
    if (!KEY_SEGMENT.test(segment)) throw new TypeError(`${label} segment "${segment}" is not allowed`);
  }
}

function rowsFrom(bytes, label) {
  const text = bytes.toString("utf8");
  if (!text.endsWith("\n")) throw new TypeError(`${label} must end with a newline`);
  return text.slice(0, -1).split("\n").map((line, index) => {
    if (line.length === 0) throw new TypeError(`${label} row ${index} is empty`);
    return JSON.parse(line);
  });
}

function pngSize(bytes, label) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE) || bytes.subarray(12, 16).toString("ascii") !== "IHDR") {
    throw new TypeError(`${label} is not a PNG`);
  }
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function referencedResources(groups) {
  const wanted = new Map();
  for (const group of groups) {
    for (const row of rowsFrom(group.bytes, `${group.namespace}/${group.key}`)) {
      const used = group.namespace === "group.skill.MorphFrame"
        ? MORPH_ACTIONS.includes(row.action)
        : group.namespace === "group.skill.Level"
          ? false
          : group.namespace === "group.effect.Frame" || group.namespace === "group.effect.DamageGlyph" || ["effect", "hit/0", "mob"].includes(row.path);
      if (!used) continue;
      if (typeof row.resource !== "string" || !Number.isInteger(row.width) || !Number.isInteger(row.height)) {
        throw new TypeError(`${group.namespace}/${group.key} has a frame without a resource and size`);
      }
      const library = group.namespace.startsWith("group.effect.") ? "Effect" : "Skill";
      const identity = `${library}/${row.resource}`;
      const previous = wanted.get(identity);
      if (previous && (previous.width !== row.width || previous.height !== row.height)) {
        throw new TypeError(`skill resource ${row.resource} is declared at two sizes`);
      }
      wanted.set(identity, { library, key: row.resource, width: row.width, height: row.height });
    }
  }
  return wanted;
}

async function realDirectory(parentReal, directory, label) {
  const facts = await lstat(directory);
  if (facts.isSymbolicLink() || !facts.isDirectory()) {
    throw new TypeError(`${label} must be a real directory`);
  }
  const directoryReal = await realpath(directory);
  const inside = relative(parentReal, directoryReal);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new TypeError(`${label} resolves outside the game root`);
  }
  return directoryReal;
}

async function readRegularFile(rootReal, lexical, label) {
  const facts = await lstat(lexical).catch(() => null);
  if (facts === null) throw new TypeError(`${label} is missing`);
  if (facts.isSymbolicLink()) throw new TypeError(`${label} is a symlink`);
  if (!facts.isFile()) throw new TypeError(`${label} is not a file`);
  const fileReal = await realpath(lexical);
  const inside = relative(rootReal, fileReal);
  if (inside === "" || inside.startsWith("..") || inside.startsWith("/") || isAbsolute(inside)) {
    throw new TypeError(`${label} resolves outside the skill library`);
  }
  return readFile(lexical);
}

/**
 * @returns {{ entries: ReadonlyArray<object>, sources: ReadonlyArray<string> }}
 */
export async function buildCanonicalAdventureSkillContent({ gameRoot = root, playerAttackFormat = 1 } = {}) {
  const game = resolve(gameRoot);
  const gameReal = await realpath(game);
  const contentDirectory = join(game, "content");
  const fsdbRoot = join(contentDirectory, "[FSDB]adventure");
  await realDirectory(gameReal, contentDirectory, "content");
  const fsdbReal = await realDirectory(gameReal, fsdbRoot, "adventure FSDB");

  const entries = [];
  const sources = [];
  const groups = [];
  for (const group of GROUPS) {
    assertKey(group.key, group.namespace);
    const lexical = join(fsdbRoot, group.dir, `${group.key}.jsonl`);
    const bytes = await readRegularFile(fsdbReal, lexical, `${group.namespace}/${group.key}`);
    if (group.namespace === "group.effect.DamageGlyph") validateDamageGlyphRows(rowsFrom(bytes, group.key), group.key === "outgoing.red" ? "NoRed" : "NoViolet");
    const entry = Object.freeze({
      kind: "group",
      namespace: group.namespace,
      key: group.key,
      mime: GROUP_MIME,
      bytes,
    });
    groups.push(entry);
    entries.push(entry);
    sources.push(relative(game, lexical).replaceAll("\\", "/"));
  }

  for (const [, size] of [...referencedResources(groups).entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) {
    const { key, library } = size;
    const namespace = `resource.${library}`;
    assertKey(key, namespace);
    const segments = key.split("/");
    const lexical = join(fsdbRoot, `[resource]${library}`, ...segments.slice(0, -1), `${segments.at(-1)}.png`);
    const bytes = await readRegularFile(fsdbReal, lexical, `${namespace}/${key}`);
    const [width, height] = pngSize(bytes, `${namespace}/${key}`);
    if (width !== size.width || height !== size.height) {
      throw new TypeError(`${namespace}/${key} is ${width}x${height}, but the frame declares ${size.width}x${size.height}`);
    }
    entries.push(Object.freeze({
      kind: "resource",
      namespace,
      key,
      mime: PNG_MIME,
      bytes,
    }));
    sources.push(relative(game, lexical).replaceAll("\\", "/"));
  }

  const levels = {}, visuals = {}, sourceVersions = {};
  for (const skillId of ["5121004", "5121005"]) {
    const level = groups.find(g => g.namespace === "group.skill.Level" && g.key === `skill.${skillId}`);
    const visual = groups.find(g => g.namespace === "group.skill.VisualFrame" && g.key === `skill.${skillId}`);
    levels[skillId] = rowsFrom(level.bytes, level.key); visuals[skillId] = rowsFrom(visual.bytes, visual.key);
    sourceVersions[skillId] = { level: contentVersionOf(level.bytes), visual: contentVersionOf(visual.bytes) };
  }
  const images = new Map(entries.filter(e => e.kind === "resource").map(e => {
    const [width, height] = pngSize(e.bytes, e.key);
    return [`${e.namespace}/${e.key}`, { width, height, contentVersion: contentVersionOf(e.bytes) }];
  }));
  const glyphGroup = groups.find(g => g.key === "outgoing.red");
  const payload = derivePlayerAttackContent({ levels, visuals, sourceVersions, formatVersion: playerAttackFormat,
    glyphRows: rowsFrom(glyphGroup.bytes, glyphGroup.key), glyphSourceVersion: contentVersionOf(glyphGroup.bytes),
    resourceFor: (key, namespace) => images.get(`${namespace}/${key}`) });
  const plan = validatePlayerAttackContentPlan({ ...payload, compatibilityStamp: projectionHash(payload) });
  entries.push(Object.freeze({ kind: "record", namespace: PLAYER_ATTACK_PLAN_NAMESPACE, key: playerAttackFormat === 2 ? M85_PLAYER_ATTACK_PLAN_KEY : PLAYER_ATTACK_PLAN_KEY,
    mime: "application/json; charset=utf-8", bytes: Buffer.from(JSON.stringify(plan), "utf8") }));

  entries.sort((left, right) => (left.kind < right.kind ? -1 : left.kind > right.kind ? 1
    : left.namespace < right.namespace ? -1 : left.namespace > right.namespace ? 1
      : left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  return Object.freeze({
    entries: Object.freeze(entries),
    sources: Object.freeze(sources),
  });
}
