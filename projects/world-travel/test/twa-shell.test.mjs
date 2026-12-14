import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { INSTALL_BASE_PATH, INSTALL_THEME_COLOR } from "../scripts/pwa/install-shell.mjs";
import { decodePng, paintIcon } from "../../../tools/pwa/product-icon.mjs";
import { TWA_ICON_DENSITIES, TWA_RES_DIR, writeTwaIcons } from "../../../tools/pwa/write-twa-icons.mjs";
import {
  ASSETLINKS_HIDDEN_PATH,
  ASSETLINKS_PATH,
  ensureApps,
  ensureCaddy,
  ensureNginx,
  runnerPathForMount,
  TWA_HIDDEN_PATH,
  TWA_PUBLIC_PATH,
} from "../scripts/pwa/ensure-twa-route.mjs";

const shell = new URL("../../../delivery/android/twa/", import.meta.url);
const [manifest, strings, colors] = await Promise.all([
  "app/src/main/AndroidManifest.xml",
  "app/src/main/res/values/strings.xml",
  "app/src/main/res/values/colors.xml",
].map(path => readFile(new URL(path, shell), "utf8")));

test("the shared Android shell uses both delivery products and the launcher artwork directory", async () => {
  assert.equal(resolve(TWA_RES_DIR), resolve(fileURLToPath(shell), "app/build/generated/icons"));
  const gradle = await readFile(new URL("app/build.gradle", shell), "utf8");
  assert.ok(gradle.includes('sourceSets.main.res.srcDir file("build/generated/icons/" + productId)'));
  const reference = gradle.match(/rootProject\.file\("([^"]+)"\)/);
  assert.ok(reference, "Gradle must read the shared delivery manifest");
  const productsUrl = new URL(reference[1], shell);
  assert.equal(productsUrl.href, new URL("../../../delivery/products.json", import.meta.url).href);
  const { products } = JSON.parse(await readFile(productsUrl, "utf8"));
  const packages = Object.fromEntries(products.map(p => [p.id, p.packageId]));
  assert.equal(packages["world-travel"], "ltd.lithd.adventureisland");
  assert.equal(packages["boss-battle"], "ltd.lithd.bossbattle");
  assert.equal(products.find(p => p.id === "world-travel").basePath, INSTALL_BASE_PATH);
  assert.match(gradle, /applicationId product\.packageId/);
  assert.match(gradle, /launchUrl: delivery\.origin \+ product\.basePath/);
});

test("the TWA shell opens the live Adventure Island site in sticky immersive landscape", () => {
  assert.match(manifest, /package android:name="com.android.chrome"/);
  assert.match(manifest, /android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"/);
  assert.match(manifest, /android:exported="true"/);
  assert.ok(manifest.includes('android:value="${launchUrl}"'));
  assert.ok(manifest.includes('android:host="${siteHost}"'));
  assert.ok(manifest.includes('android:pathPrefix="${productPath}"'));
  assert.match(manifest, /android:scheme="https"/);
  assert.match(manifest, /android:value="sticky-immersive"/);
  assert.match(manifest, /android:value="landscape"/);
  assert.match(strings, /delegate_permission\/common\.handle_all_urls/);
  assert.match(strings, /site\\": \\"https:\/\/lithdoo-labs\.github\.io\\"/);
  assert.match(colors, new RegExp(INSTALL_THEME_COLOR.slice(1), "i"));
  assert.doesNotMatch(manifest, /127\.0\.0\.1|localhost/);
});

test("TWA icons come from the install-shell scene", async () => {
  const directory = await mkdtemp(join(tmpdir(), "adventure-twa-icons-"));
  try {
    const written = await writeTwaIcons(directory);
    assert.equal(written.length, 2 * 3 * TWA_ICON_DENSITIES.length);
    const xml = await readFile(new URL("app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml", shell), "utf8");
    for (const product of ["world-travel", "boss-battle"]) {
      for (const [folder, size] of TWA_ICON_DENSITIES) {
        const load = async suffix => decodePng(await readFile(join(directory, product, folder, "ic_launcher" + suffix + ".png")));
        const png = await load("");
        assert.equal(png.width, size);
        assert.equal(png.height, size);
        assert.deepEqual(png.rgba, paintIcon(size, product));
        for (const layer of ["background", "foreground"]) {
          assert.ok(xml.includes("@mipmap/ic_launcher_" + layer));
          const image = await load("_" + layer);
          assert.equal(image.width, size * 108 / 48);
          assert.deepEqual(image.rgba, paintIcon(image.width, product, layer));
        }
      }
    }
    assert.notDeepEqual(paintIcon(192, "world-travel"), paintIcon(192, "boss-battle"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the public package route stays outside the PWA scope", () => {
  const nginx = ensureNginx("    location ^~ /pwa/adventure-island/ {\n    }\n\n    location / {\n      return 404;\n    }\n");
  assert.match(nginx, new RegExp(`location = ${TWA_PUBLIC_PATH.replaceAll("/", "\\/")} \\{`));
  assert.match(nginx, /application\/vnd\.android\.package-archive/);
  assert.match(nginx, new RegExp(`location = ${TWA_HIDDEN_PATH.replaceAll("/", "\\/")} \\{[\\s\\S]*return 404;`));
  assert.match(nginx, new RegExp(`location = ${ASSETLINKS_PATH.replaceAll("/", "\\/")} \\{`));
  assert.match(nginx, /default_type application\/json;/);
  assert.match(nginx, new RegExp(`location = ${ASSETLINKS_HIDDEN_PATH.replaceAll("/", "\\/")} \\{[\\s\\S]*return 404;`));
  assert.equal(ensureNginx(nginx), nginx);

  const caddy = ensureCaddy("@loomrealm_pwa path /pwa/*\n");
  assert.match(caddy, /path \/pwa\/\* \/twa\/adventure-island\.apk \/\.well-known\/assetlinks\.json/);
  assert.equal(ensureCaddy(caddy), caddy);
  const upgraded = ensureCaddy("@loomrealm_pwa path /pwa/* /twa/adventure-island.apk\n");
  assert.match(upgraded, /\/\.well-known\/assetlinks\.json/);
  assert.equal(ensureCaddy(upgraded), upgraded);

  const apps = ensureApps('  routes.push(\n    { path: "/service-worker.js", status: 404 },\n  );\n');
  assert.match(apps, /application\/vnd\.android\.package-archive/);
  assert.match(apps, /\/pwa\/adventure-island\/twa\/adventure-island\.apk", status: 404/);
  assert.match(apps, new RegExp(`${ASSETLINKS_PATH.replaceAll("/", "\\/")}", status: 200`));
  assert.match(apps, new RegExp(`${ASSETLINKS_HIDDEN_PATH.replaceAll("/", "\\/")}", status: 404`));
  assert.equal(ensureApps(apps), apps);

  assert.equal(runnerPathForMount("F:\\lab-data\\https-gateway\\Caddyfile"), "/run/desktop/mnt/host/f/lab-data/https-gateway/Caddyfile");
  assert.equal(runnerPathForMount("/etc/caddy/Caddyfile"), "/etc/caddy/Caddyfile");
});
