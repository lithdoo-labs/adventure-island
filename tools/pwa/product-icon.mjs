import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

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

// CMS079 inventory icons, losslessly decoded from info/icon. Keep the pixel grid
// intact and share one artwork selection across the web and Android packagers.
const artwork = {
  "boss-battle": { file: "zakum-helmet-1002357.png", light: [244, 147, 60], dark: [74, 16, 37] },
  "world-travel": { file: "return-scroll-2030000.png", light: [72, 217, 224], dark: [17, 49, 103] },
};

export function paintIcon(size, productId, layer = "full") {
  if (!Number.isInteger(size) || size < 16) throw new TypeError("icon size must be an integer >= 16");
  if (!Object.hasOwn(artwork, productId)) throw new TypeError("Unknown icon product " + productId);
  const { file, light, dark } = artwork[productId];
  const sprite = decodePng(readFileSync(new URL("./icons/" + file, import.meta.url)));
  // The Android mask exposes the central 72 dp of a 108 dp adaptive layer.
  const visible = layer === "full" ? size : size * 2 / 3;
  const scale = visible * 0.75 / sprite.width;
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2, dy = y + 0.5 - size / 2;
      const radius = Math.hypot(dx, dy + visible * 0.07) / (visible * 0.72);
      const shade = Math.min(1, radius ** 1.4);
      const sx = Math.floor(dx / scale + sprite.width / 2);
      const sy = Math.floor(dy / scale + sprite.height / 2);
      const i = (sy * sprite.width + sx) * 4, out = (y * size + x) * 4;
      const alpha = layer !== "background" && sx >= 0 && sx < sprite.width && sy >= 0 && sy < sprite.height ? sprite.rgba[i + 3] / 255 : 0;
      if (layer === "foreground") {
        if (alpha) sprite.rgba.copy(rgba, out, i, i + 4);
        continue;
      }
      for (let c = 0; c < 3; c++) {
        const background = light[c] + (dark[c] - light[c]) * shade;
        rgba[out + c] = Math.round(alpha ? background + alpha * (sprite.rgba[i + c] - background) : background);
      }
      rgba[out + 3] = 255;
    }
  }
  return rgba;
}
