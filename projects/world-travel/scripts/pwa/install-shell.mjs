/**
 * Product install shell laid on top of LoomRealm's generic PWA builder.
 *
 * The generic builder ships a browser page titled "LoomRealm PWA" and does
 * not emit a web app manifest. Chrome and Edge only offer Install (an app
 * in the Start menu, not a browser shortcut) when this page links a manifest
 * with a name, start_url, scope, and real 192 and 512 PNG icons, and when
 * display is fullscreen, standalone, minimal-ui, or window-controls-overlay.
 * display fullscreen is what opens that installed app over the whole screen
 * without a second click on the in-game fullscreen button.
 * viewport-fit=cover paints that window through the status-bar inset,
 * so the activity window background stays behind the game.
 */
import { deflateSync, inflateSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { startupStatusHtml } from "./startup-status.mjs";

export const INSTALL_BASE_PATH = "/pwa/world-travel/";
export const INSTALL_NAME = "Adventure Island";
export const INSTALL_SHORT_NAME = "Adventure";
export const INSTALL_DISPLAY = "fullscreen";
export const INSTALL_THEME_COLOR = "#1860a8";
export const INSTALL_MANIFEST = "manifest.json";
export const INSTALL_ICONS = Object.freeze([
  Object.freeze({ file: "icons/icon-192.png", size: 192 }),
  Object.freeze({ file: "icons/icon-512.png", size: 512 }),
]);

const SKY = Object.freeze([78, 168, 228, 255]);
const SHIRT = Object.freeze([214, 52, 56, 255]);

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, crc]);
}

/** Encode an RGBA buffer as a PNG. Every scanline uses filter 0. */
export function encodePng(width, height, rgba) {
  if (!Buffer.isBuffer(rgba) || rgba.length !== width * height * 4) {
    throw new TypeError("PNG rgba buffer does not match the image size");
  }
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function readPngChunks(png) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!Buffer.isBuffer(png) || png.length < signature.length || !png.subarray(0, 8).equals(signature)) {
    throw new TypeError("image is not a PNG");
  }
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const typeBytes = png.subarray(offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    const expected = png.readUInt32BE(offset + 8 + length);
    if (expected !== crc32(Buffer.concat([typeBytes, data]))) throw new TypeError("PNG chunk CRC mismatch");
    chunks.push({ type: typeBytes.toString("ascii"), data });
    offset += 12 + length;
    if (chunks.at(-1).type === "IEND") break;
  }
  return chunks;
}

/** Decode a filter-0 RGBA PNG produced by encodePng. */
export function decodePng(png) {
  const chunks = readPngChunks(png);
  const ihdr = chunks.find((chunk) => chunk.type === "IHDR");
  if (ihdr === undefined || ihdr.data.length !== 13 || ihdr.data[8] !== 8 || ihdr.data[9] !== 6) {
    throw new TypeError("PNG is not 8-bit RGBA");
  }
  const width = ihdr.data.readUInt32BE(0);
  const height = ihdr.data.readUInt32BE(4);
  const idat = Buffer.concat(chunks.filter((chunk) => chunk.type === "IDAT").map((chunk) => chunk.data));
  const raw = inflateSync(idat);
  const rgba = Buffer.alloc(width * height * 4);
  const stride = width * 4 + 1;
  if (raw.length !== stride * height) throw new TypeError("PNG image data length mismatch");
  for (let y = 0; y < height; y += 1) {
    if (raw[y * stride] !== 0) throw new TypeError("PNG scanline filter is not None");
    raw.copy(rgba, y * width * 4, y * stride + 1, (y + 1) * stride);
  }
  return { width, height, rgba };
}

function inEllipse(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

function inRect(x, y, left, top, width, height) {
  return x >= left && x < left + width && y >= top && y < top + height;
}

/**
 * Square app icon in a 512-unit scene: sky, sun, water, an island, and a
 * standing figure. Sampled at the requested pixel size so 192 and 512 match.
 */
export function paintIcon(size) {
  if (!Number.isInteger(size) || size < 16) throw new TypeError("icon size must be an integer >= 16");
  const rgba = Buffer.alloc(size * size * 4);
  const cloud = [244, 250, 255, 255];
  const sun = [255, 204, 72, 255];
  const water = [20, 110, 196, 255];
  const waterLite = [92, 176, 232, 255];
  const grassDark = [28, 122, 48, 255];
  const grass = [62, 176, 72, 255];
  const trunk = [122, 78, 36, 255];
  const frond = [24, 130, 58, 255];
  const outline = [32, 28, 36, 255];
  const skin = [255, 214, 164, 255];
  const hair = [88, 48, 24, 255];
  const pants = [40, 78, 176, 255];
  const shoe = [72, 48, 32, 255];
  const eye = [32, 28, 36, 255];

  const scene = (x, y) => {
    const eyeL = inRect(x, y, 236, 214, 10, 12);
    const eyeR = inRect(x, y, 270, 214, 10, 12);
    const hairShape = inEllipse(x, y, 256, 194, 48, 34) && y < 220;
    const head = inEllipse(x, y, 256, 220, 44, 44);
    const shirtShape = inRect(x, y, 218, 258, 76, 46);
    const pantsShape = inRect(x, y, 226, 300, 60, 40);
    const shoeL = inRect(x, y, 216, 336, 32, 18);
    const shoeR = inRect(x, y, 264, 336, 32, 18);
    const outlined = inEllipse(x, y, 256, 220, 50, 50)
      || inRect(x, y, 210, 250, 92, 62)
      || inRect(x, y, 218, 292, 76, 56)
      || inRect(x, y, 208, 328, 48, 32)
      || inRect(x, y, 256, 328, 48, 32);
    if (eyeL || eyeR) return eye;
    if (hairShape) return hair;
    if (head) return skin;
    if (shirtShape) return SHIRT;
    if (pantsShape) return pants;
    if (shoeL || shoeR) return shoe;
    if (outlined) return outline;
    if (inRect(x, y, 108, 300, 22, 92)) return trunk;
    if (inEllipse(x, y, 118, 286, 46, 18) || inEllipse(x, y, 86, 304, 28, 14) || inEllipse(x, y, 154, 304, 28, 14)) return frond;
    if (inEllipse(x, y, 256, 392, 168, 58)) return grass;
    if (inEllipse(x, y, 256, 412, 186, 70)) return grassDark;
    if (inEllipse(x, y, 400, 92, 40, 40)) return sun;
    if (inEllipse(x, y, 132, 108, 54, 24) || inEllipse(x, y, 176, 124, 40, 20) || inEllipse(x, y, 92, 128, 34, 18)) return cloud;
    if (y >= 404 && y < 424) return waterLite;
    if (y >= 404) return water;
    return SKY;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const color = scene((x + 0.5) * 512 / size, (y + 0.5) * 512 / size);
      const index = (y * size + x) * 4;
      rgba[index] = color[0];
      rgba[index + 1] = color[1];
      rgba[index + 2] = color[2];
      rgba[index + 3] = color[3];
    }
  }
  return rgba;
}

