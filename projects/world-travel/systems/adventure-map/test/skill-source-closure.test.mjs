import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, resolve } from "node:path";
import { listFsdbEntries, openFsdb, openFsdbObject } from "../../../../../frameworks/loom-realm/packages/fsdb/dist/index.js";

const root = resolve(fileURLToPath(new URL("../../../content/[FSDB]adventure/", import.meta.url)));
const manifest = JSON.parse(readFileSync(
  new URL("../../../research/result/m8/skill-import-manifest-snatch.json", import.meta.url), "utf8",
));
const tables = [
  "[struct]skill.Skill",
  "[group]skill.Level",
  "[group]skill.VisualNode",
  "[group]skill.VisualFrame",
  "[struct]skill.Morph",
  "[group]skill.MorphFrame",
  "[resource]Skill",
  "[group]effect.Frame",
  "[resource]Effect",
];
const contactManifest = JSON.parse(readFileSync(new URL("../../../design/references/M8.3-CONTENT-PLAN-VALIDATION.json", import.meta.url), "utf8"));
const expectedLevels = { "5121001": 30, "5121003": 20, "5121004": 30, "5121005": 30 };
const expectedVisualNodes = { "5121001": 9, "5121003": 0, "5121004": 3, "5121005": 3 };
const expectedVisualFrames = { "5121001": 107, "5121003": 0, "5121004": 27, "5121005": 16 };

function rows(file) {
  const text = readFileSync(file, "utf8");
  assert.ok(text.endsWith("\n"), `${file} must have one terminal newline`);
  const lines = text.slice(0, -1).split("\n");
  assert.ok(lines.every((line) => line.trim().length > 0), `${file} contains an empty row`);
  return lines.map(JSON.parse);
}

function allFiles(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    assert.ok(!entry.isSymbolicLink(), `skill content symlink: ${path}`);
    return entry.isDirectory() ? allFiles(path) : [path];
  });
}

