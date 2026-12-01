/** Node-only M8.1 FSDB -> render-ready, map-local Mob content closure. */
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { mobSortKey } from "../../components/ms-map-adapter/src/depth.mjs";
import { validateMobPlan } from "../../systems/adventure-map/mob-plan-model.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const stamp = (bytes) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
const freeze = (value) => Object.freeze(value);

async function readJson(path) {
  return JSON.parse((await readFile(path)).toString("utf8"));
}

async function readJsonLines(path) {
  const text = (await readFile(path)).toString("utf8");
  return text.split(/\r?\n/u).filter(Boolean).map((line) => JSON.parse(line));
}

async function assertFsdb(gameRoot) {
  const game = resolve(gameRoot);
  const fsdb = join(game, "content", "[FSDB]adventure");
  const facts = await lstat(fsdb);
  if (!facts.isDirectory() || facts.isSymbolicLink()) throw new TypeError("Mob FSDB root must be a real directory");
  const fsdbReal = await realpath(fsdb);
  if (relative(await realpath(game), fsdbReal).startsWith("..")) throw new TypeError("Mob FSDB escapes game root");
  return { game, fsdb };
}

function bodyRect(row) {
  if (row.bodyRectStatus !== "source") return null;
  const lt = row.properties?.lt;
  const rb = row.properties?.rb;
  if (!Array.isArray(lt) || !Array.isArray(rb) || lt.length !== 2 || rb.length !== 2) return null;
  return freeze({ left: Number(lt[0]), top: Number(lt[1]), right: Number(rb[0]), bottom: Number(rb[1]) });
}

function chooseDefaultAction(actions) {
  for (const name of ["stand", "move", "fly", "jump"]) if (actions[name]) return name;
  return Object.keys(actions).sort()[0];
}

function optionalBoolean(info, key) {
  return Object.hasOwn(info, key) ? Number(info[key]) === 1 : null;
}

function sourceMovement(info) {
  if (Number.isFinite(Number(info.flySpeed)) && info.flySpeed !== null) {
    return { movementClass: "flying", movementSpeed: Number(info.flySpeed) };
  }
  if (Number.isFinite(Number(info.speed)) && info.speed !== null) {
    return { movementClass: "grounded", movementSpeed: Number(info.speed) };
  }
  return { movementClass: "unsupported", movementSpeed: null };
}

async function loadTemplate(fsdb, mobId, entries, sources) {
  const recordPath = join(fsdb, "[struct]mob.Mob", `mob.${mobId}.json`);
  const actionPath = join(fsdb, "[group]mob.ActionFrame", `mob.${mobId}.jsonl`);
  const record = await readJson(recordPath);
  const rows = await readJsonLines(actionPath);
  const assets = new Map();
  for (const row of rows) {
    const resourcePath = join(fsdb, "[resource]Mob", `${row.resource}.png`);
    const bytes = await readFile(resourcePath);
    if (!bytes.subarray(0, 8).equals(PNG)) throw new TypeError(`Mob resource ${row.resource} is not PNG`);
    const previous = assets.get(row.resource);
    if (previous && !previous.equals(bytes)) throw new TypeError(`Mob resource ${row.resource} has contradictory bytes`);
    assets.set(row.resource, bytes);
    sources.push(relative(resolve(fsdb, "..", ".."), resourcePath).replaceAll("\\", "/"));
  }
  // The pinned PWA installer accepts at most 4096 Content entries. M8.1 has
  // 1819 individual source PNGs, so publication groups the byte-identical
  // source closure into one deterministic JSON pack per Mob template. This
  // is a transport transform only: every frame retains its original member
  // key, dimensions, geometry and bytes.
  const packKey = `mob/${mobId}`;
  const packBytes = Buffer.from(`${JSON.stringify({
    formatVersion: 1,
    mobId,
    members: [...assets].sort(([left], [right]) => left.localeCompare(right, "en"))
      .map(([key, bytes]) => ({ key, body: bytes.toString("base64") })),
  })}\n`, "utf8");
  const packVersion = stamp(packBytes);
  entries.push(freeze({ kind: "resource", namespace: "resource.MobPack", key: packKey, mime: "application/json; charset=utf-8", bytes: packBytes }));
  const actions = {};
  for (const row of rows) {
    const props = row.properties ?? {};
    const frame = freeze({
      frame: String(row.frame),
      width: Number(row.width),
      height: Number(row.height),
      origin: freeze(Array.isArray(props.origin) ? [Number(props.origin[0]), Number(props.origin[1])] : [0, Number(row.height)]),
      delayMs: Number.isInteger(props.delay) && props.delay > 0 ? props.delay : null,
      bodyRect: bodyRect(row),
      resourceMember: row.resource,
      resource: freeze({ namespace: "resource.MobPack", key: packKey, contentVersion: packVersion }),
    });
    (actions[row.action] ??= []).push(frame);
  }
  for (const frames of Object.values(actions)) frames.sort((a, b) => Number(a.frame) - Number(b.frame));
  const frozenActions = {};
  for (const [name, frames] of Object.entries(actions)) frozenActions[name] = freeze(frames);
  const completeActions = new Set(Object.entries(frozenActions)
    .filter(([, frames]) => frames.every((frame) => frame.delayMs !== null))
    .map(([name]) => name));
  const defaultAction = chooseDefaultAction(frozenActions);
  const info = record.info ?? {};
  const movement = sourceMovement(info);
  sources.push(relative(resolve(fsdb, "..", ".."), recordPath).replaceAll("\\", "/"));
  sources.push(relative(resolve(fsdb, "..", ".."), actionPath).replaceAll("\\", "/"));
  return freeze({
    mobId,
    name: String(record.name ?? mobId),
    pushed: Number(info.pushed),
    bodyAttack: optionalBoolean(info, "bodyAttack"),
    boss: optionalBoolean(info, "boss"),
    noFlip: optionalBoolean(info, "noFlip"),
    invincible: optionalBoolean(info, "invincible"),
    notAttack: optionalBoolean(info, "notAttack"),
    skillRestrictionStatus: Object.hasOwn(info, "skill")
      ? (info.skill === null ? "unsupported-null" : "source-value")
      : "source-absent",
    movementClass: movement.movementClass,
    movementSpeed: movement.movementSpeed,
    defaultAction,
    timingCompleteActions: freeze([...completeActions].sort()),
    actions: freeze(frozenActions),
  });
}

