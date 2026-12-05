import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, join, relative } from "node:path";
import { openFsdb, openFsdbObject, listFsdbEntries } from "../../../loom-realm/packages/fsdb/dist/index.js";

const root = resolve(fileURLToPath(new URL("../../../content/[FSDB]adventure/", import.meta.url)));
const mapIds = readFileSync(new URL("../../../scripts/wz_fsdb/village-walk-map-ids.txt", import.meta.url), "utf8")
  .trim().split(/\r?\n/);
const rows = (file) => readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
const tables = ["[struct]mob.Mob", "[group]mob.Placement", "[group]mob.ActionFrame", "[resource]Mob"];
const manifest = JSON.parse(readFileSync(new URL("../../../research/result/m8/mob-import-manifest.json", import.meta.url), "utf8"));
const contactManifest = JSON.parse(readFileSync(new URL("../../../design/references/M8.3-CONTENT-PLAN-VALIDATION.json", import.meta.url), "utf8"));

function allFiles(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    assert.ok(!entry.isSymbolicLink(), `mob content symlink: ${path}`);
    return entry.isDirectory() ? allFiles(path) : [path];
  });
}

function contentDigest() {
  const hash = createHash("sha256");
  for (const path of tables.flatMap((table) => allFiles(join(root, table))).sort()) {
    hash.update(relative(root, path).replaceAll("\\", "/"), "utf8");
    hash.update(Buffer.from([0]));
    // Source regression is checkout-EOL independent; published resource versions remain exact bytes.
    const bytes = path.endsWith(".png") ? readFileSync(path) : Buffer.from(readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
    hash.update(createHash("sha256").update(bytes).digest());
  }
  return hash.digest("hex");
}

test("published CMS079 mob records close over every authored map placement and animation resource", () => {
  const placements = [];
  for (const mapId of mapIds) {
    const file = join(root, "[group]mob.Placement", `map.${mapId}.jsonl`);
    if (existsSync(file)) placements.push(...rows(file).map((row) => ({ mapId, ...row })));
  }
  assert.equal(mapIds.length, 122);
  assert.equal(placements.length, 2133);
  const ids = [...new Set(placements.map((row) => row.id))];
  assert.equal(ids.length, 68);
  assert.deepEqual(placements.filter((row) => row.mapId === "230000003").map((row) => row.id),
    ["9500200", "9500201", "9500202", "9500202", "9500203", "9500204"]);

  let missingBodyRects = 0;
  let frames = 0;
  const resources = new Set();
  for (const id of ids) {
    const mob = JSON.parse(readFileSync(join(root, "[struct]mob.Mob", `mob.${id}.json`), "utf8"));
    assert.equal(mob.mobId, id);
    assert.ok(mob.name.trim());
    assert.ok(!mob.name.includes("\ufffd"), `undecoded name for ${id}`);
    const actionFrames = rows(join(root, "[group]mob.ActionFrame", `mob.${id}.jsonl`));
    assert.deepEqual([...new Set(actionFrames.map((frame) => frame.action))], mob.actions);
    let gaps = 0;
    for (const frame of actionFrames) {
      frames++;
      const image = join(root, "[resource]Mob", `${frame.resource}.png`);
      resources.add(frame.resource);
      assert.ok(existsSync(image), `missing mob canvas ${frame.resource}`);
      const origin = frame.properties.origin;
      assert.equal(origin.length, 2);
      if (frame.bodyRectStatus === "source-absent") {
        assert.equal(frame.properties.lt, undefined);
        assert.equal(frame.properties.rb, undefined);
        if (frame.action !== "regen" && !frame.action.startsWith("die")) gaps++;
      } else {
        assert.equal(frame.bodyRectStatus, "source");
        assert.equal(frame.properties.lt.length, 2);
        assert.equal(frame.properties.rb.length, 2);
      }
    }
    missingBodyRects += gaps;
    assert.equal(mob.missingGameplayBodyRects, gaps);
    assert.equal(mob.gameplayBodyRectStatus, gaps ? "source-incomplete" : "source-complete");
  }
  assert.equal(frames, 1888);
  assert.equal(resources.size, 1819); // Linked monsters share artwork and PNGs.
  assert.equal(missingBodyRects, 39);
  assert.equal(manifest.contentSha256, contactManifest.priorMobContentSha256);
  // Verified against the unchanged M8.3 source tree; see M8.4-SOURCE-BASELINE-COMPARISON.json.
  assert.equal(contentDigest(), "3d48c0c1d5e248dba1471bb8c476f4db664cb94c655b68d7b7860baa012a8c7e");
  for (const id of ["9500200", "9500201", "9500202", "9500203", "9500204"]) {
    const mob = JSON.parse(readFileSync(join(root, "[struct]mob.Mob", `mob.${id}.json`), "utf8"));
    assert.equal(mob.gameplayBodyRectStatus, "source-incomplete");
  }
  assert.equal(readdirSync(join(root, "[group]mob.Placement")).filter((name) => name.endsWith(".jsonl")).length, 87);
});

test("LoomRealm FSDB reads the zoo source record, placements, and a real PNG", async () => {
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
    const mob = JSON.parse((await read("struct", "mob.Mob", "mob.9500200")).toString("utf8"));
    assert.equal(mob.name, "动物园的蝙蝠怪");
    const placement = (await read("group", "mob.Placement", "map.230000003")).toString("utf8")
      .trim().split("\n").map(JSON.parse);
    assert.equal(placement.length, 6);
    const image = await read("resource", "Mob", "mob/9500200/stand/0");
    assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  } finally {
    await db.close();
  }
});