function contentDigest() {
  const hash = createHash("sha256");
  const files = tables.flatMap((table) => allFiles(join(root, table)))
    .map((path) => ({ path, key: relative(root, path).replaceAll("\\", "/") }))
    // NoRed is a separately pinned M8.4 addition, checked by player-attack-content.test.mjs.
    .filter(({ key }) => !/^\[resource\]Effect\/basic\/NoRed[01]\//u.test(key))
    .sort((left, right) => Buffer.from(left.key).compare(Buffer.from(right.key)));
  for (const { path, key } of files) {
    hash.update(key, "utf8");
    hash.update(Buffer.from([0]));
    const bytes = path.endsWith(".png") ? readFileSync(path) : Buffer.from(readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
    hash.update(createHash("sha256").update(bytes).digest());
  }
  return hash.digest("hex");
}

function pngDimensions(file) {
  const bytes = readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG: ${file}`);
  assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR", `missing PNG IHDR: ${file}`);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test("published CMS079 M8.1 skill source tables close over every converted text, visual, Morph frame, and PNG", () => {
  assert.deepEqual({
    skills: manifest.skills,
    levels: manifest.levels,
    strings: manifest.strings,
    skillCanvases: manifest.skillCanvases,
    visualNodes: manifest.visualNodes,
    visualFrames: manifest.visualFrames,
    morphs: manifest.morphs,
    morphActions: manifest.morphActions,
    morphFrames: manifest.morphFrames,
    uolFrames: manifest.uolFrames,
    missingMorphBounds: manifest.missingMorphBounds,
    resources: manifest.resources,
  }, {
    skills: 4, levels: 110, strings: 118, skillCanvases: 162,
    visualNodes: 15, visualFrames: 150, morphs: 1, morphActions: 33,
    morphFrames: 239, uolFrames: 9, missingMorphBounds: 3, resources: 406,
  });

  for (const table of tables.filter((name) => !name.startsWith("[resource]"))) {
    const schema = JSON.parse(readFileSync(join(root, table, ".info.meta"), "utf8"));
    assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.equal(schema.type, "object");
    assert.equal(schema.additionalProperties, false, `${table} must reject unknown row fields`);
    assert.ok(Array.isArray(schema.required) && schema.required.length > 0);
  }

  const resources = new Map();
  let levelCount = 0;
  let stringCount = 0;
  let visualNodeCount = 0;
  let visualFrameCount = 0;
  for (const skillId of Object.keys(expectedLevels)) {
    const skill = JSON.parse(readFileSync(
      join(root, "[struct]skill.Skill", `skill.${skillId}.json`), "utf8",
    ));
    assert.equal(skill.skillId, skillId);
    assert.ok(skill.name.length > 0 && !skill.name.includes("\ufffd"));
    assert.ok(!skill.description.includes("\ufffd"));
    stringCount += 2;
    assert.deepEqual(Object.keys(skill.icons), ["icon", "iconMouseOver", "iconDisabled"]);
    for (const icon of Object.values(skill.icons)) {
      resources.set(icon.resource, [icon.width, icon.height]);
      assert.deepEqual(icon.properties.origin, [0, 32]);
      assert.equal(icon.properties.z, 0);
    }

    const levels = rows(join(root, "[group]skill.Level", `skill.${skillId}.jsonl`));
    assert.equal(levels.length, expectedLevels[skillId]);
    assert.deepEqual(levels.map((row) => row.level),
      Array.from({ length: expectedLevels[skillId] }, (_, index) => index + 1));
    assert.ok(levels.every((row) => row.properties.hs === `h${row.level}`));
    assert.ok(levels.every((row) => !row.text.includes("\ufffd")));
    levelCount += levels.length;
    stringCount += levels.length;

    const nodeFile = join(root, "[group]skill.VisualNode", `skill.${skillId}.jsonl`);
    const frameFile = join(root, "[group]skill.VisualFrame", `skill.${skillId}.jsonl`);
    if (expectedVisualNodes[skillId] === 0) {
      assert.equal(existsSync(nodeFile), false, "source-absent VisualNode group must not be an empty file");
      assert.equal(existsSync(frameFile), false, "source-absent VisualFrame group must not be an empty file");
      assert.deepEqual(skill.visualNodes, []);
      continue;
    }
    const nodes = rows(nodeFile);
    const frames = rows(frameFile);
    assert.equal(nodes.length, expectedVisualNodes[skillId]);
    assert.equal(frames.length, expectedVisualFrames[skillId]);
    assert.deepEqual(nodes.map((row) => row.path), skill.visualNodes);
    assert.equal(new Set(nodes.map((row) => row.path)).size, nodes.length);
    assert.equal(new Set(frames.map((row) => `${row.path}\0${row.frame}`)).size, frames.length);
    for (const node of nodes) {
      assert.equal(node.hasFrames, frames.some((frame) => frame.path === node.path));
    }
    for (const frame of frames) resources.set(frame.resource, [frame.width, frame.height]);
    visualNodeCount += nodes.length;
    visualFrameCount += frames.length;
  }
  assert.equal(levelCount, 110);
  assert.equal(stringCount, 118);
  assert.equal(visualNodeCount, 15);
  assert.equal(visualFrameCount, 150);

  const dragonNodes = rows(join(root, "[group]skill.VisualNode", "skill.5121001.jsonl"));
  assert.deepEqual(dragonNodes.find((row) => row.path === "effect").properties, { z: "-1" });
  assert.deepEqual(dragonNodes.find((row) => row.path === "hit/0").properties, { hitAfter: 840, pos: 1 });
  assert.deepEqual(dragonNodes.find((row) => row.path === "tile"), {
    path: "tile", hasFrames: false, properties: { effectDistance: 200 },
    source: "Skill.wz/512.img/skill/5121001/tile",
  });
  const goldNodes = rows(join(root, "[group]skill.VisualNode", "skill.5121004.jsonl"));
  assert.deepEqual(goldNodes.find((row) => row.path === "mob").properties, { pos: 2, repeat: 1 });

  const morph = JSON.parse(readFileSync(join(root, "[struct]skill.Morph", "morph.1001.json"), "utf8"));
  const morphFrames = rows(join(root, "[group]skill.MorphFrame", "morph.1001.jsonl"));
  assert.equal(morph.morphId, "1001");
  assert.deepEqual(morph.info, { morphEffect: 0, superman: 1 });
  assert.equal(morph.actions.length, 33);
  assert.deepEqual([...new Set(morphFrames.map((row) => row.action))], morph.actions);
  assert.equal(morphFrames.length, 239);
  assert.equal(new Set(morphFrames.map((row) => `${row.action}\0${row.frame}`)).size, 239);
  const uols = morphFrames.filter((row) => row.uol !== undefined);
  assert.equal(uols.length, 9);
  assert.ok(uols.every((row) => row.resolvedSource && row.resource));
  const missing = morphFrames.filter((row) => row.properties.head === undefined
    || row.properties.lt === undefined || row.properties.rb === undefined);
  assert.deepEqual(missing.map((row) => `${row.action}/${row.frame}`),
    ["demolition/1", "demolition/2", "demolition/3"]);
  for (const frame of morphFrames) resources.set(frame.resource, [frame.width, frame.height]);

  assert.equal(resources.size, 392);
  const pngFiles = allFiles(join(root, "[resource]Skill")).filter((path) => path.endsWith(".png"));
  assert.equal(pngFiles.length, 392);
  for (const [resource, dimensions] of resources) {
    assert.deepEqual(pngDimensions(join(root, "[resource]Skill", `${resource}.png`)), dimensions,
      `PNG dimensions differ for ${resource}`);
  }
  assert.equal(manifest.contentSha256, contactManifest.priorSkillContentSha256);
  // M8.3-equivalent source bytes after checkout-EOL normalization, without the new NoRed banks.
  assert.equal(contentDigest(), "44bbbc9dd35154b4533586a1fcf1e664c3ab1de51148b68c2605cb210d51b0c2");
  assert.equal(manifest.skillResources, 392);
  assert.equal(manifest.effectResources, 14);
  assert.equal(allFiles(join(root, "[resource]Effect")).filter((file) => file.endsWith(".png")).length, 56);
  for (const name of ["Transform", "TransformOnLadder"]) {
    const smoke = rows(join(root, "[group]effect.Frame", `basic.${name}.jsonl`));
    assert.deepEqual(smoke.map((row) => row.frame), ["0", "1", "2", "3", "4", "5", "6"]);
    assert.equal(smoke.reduce((sum, row) => sum + row.properties.delay, 0), 700);
    for (const row of smoke) assert.deepEqual(pngDimensions(join(root, "[resource]Effect", `${row.resource}.png`)), [row.width, row.height]);
  }
});

test("LoomRealm FSDB indexes the new skill records, groups, metadata, and a canonical Morph resource", async () => {
  const db = await openFsdb({ root: resolve(root, ".."), path: "adventure" });
  try {
    const entries = listFsdbEntries(db);
    const read = async (kind, table, key) => {
      const identity = { type: "entry", kind, table, key };
      assert.ok(entries.some((item) => item.identity.kind === kind && item.identity.table === table
        && item.identity.key === key), `FSDB did not index ${table}/${key}`);
      const object = await openFsdbObject(db, identity, new AbortController().signal);
      try {
        const chunks = [];
        for await (const chunk of object.stream) chunks.push(Buffer.from(chunk));
        return Buffer.concat(chunks);
      } finally {
        await object.close();
      }
    };
    const skill = JSON.parse((await read("struct", "skill.Skill", "skill.5121001")).toString("utf8"));
    assert.equal(skill.name, "潜龙出渊");
    const nodes = (await read("group", "skill.VisualNode", "skill.5121004")).toString("utf8")
      .trim().split("\n").map(JSON.parse);
    assert.equal(nodes.length, 3);
    const image = await read("resource", "Skill", "morph/1001/stand/0");
    assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    const glyphs = (await read("group", "effect.DamageGlyph", "incoming.violet")).toString("utf8").trim().split("\n").map(JSON.parse);
    assert.equal(glyphs.length, 21);
    for (const row of glyphs) {
      const png = await read("resource", "Effect", row.resource);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [row.width, row.height]);
    }
    for (const name of ["Transform", "TransformOnLadder"]) {
      const smoke = (await read("group", "effect.Frame", `basic.${name}`)).toString("utf8").trim().split("\n").map(JSON.parse);
      for (const row of smoke) {
        const png = await read("resource", "Effect", row.resource);
        assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [row.width, row.height]);
      }
    }
  } finally {
    await db.close();
  }
});
