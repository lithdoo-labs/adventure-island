#!/usr/bin/env node
/**
 * Teach an already-installed lab publisher and HTTPS gateway to serve
 * /twa/adventure-island.apk without moving the PWA scope.
 * Each edit is skipped once its marker is present.
 */
import { readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TWA_PUBLIC_PATH = "/twa/adventure-island.apk";
export const TWA_HIDDEN_PATH = "/pwa/adventure-island/twa/adventure-island.apk";
export const TWA_NGINX_ALIAS = "/usr/share/nginx/html/pwa/adventure-island/twa/adventure-island.apk";
export const TWA_MARKER = "adventure-island-twa-apk";
export const ASSETLINKS_PATH = "/.well-known/assetlinks.json";
export const ASSETLINKS_HIDDEN_PATH = "/pwa/adventure-island/.well-known/assetlinks.json";
export const ASSETLINKS_ALIAS = "/usr/share/nginx/html/pwa/adventure-island/.well-known/assetlinks.json";
export const CADDY_PWA_MATCHER = "@loomrealm_pwa path /pwa/* /twa/adventure-island.apk /.well-known/assetlinks.json";

function insertBeforeRoot(source, block) {
  const needle = "    location / {";
  if (!source.includes(needle)) throw new Error("nginx.conf has no site-root 404 location");
  return source.replace(needle, `${block}${needle}`);
}

export function ensureNginx(source) {
  let next = source;
  if (!next.includes(`location = ${TWA_PUBLIC_PATH}`)) {
    next = insertBeforeRoot(next, [
      `    # ${TWA_MARKER}: the package is stored inside the adventure release`,
      "    # and published outside the Service Worker scope.",
      `    location = ${TWA_PUBLIC_PATH} {`,
      `      alias ${TWA_NGINX_ALIAS};`,
      "      default_type application/vnd.android.package-archive;",
      '      add_header Cache-Control "no-cache" always;',
      "    }",
      "",
      `    location = ${TWA_HIDDEN_PATH} {`,
      "      return 404;",
      "    }",
      "",
    ].join("\n"));
  }
  if (!next.includes(`location = ${ASSETLINKS_PATH}`)) {
    next = insertBeforeRoot(next, [
      "    # adventure-island-twa-assetlinks: origin verification for the fullscreen shell.",
      `    location = ${ASSETLINKS_PATH} {`,
      `      alias ${ASSETLINKS_ALIAS};`,
      "      default_type application/json;",
      '      add_header Cache-Control "no-cache" always;',
      "    }",
      "",
      `    location = ${ASSETLINKS_HIDDEN_PATH} {`,
      "      return 404;",
      "    }",
      "",
    ].join("\n"));
  }
  return next;
}

export function ensureCaddy(source) {
  if (source.includes(CADDY_PWA_MATCHER)) return source;
  const withPackage = "@loomrealm_pwa path /pwa/* /twa/adventure-island.apk";
  if (source.includes(withPackage)) return source.replace(withPackage, CADDY_PWA_MATCHER);
  const original = "@loomrealm_pwa path /pwa/*";
  if (!source.includes(original)) throw new Error("Caddyfile has no /pwa/* matcher");
  return source.replace(original, CADDY_PWA_MATCHER);
}

export function ensureApps(source) {
  let next = source;
  const worker = '{ path: "/service-worker.js", status: 404 },';
  if (!next.includes(worker)) throw new Error("apps.mjs has no root service-worker probe");
  if (!next.includes(`path: "${TWA_PUBLIC_PATH}"`)) {
    next = next.replace(worker, [
      `{ path: "${TWA_PUBLIC_PATH}", status: 200, mime: "application/vnd.android.package-archive", cache: "no-cache" },`,
      `    { path: "${TWA_HIDDEN_PATH}", status: 404 },`,
      `    ${worker}`,
    ].join("\n"));
  }
  if (!next.includes(`path: "${ASSETLINKS_PATH}"`)) {
    next = next.replace(worker, [
      `{ path: "${ASSETLINKS_PATH}", status: 200, mime: "application/json", cache: "no-cache" },`,
      `    { path: "${ASSETLINKS_HIDDEN_PATH}", status: 404 },`,
      `    ${worker}`,
    ].join("\n"));
  }
  return next;
}

/** Docker Desktop on Windows reports host drive paths. The labs runner sees them under /run/desktop. */
export function runnerPathForMount(source) {
  if (typeof source !== "string" || source.length === 0) throw new Error("Caddyfile mount is empty");
  const normalized = source.replaceAll("\\", "/");
  const drive = normalized.match(/^([A-Za-z]):\/(.*)$/u);
  if (!drive) return source;
  return `/run/desktop/mnt/host/${drive[1].toLowerCase()}/${drive[2]}`;
}

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

async function rewrite(file, transform) {
  const source = await readFile(file, "utf8");
  const next = transform(source);
  if (next !== source) await writeFile(file, next);
  console.log(`${next === source ? "unchanged" : "updated"} ${file}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mount = argument("--print-mount");
  if (mount !== null) {
    console.log(runnerPathForMount(mount));
  }
  const nginx = argument("--nginx");
  const caddy = argument("--caddy");
  const apps = argument("--apps");
  if (caddy === "-") {
    const source = readFileSync(0, "utf8");
    const next = ensureCaddy(source);
    process.stdout.write(next);
    console.error(`${next === source ? "unchanged" : "updated"} caddy`);
  } else if (caddy) {
    await rewrite(caddy, ensureCaddy);
  }
  if (nginx) await rewrite(nginx, ensureNginx);
  if (apps) await rewrite(apps, ensureApps);
  if (mount === null && !nginx && !caddy && !apps) {
    throw new Error("usage: ensure-twa-route.mjs --nginx <file> --caddy <file> --apps <file>");
  }
}
