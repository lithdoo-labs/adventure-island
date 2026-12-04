import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { canonical, setup, ready } from "./mob-pwa-shared.mjs";

const directory = new URL("../dist/m83-evidence/background-tiling/", import.meta.url);
await mkdir(directory, { recursive: true });

for (const mapId of ["230020201", "230010201", "230030101"]) {
  test(`published PWA ${mapId}: translucent background remains seamless after movement and resize`, { timeout: 90_000 }, async (t) => {
    const { page, bundleId, pageErrors } = await setup(t, {
      originalRoute: true, keepHistory: false,
      transformPayload(payload) {
        const entry = payload.content.find((e) => e.namespace === "struct.AdventureFieldPlan" && e.key === `map${mapId}`);
        const plan = JSON.parse(Buffer.from(entry.body, "base64"));
        const support = plan.footholdCollisionPlan.segments.find((s) => s.x2 - s.x1 > 40
          && Math.abs(s.y2 - s.y1) < 10 && s.y1 < 100 && s.y2 < 100);
        assert.ok(support, "fixture needs a safe authored foothold");
        plan.fieldState.player = { ...plan.fieldState.player,
          worldX: (support.x1 + support.x2) / 2, worldY: (support.y1 + support.y2) / 2,
          layer: support.layer, zM: support.platform };
        payload.content.find((e) => e.namespace === "struct.AdventureFieldPlan" && e.key === "bootstrap").body = Buffer.from(JSON.stringify(plan)).toString("base64");
      },
    });
    const inspect = () => page.evaluate(() => {
      const scene = document.querySelector("ms-scene-view");
      const backs = [...document.querySelectorAll("ms-map-back")];
      const sky = backs.find((host) => host._data?.image?.resource.key === "back/safetyIslandWest/back/1");
      if (!sky) throw new Error(`expected sky on target map, current map=${scene?._data?.mapId}`);
      const canvas = sky.shadowRoot.querySelector("canvas");
      const ratio = canvas.height / 377;
      const pixels = canvas.getContext("2d").getImageData(0, Math.floor(94 * ratio), canvas.width, 1).data;
      const alpha = [...new Set([...pixels].filter((_, i) => i % 4 === 3))];
      return { mapId: scene._data.mapId, cameraX: scene.getAttribute("camera-x"),
        sceneCount: document.querySelectorAll("ms-scene-view").length,
        backs: backs.length, allReady: backs.every((host) => host.diagnostics().state === "ready"),
        skyCanvas: [canvas.width, canvas.height], skyAlpha: alpha, ratio,
        playerX: document.querySelector("ms-avatar")?.parentElement?.getAttribute("world-x") };
    });
    await ready(page);
    const before = await inspect();
    assert.deepEqual(before.skyAlpha, [97]);
    assert.equal(before.allReady, true); assert.equal(before.mapId, mapId);
    await page.keyboard.down("ArrowRight");
    await page.waitForFunction((x) => document.querySelector("ms-avatar")?.parentElement?.getAttribute("world-x") !== x, before.playerX);
    await page.keyboard.up("ArrowRight");
    const moved = await inspect();
    assert.deepEqual(moved.skyAlpha, [97]); assert.equal(moved.mapId, mapId);
    await page.setViewportSize({ width: 898, height: 965 });
    await page.waitForFunction(() => document.querySelector("ms-viewport-frame")?.getAttribute("data-viewport-height") === "720");
    await ready(page);
    const resized = await inspect();
    assert.deepEqual(resized.skyAlpha, [97]); assert.equal(resized.sceneCount, 1); assert.equal(resized.allReady, true);
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: fileURLToPath(new URL(`${mapId}.png`, directory)) });
    await writeFile(new URL(`${mapId}.json`, directory), JSON.stringify({
      canonicalBundleId: canonical.bundleId, fixtureBundleId: bundleId,
      fixtureDifference: "Only bootstrap map/player placement changes (player starts on an authored foothold); executable, images, terrain and portals unchanged.",
      before, moved, resized,
    }, null, 2) + "\n");
  });
}