function footholdById(plan) {
  return new Map((plan?.footholdCollisionPlan?.segments ?? []).map((segment) => [Number(segment.id), segment]));
}

export async function buildCanonicalAdventureMobContent({ gameRoot = root, fieldPlans = [] } = {}) {
  const { fsdb } = await assertFsdb(gameRoot);
  const placementDir = join(fsdb, "[group]mob.Placement");
  const placementFiles = (await readdir(placementDir)).filter((name) => /^map\.\d+\.jsonl$/u.test(name)).sort();
  const rawByMap = new Map();
  const mobIds = new Set();
  const sources = [];
  for (const name of placementFiles) {
    const mapId = name.slice(4, -6);
    const path = join(placementDir, name);
    const rows = await readJsonLines(path);
    rawByMap.set(mapId, rows);
    for (const row of rows) mobIds.add(String(row.id));
    sources.push(relative(resolve(fsdb, "..", ".."), path).replaceAll("\\", "/"));
  }
  const entries = [];
  const templates = new Map();
  for (const mobId of [...mobIds].sort()) {
    templates.set(mobId, await loadTemplate(fsdb, mobId, entries, sources));
  }
  const plans = new Map();
  const fieldByMap = new Map(fieldPlans.map((plan) => [plan.mapId, plan]));
  for (const [mapId, rows] of rawByMap) {
    // A partial caller may request one canonical map. Do not fabricate
    // foothold-derived layer/platform facts for every other map; only the
    // supplied FieldPlan set has enough source context to build MobPlans.
    if (!fieldByMap.has(mapId)) continue;
    const fields = footholdById(fieldByMap.get(mapId));
    const used = new Set();
    const placements = rows.map((row) => {
      const mobId = String(row.id);
      used.add(mobId);
      const foothold = fields.get(Number(row.fh));
      if (!foothold) {
        throw new TypeError(`Mob placement map ${mapId} sourceIndex ${row.sourceIndex} has unknown foothold ${row.fh}`);
      }
      const layer = Number(foothold.layer);
      const platform = Number(foothold.platform);
      if (!Number.isFinite(Number(row.rx0)) || !Number.isFinite(Number(row.rx1))) {
        throw new TypeError(`Mob placement map ${mapId} sourceIndex ${row.sourceIndex} has no authored patrol bounds`);
      }
      return freeze({
        placementId: `mob:map${mapId}:${row.sourceIndex}`,
        sourceIndex: Number(row.sourceIndex),
        mobId,
        x: Number(row.x),
        y: Number(row.y),
        rx0: Number(row.rx0),
        rx1: Number(row.rx1),
        footholdId: Number(row.fh),
        layer,
        platform,
        foothold: freeze({
          id: Number(foothold.id),
          layer,
          platform,
          x1: Number(foothold.x1),
          y1: Number(foothold.y1),
          x2: Number(foothold.x2),
          y2: Number(foothold.y2),
        }),
        sortKey: mobSortKey(layer, platform),
        facing: Number(row.f ?? 0) === 1 ? "left" : "right",
        hidden: Number(row.hide ?? 0) === 1,
        hiddenSourceStatus: Object.hasOwn(row, "hide") ? "source-value" : "source-absent",
      });
    });
    const plan = freeze({
      formatVersion: 1,
      mapId,
      templates: freeze([...used].sort().map((id) => templates.get(id))),
      placements: freeze(placements),
    });
    plans.set(mapId, validateMobPlan(plan, mapId));
  }
  return freeze({
    plans,
    entries: freeze(entries),
    sources: freeze([...new Set(sources)].sort()),
  });
}

export async function buildCanonicalAdventureMobMapPlan({ gameRoot = root, fieldPlan, mapId } = {}) {
  const built = await buildCanonicalAdventureMobContent({ gameRoot, fieldPlans: fieldPlan ? [fieldPlan] : [] });
  return built.plans.get(String(mapId)) ?? freeze({ formatVersion: 1, mapId: String(mapId), templates: freeze([]), placements: freeze([]) });
}
