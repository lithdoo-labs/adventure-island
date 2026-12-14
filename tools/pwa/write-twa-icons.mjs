#!/usr/bin/env node
/** Write the TWA launcher icons from the same scene as the PWA install shell. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { encodePng, paintIcon } from "./product-icon.mjs";

export const TWA_RES_DIR = fileURLToPath(new URL("../../delivery/android/twa/app/build/generated/icons/", import.meta.url));

export const TWA_ICON_DENSITIES = Object.freeze([
  Object.freeze(["mipmap-mdpi", 48]),
  Object.freeze(["mipmap-hdpi", 72]),
  Object.freeze(["mipmap-xhdpi", 96]),
  Object.freeze(["mipmap-xxhdpi", 144]),
  Object.freeze(["mipmap-xxxhdpi", 192]),
]);

export async function writeTwaIcons(resDir = TWA_RES_DIR) {
  const written = [];
  for (const product of ["world-travel", "boss-battle"]) {
    for (const [folder, size] of TWA_ICON_DENSITIES) {
      const directory = join(resDir, product, folder);
      await mkdir(directory, { recursive: true });
      for (const layer of ["full", "background", "foreground"]) {
        const suffix = layer === "full" ? "" : "_" + layer;
        const edge = layer === "full" ? size : size * 108 / 48;
        const file = join(directory, "ic_launcher" + suffix + ".png");
        await writeFile(file, encodePng(edge, edge, paintIcon(edge, product, layer)));
        written.push(file);
      }
    }
  }
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = await writeTwaIcons(process.argv[2] ?? TWA_RES_DIR);
  console.log(written.join("\n"));
}
