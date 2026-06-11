import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const outputDir = new URL("../apps/desktop/build/", import.meta.url);
const brandIconUrl = new URL("../apps/web/public/brand-logo-mark.png", import.meta.url);
const brandIconPath = fileURLToPath(brandIconUrl);

await mkdir(outputDir, { recursive: true });

const png512 = await createIconPng(512);
await writeFile(new URL("icon.png", outputDir), png512);
await writeFile(new URL("icon.ico", outputDir), createIco(await createIconPngSet([16, 32, 48, 64, 128, 256])));
await writeMacIcns(outputDir);

console.log(`desktop icons generated in ${new URL(".", outputDir).pathname}`);

async function writeMacIcns(baseDir) {
  if (process.platform !== "darwin") return;

  const iconsetUrl = new URL("icon.iconset/", baseDir);
  const iconsetPath = fileURLToPath(iconsetUrl);
  const icnsPath = fileURLToPath(new URL("icon.icns", baseDir));
  await rm(iconsetUrl, { recursive: true, force: true });
  await mkdir(iconsetUrl, { recursive: true });

  const entries = [
    ["icon_16x16.png", 16],
    ["icon_16x16@2x.png", 32],
    ["icon_32x32.png", 32],
    ["icon_32x32@2x.png", 64],
    ["icon_128x128.png", 128],
    ["icon_128x128@2x.png", 256],
    ["icon_256x256.png", 256],
    ["icon_256x256@2x.png", 512],
    ["icon_512x512.png", 512],
    ["icon_512x512@2x.png", 1024]
  ];

  for (const [fileName, size] of entries) {
    await writeFile(new URL(fileName, iconsetUrl), await createIconPng(size));
  }

  const result = spawnSync("iconutil", ["-c", "icns", iconsetPath, "-o", icnsPath], {
    encoding: "utf8"
  });
  await rm(iconsetUrl, { recursive: true, force: true });

  if (result.status !== 0) {
    throw new Error(`iconutil failed: ${result.stderr || result.stdout || "unknown error"}`);
  }
}

async function createIconPngSet(sizes) {
  const images = [];
  for (const size of sizes) {
    images.push(await createIconPng(size));
  }
  return images;
}

async function createIconPng(size) {
  const tempUrl = new URL(`icon-${size}.png.tmp`, outputDir);
  const tempPath = fileURLToPath(tempUrl);
  const result = spawnSync("sips", ["-s", "format", "png", "-z", String(size), String(size), brandIconPath, "--out", tempPath], {
    encoding: "utf8"
  });

  if (result.status === 0) {
    const buffer = await readFile(tempUrl);
    await rm(tempUrl, { force: true });
    return buffer;
  }

  await rm(tempUrl, { force: true });
  return createPng(size);
}

function createPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = rowStart + 1 + x * 4;
      const pixel = colorForPixel(size, x, y);
      raw[offset] = pixel[0];
      raw[offset + 1] = pixel[1];
      raw[offset + 2] = pixel[2];
      raw[offset + 3] = pixel[3];
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr(size)),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function colorForPixel(size, x, y) {
  const corner = Math.floor(size * 0.12);
  if (isOutsideRoundedRect(size, x, y, corner)) return [0, 0, 0, 0];

  const t = y / Math.max(size - 1, 1);
  const bg = mix([16, 81, 75], [23, 107, 99], 1 - t);
  const route = isRouteMark(size, x, y);
  const letter = isLiner31Mark(size, x, y);
  const border = isBorder(size, x, y, corner);

  if (letter) return [255, 255, 255, 255];
  if (route) return [189, 216, 210, 255];
  if (border) return [231, 242, 240, 255];
  return [...bg, 255];
}

function isLiner31Mark(size, x, y) {
  const s = size / 256;
  const rx = x / s;
  const ry = y / s;
  const thick = 16;

  const l =
    inRect(rx, ry, 44, 62, thick, 128)
    || inRect(rx, ry, 44, 174, 58, thick);
  const three =
    inRect(rx, ry, 112, 62, 56, thick)
    || inRect(rx, ry, 112, 118, 52, thick)
    || inRect(rx, ry, 112, 174, 56, thick)
    || inRect(rx, ry, 158, 78, thick, 42)
    || inRect(rx, ry, 158, 134, thick, 42);
  const one =
    inRect(rx, ry, 206, 62, thick, 128)
    || inRect(rx, ry, 184, 78, 34, thick);
  return l || three || one;
}

function isRouteMark(size, x, y) {
  const s = size / 256;
  const rx = x / s;
  const ry = y / s;
  return isDiagonal(rx, ry, 46, 214, 164, -38, 10)
    || inCircle(rx, ry, 48, 214, 8)
    || inCircle(rx, ry, 210, 176, 8);
}

function isBorder(size, x, y, corner) {
  const inset = Math.max(3, Math.floor(size * 0.018));
  return !isOutsideRoundedRect(size - inset * 2, x - inset, y - inset, Math.max(1, corner - inset))
    && isOutsideRoundedRect(size - inset * 4, x - inset * 2, y - inset * 2, Math.max(1, corner - inset * 2));
}

function isOutsideRoundedRect(size, x, y, radius) {
  if (x < 0 || y < 0 || x >= size || y >= size) return true;
  const innerLeft = radius;
  const innerRight = size - radius - 1;
  const innerTop = radius;
  const innerBottom = size - radius - 1;
  if ((x >= innerLeft && x <= innerRight) || (y >= innerTop && y <= innerBottom)) return false;
  const cx = x < innerLeft ? innerLeft : innerRight;
  const cy = y < innerTop ? innerTop : innerBottom;
  return (x - cx) ** 2 + (y - cy) ** 2 > radius ** 2;
}

function isDiagonal(x, y, startX, startY, width, height, thickness) {
  const progress = (x - startX) / width;
  if (progress < 0 || progress > 1) return false;
  const expectedY = startY + progress * height;
  return Math.abs(y - expectedY) <= thickness / 2;
}

function inRect(x, y, left, top, width, height) {
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

function inCircle(x, y, cx, cy, radius) {
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function mix(left, right, ratio) {
  return left.map((value, index) => Math.round(value * ratio + right[index] * (1 - ratio)));
}

function ihdr(size) {
  const buffer = Buffer.alloc(13);
  buffer.writeUInt32BE(size, 0);
  buffer.writeUInt32BE(size, 4);
  buffer[8] = 8;
  buffer[9] = 6;
  buffer[10] = 0;
  buffer[11] = 0;
  buffer[12] = 0;
  return buffer;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function createIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;
  for (const image of images) {
    const size = readPngSize(image);
    const entry = Buffer.alloc(16);
    entry[0] = size === 256 ? 0 : size;
    entry[1] = size === 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += image.length;
  }

  return Buffer.concat([header, ...entries, ...images]);
}

function readPngSize(buffer) {
  return buffer.readUInt32BE(16);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