export function installManifest() {
  return {
    id: INSTALL_BASE_PATH,
    name: INSTALL_NAME,
    short_name: INSTALL_SHORT_NAME,
    lang: "en",
    start_url: INSTALL_BASE_PATH,
    scope: INSTALL_BASE_PATH,
    display: INSTALL_DISPLAY,
    display_override: [INSTALL_DISPLAY, "standalone"],
    background_color: INSTALL_THEME_COLOR,
    theme_color: INSTALL_THEME_COLOR,
    icons: INSTALL_ICONS.map(({ file, size }) => ({
      src: file,
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose: "any",
    })),
  };
}

export function installIndexHtml(bundle) {
  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">",
    `<meta name="theme-color" content="${INSTALL_THEME_COLOR}">`,
    "<meta name=\"mobile-web-app-capable\" content=\"yes\">",
    "<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">",
    "<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">",
    `<meta name="apple-mobile-web-app-title" content="${INSTALL_SHORT_NAME}">`,
    `<title>${INSTALL_NAME}</title>`,
    `<link rel="manifest" href="./${INSTALL_MANIFEST}">`,
    "<link rel=\"icon\" href=\"./icons/icon-192.png\" sizes=\"192x192\" type=\"image/png\">",
    "<link rel=\"apple-touch-icon\" href=\"./icons/icon-192.png\">",
    "</head>",
    `<body>${startupStatusHtml(bundle)}<script type="module" src="./bootstrap.js"></script></body>`,
    "</html>",
    "",
  ].join("\n");
}

async function stagedBundle(stagingDir) {
  try {
    return JSON.parse(await readFile(join(stagingDir, "installation-bundle.json"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

/** Write manifest.json, both icons, and the page that links them. */
export async function writeInstallShell(stagingDir, bundle) {
  bundle ??= await stagedBundle(stagingDir);
  const manifest = installManifest();
  await writeFile(join(stagingDir, "bootstrap.js"), await readFile(new URL("../../../../tools/pwa/product-bootstrap.mjs", import.meta.url)));
  await writeFile(join(stagingDir, INSTALL_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  for (const icon of INSTALL_ICONS) {
    const file = join(stagingDir, icon.file);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, encodePng(icon.size, icon.size, paintIcon(icon.size)));
  }
  await writeFile(join(stagingDir, "index.html"), installIndexHtml(bundle), "utf8");
  return manifest;
}

/** Fail unless the staging page is an installable fullscreen app. */
export async function assertInstallShell(stagingDir, bundle) {
  const html = await readFile(join(stagingDir, "index.html"), "utf8");
  bundle ??= await stagedBundle(stagingDir);
  if (html !== installIndexHtml(bundle)) throw new Error("index.html is not the Adventure Island install shell");
  const manifest = JSON.parse(await readFile(join(stagingDir, INSTALL_MANIFEST), "utf8"));
  const expected = installManifest();
  if (JSON.stringify(manifest) !== JSON.stringify(expected)) {
    throw new Error("manifest.json does not describe the fullscreen Adventure Island install");
  }
  for (const icon of INSTALL_ICONS) {
    const decoded = decodePng(await readFile(join(stagingDir, icon.file)));
    if (decoded.width !== icon.size || decoded.height !== icon.size) {
      throw new Error(`${icon.file} is ${decoded.width}x${decoded.height}, expected ${icon.size}`);
    }
    const corner = decoded.rgba.subarray(8, 12);
    if (corner[0] !== SKY[0] || corner[1] !== SKY[1] || corner[2] !== SKY[2] || corner[3] !== 255) {
      throw new Error(`${icon.file} does not start with the sky color`);
    }
    let shirt = false;
    for (let index = 0; index < decoded.rgba.length; index += 4) {
      if (decoded.rgba[index] === SHIRT[0] && decoded.rgba[index + 1] === SHIRT[1] && decoded.rgba[index + 2] === SHIRT[2]) {
        shirt = true;
        break;
      }
    }
    if (!shirt) throw new Error(`${icon.file} is missing the figure`);
  }
}
