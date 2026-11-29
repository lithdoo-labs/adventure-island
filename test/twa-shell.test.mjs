import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { INSTALL_BASE_PATH, INSTALL_THEME_COLOR } from "../scripts/pwa/install-shell.mjs";
import { decodePng } from "../scripts/pwa/install-shell.mjs";
import { TWA_ICON_DENSITIES, writeTwaIcons } from "../scripts/pwa/write-twa-icons.mjs";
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

const manifest = await readFile(new URL("../android/twa/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
const strings = await readFile(new URL("../android/twa/app/src/main/res/values/strings.xml", import.meta.url), "utf8");
const colors = await readFile(new URL("../android/twa/app/src/main/res/values/colors.xml", import.meta.url), "utf8");

test("the TWA shell opens the live Adventure Island site in sticky immersive landscape", () => {
  assert.match(manifest, /package android:name="com.android.chrome"/);
  assert.match(manifest, /android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"/);
  assert.match(manifest, /android:exported="true"/);
  assert.match(manifest, new RegExp(`android:value="https://lithd\\.ltd${INSTALL_BASE_PATH}"`));
  assert.match(manifest, /android:host="lithd\.ltd"/);
  assert.match(manifest, new RegExp(`android:pathPrefix="${INSTALL_BASE_PATH}"`));
  assert.match(manifest, /android:scheme="https"/);
  assert.match(manifest, /android:value="sticky-immersive"/);
  assert.match(manifest, /android:value="landscape"/);
  assert.match(strings, /delegate_permission\/common\.handle_all_urls/);
  assert.match(strings, /site\\": \\"https:\/\/lithd\.ltd\\"/);
  assert.match(colors, new RegExp(INSTALL_THEME_COLOR.slice(1), "i"));
  assert.doesNotMatch(manifest, /127\.0\.0\.1|localhost/);
});

test("TWA icons come from the install-shell scene", async () => {
  const directory = await mkdtemp(join(tmpdir(), "adventure-twa-icons-"));
  try {
    const written = await writeTwaIcons(directory);
    assert.equal(written.length, TWA_ICON_DENSITIES.length);
    for (const [folder, size] of TWA_ICON_DENSITIES) {
      const png = decodePng(await readFile(join(directory, folder, "ic_launcher.png")));
      assert.equal(png.width, size);
      assert.equal(png.height, size);
    }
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
