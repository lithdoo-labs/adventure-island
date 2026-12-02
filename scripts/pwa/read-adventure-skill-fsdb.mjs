/** Read-only FSDB adapter for the M8.1 morph/effect presentation closure. */
import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { validateSkillPresentationPlan } from "../../components/ms-skill-visual/src/validate.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const RECORD_MIME = "application/json; charset=utf-8";
const PNG_MIME = "image/png";
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/u;

export const SKILL_PRESENTATION_PLAN_NAMESPACE = "struct.AdventureSkillPresentationPlan";
export const SKILL_PRESENTATION_PLAN_KEY = "bootstrap";
export const MORPH_ACTIONS = Object.freeze([
  "stand", "walk", "jump", "prone", "fly", "sit", "ladder", "rope", "dragonstrike", "demolition",
]);

const sha256 = (bytes) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

function compareEntries(left, right) {
  for (const key of ["kind", "namespace", "key"]) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  return 0;
}

function rows(bytes, label) {
  const lines = bytes.toString("utf8").split(/\r?\n/u);
  if (lines.at(-1) === "") lines.pop();
  return lines.map((line, index) => {
    if (line.trim().length === 0) throw new TypeError(`${label} row ${index + 1} is empty`);
    let value;
    try { value = JSON.parse(line); } catch (cause) {
      throw new TypeError(`${label} row ${index + 1} is invalid JSON (${cause.message})`);
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new TypeError(`${label} row ${index + 1} must be an object`);
    }
    return value;
  });
}

function orderedFrames(input, selector, label) {
  const selected = input.filter(selector);
  if (selected.length === 0) throw new TypeError(`${label} has no frames`);
  selected.sort((left, right) => Number(left.frame) - Number(right.frame));
  selected.forEach((item, index) => {
    if (String(item.frame) !== String(index)) throw new TypeError(`${label} frame sequence is not dense at ${index}`);
  });
  return selected;
}

function playbackFor(action) {
  return ["stand", "walk", "prone", "fly", "sit", "ladder", "rope"].includes(action) ? "loop" : "hold";
}

