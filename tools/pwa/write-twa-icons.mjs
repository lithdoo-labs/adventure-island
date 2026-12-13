#!/usr/bin/env node
/** Write the TWA launcher icons from the same scene as the PWA install shell. */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { encodePng, paintIcon } from "../../projects/world-travel/scripts/pwa/install-shell.mjs";

export const TWA_RES_DIR = fileURLToPath(new URL("../../delivery/android/twa/app/src/main/res/", import.meta.url));

export const TWA_ICON_DENSITIES = Object.freeze([
  Object.freeze(["mipmap-mdpi", 48]),
  Object.freeze(["mipmap-hdpi", 72]),
  Object.freeze(["mipmap-xhdpi", 96]),
  Object.freeze(["mipmap-xxhdpi", 144]),
  Object.freeze(["mipmap-xxxhdpi", 192]),
]);

export async function writeTwaIcons(resDir) {
  const written = [];
  for (const [folder, size] of TWA_ICON_DENSITIES) {
    const file = join(resDir, folder, "ic_launcher.png");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, encodePng(size, size, paintIcon(size)));
    written.push(file);
  }
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = await writeTwaIcons(process.argv[2] ?? TWA_RES_DIR);
  console.log(written.join("\n"));
}