export async function buildCanonicalAdventureSkillPresentationContent({ gameRoot = root } = {}) {
  const game = resolve(gameRoot);
  const gameReal = await realpath(game);
  const contentRoot = join(game, "content");
  const fsdbRoot = join(contentRoot, "[FSDB]adventure");
  for (const directory of [contentRoot, fsdbRoot]) {
    const facts = await lstat(directory);
    if (!facts.isDirectory() || facts.isSymbolicLink()) throw new TypeError(`${relative(game, directory)} must be a real directory`);
    const resolved = await realpath(directory);
    const inside = relative(gameReal, resolved);
    if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
      throw new TypeError(`${relative(game, directory)} resolves outside the game root`);
    }
  }
  const fsdbReal = await realpath(fsdbRoot);
  const sources = [];
  const sourceVersions = [];

  const safeRead = async (segments, label) => {
    const lexical = join(fsdbRoot, ...segments);
    const facts = await lstat(lexical).catch(() => null);
    if (!facts?.isFile() || facts.isSymbolicLink()) throw new TypeError(`${label} must be a real file`);
    const resolved = await realpath(lexical);
    const inside = relative(fsdbReal, resolved);
    if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
      throw new TypeError(`${label} resolves outside the FSDB root`);
    }
    const bytes = await readFile(lexical);
    sources.push(relative(game, lexical).replaceAll("\\", "/"));
    sourceVersions.push(`${segments.join("/")}\0${sha256(bytes)}`);
    return bytes;
  };

  const readRecord = async (table, key) => {
    const bytes = await safeRead([`[struct]${table}`, `${key}.json`], `${table}/${key}`);
    let value;
    try { value = JSON.parse(bytes.toString("utf8")); } catch (cause) {
      throw new TypeError(`${table}/${key} is invalid JSON (${cause.message})`);
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${table}/${key} must be an object`);
    return value;
  };

  const morphRecord = await readRecord("skill.Morph", "morph.1001");
  const skill1001 = await readRecord("skill.Skill", "skill.5121001");
  const skill1004 = await readRecord("skill.Skill", "skill.5121004");
  if (morphRecord.morphId !== "1001" || MORPH_ACTIONS.some((action) => !morphRecord.actions?.includes(action))) {
    throw new TypeError("morph.1001 does not declare the required action closure");
  }
  if (skill1001.skillId !== "5121001" || !skill1001.actions?.includes("dragonstrike")) {
    throw new TypeError("skill.5121001 does not declare dragonstrike");
  }
  if (skill1004.skillId !== "5121004" || !skill1004.actions?.includes("demolition")
    || !skill1004.requirements?.some((item) => item.skillId === "5121003" && item.level >= 1)) {
    throw new TypeError("skill.5121004 does not declare demolition and its form requirement");
  }

  const morphBytes = await safeRead(["[group]skill.MorphFrame", "morph.1001.jsonl"], "skill.MorphFrame/morph.1001");
  const visual1001Bytes = await safeRead(["[group]skill.VisualFrame", "skill.5121001.jsonl"], "skill.VisualFrame/skill.5121001");
  const visual1004Bytes = await safeRead(["[group]skill.VisualFrame", "skill.5121004.jsonl"], "skill.VisualFrame/skill.5121004");
  const morphRows = rows(morphBytes, "skill.MorphFrame/morph.1001");
  const visualRows = new Map([
    ["5121001", rows(visual1001Bytes, "skill.VisualFrame/skill.5121001")],
    ["5121004", rows(visual1004Bytes, "skill.VisualFrame/skill.5121004")],
  ]);

  const entries = [];
  const resourceVersions = new Map();
  const frameFrom = async (row, label) => {
    const resourceKey = row.resource;
    if (typeof resourceKey !== "string" || !KEY.test(resourceKey) || resourceKey.includes("..")) {
      throw new TypeError(`${label}.resource is invalid`);
    }
    let contentVersion = resourceVersions.get(resourceKey);
    if (contentVersion === undefined) {
      const bytes = await safeRead(["[resource]Skill", ...resourceKey.split("/").slice(0, -1), `${resourceKey.split("/").at(-1)}.png`], `resource.Skill/${resourceKey}`);
      if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) throw new TypeError(`resource.Skill/${resourceKey} is not a PNG`);
      contentVersion = sha256(bytes);
      resourceVersions.set(resourceKey, contentVersion);
      entries.push(Object.freeze({ kind: "resource", namespace: "resource.Skill", key: resourceKey, mime: PNG_MIME, bytes }));
    }
    const origin = row.properties?.origin;
    if (!Array.isArray(origin) || origin.length !== 2 || origin.some((part) => !Number.isInteger(part))) {
      throw new TypeError(`${label}.origin is invalid`);
    }
    return Object.freeze({
      durationMs: row.properties?.delay,
      width: row.width,
      height: row.height,
      origin: Object.freeze([...origin]),
      resource: Object.freeze({ namespace: "resource.Skill", key: resourceKey, contentVersion }),
    });
  };

  const actions = {};
  for (const action of MORPH_ACTIONS) {
    const selected = orderedFrames(morphRows, (row) => row.action === action, `morph.1001/${action}`);
    const frames = [];
    for (const [index, row] of selected.entries()) frames.push(await frameFrom(row, `morph.1001/${action}/${index}`));
    actions[action] = Object.freeze({
      sourceFacing: "left",
      playback: Object.freeze({ mode: playbackFor(action) }),
      frames: Object.freeze(frames),
    });
  }

  const effect = async (skillId) => {
    const selected = orderedFrames(visualRows.get(skillId), (row) => row.path === "effect", `skill.${skillId}/effect`);
    const frames = [];
    for (const [index, row] of selected.entries()) frames.push(await frameFrom(row, `skill.${skillId}/effect/${index}`));
    return Object.freeze({ sourceFacing: "left", playback: Object.freeze({ mode: "hold" }), frames: Object.freeze(frames) });
  };
  const effect1001 = await effect("5121001");
  const effect1004 = await effect("5121004");
  const contentHash = sha256(Buffer.from([...sourceVersions].sort().join("\n"), "utf8"));
  const plan = Object.freeze({
    schemaVersion: 1,
    contentHash,
    form: Object.freeze({ skillId: "5121003", morphId: "1001", body: Object.freeze({ actions: Object.freeze(actions) }) }),
    skills: Object.freeze({
      "5121001": Object.freeze({
        bodyAction: "dragonstrike",
        effect: Object.freeze({ branch: "effect", follow: "player", paintRelation: "before-player", clip: effect1001 }),
      }),
      "5121004": Object.freeze({
        requiresForm: "1001",
        bodyAction: "demolition",
        effect: Object.freeze({ branch: "effect", follow: "player", paintRelation: "after-player", clip: effect1004 }),
      }),
    }),
  });
  validateSkillPresentationPlan(plan);
  entries.push(Object.freeze({
    kind: "record",
    namespace: SKILL_PRESENTATION_PLAN_NAMESPACE,
    key: SKILL_PRESENTATION_PLAN_KEY,
    mime: RECORD_MIME,
    bytes: Buffer.from(`${JSON.stringify(plan)}\n`, "utf8"),
  }));
  entries.sort(compareEntries);
  return Object.freeze({ entries: Object.freeze(entries), plan, sources: Object.freeze([...new Set(sources)].sort()) });
}
