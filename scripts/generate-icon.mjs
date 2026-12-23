import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "resources");

// Exact geometry and tokens from src/styles/desk.css (.brand-mark) and src/styles/index.css.
const VIEWBOX = 29;
const CORNER_RADIUS = 5;
const BG = [0xf4, 0xc3, 0x6c]; // --primary: #f4c36c
const FG = [0x23, 0x1b, 0x10]; // --primary-foreground: #231b10
const BARS = [
  { x: 5.5, y: 10.5, w: 3, h: 8 },
  { x: 10.5, y: 8, w: 3, h: 13 },
  { x: 15.5, y: 9.5, w: 3, h: 10 },
  { x: 20.5, y: 6, w: 3, h: 17 },
];

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const PNG_SIZE = 512;

function roundedRectCoverage(px, py, size, radius) {
  // Exact rounded-box SDF with 8x8 supersampling near the rounded corners.
  const half = size / 2;
  const inner = half - radius;
  const inHoriz = px >= radius && px + 1 <= size - radius;
  const inVert = py >= radius && py + 1 <= size - radius;
  if (inHoriz || inVert) return 1;

  const samples = 8;
  const r2 = radius * radius;
  let inside = 0;
  for (let sy = 0; sy < samples; sy++) {
    const dy = Math.max(Math.abs(py + (sy + 0.5) / samples - half) - inner, 0);
    for (let sx = 0; sx < samples; sx++) {
      const dx = Math.max(Math.abs(px + (sx + 0.5) / samples - half) - inner, 0);
      if (dx * dx + dy * dy <= r2) inside++;
    }
  }
  return inside / (samples * samples);
}

function boxCoverage(px, py, x0, y0, x1, y1) {
  const ox = Math.max(0, Math.min(px + 1, x1) - Math.max(px, x0));
  const oy = Math.max(0, Math.min(py + 1, y1) - Math.max(py, y0));
  return ox * oy;
}

function renderRgba(size) {
  const scale = size / VIEWBOX;
  const radius = CORNER_RADIUS * scale;
  const scaledBars = BARS.map((b) => [
    b.x * scale,
    b.y * scale,
    (b.x + b.w) * scale,
    (b.y + b.h) * scale,
  ]);

  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mask = roundedRectCoverage(x, y, size, radius);
      if (mask <= 0) continue;

      let fg = 0;
      for (let i = 0; i < scaledBars.length; i++) {
        const [x0, y0, x1, y1] = scaledBars[i];
        fg += boxCoverage(x, y, x0, y0, x1, y1);
      }
      if (fg > 1) fg = 1;

      const inv = 1 - fg;
      const r = Math.round(BG[0] * inv + FG[0] * fg);
      const g = Math.round(BG[1] * inv + FG[1] * fg);
      const b = Math.round(BG[2] * inv + FG[2] * fg);
      const a = Math.round(mask * 255);

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return buf;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  for (let i = 0; i < entries.length; i++) {
    const { size, png } = entries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0; // color count
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
  }

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

mkdirSync(outDir, { recursive: true });

const trayPng = encodePng(PNG_SIZE, renderRgba(PNG_SIZE));
writeFileSync(join(outDir, "tray.png"), trayPng);

const icoEntries = ICO_SIZES.map((size) => ({
  size,
  png: encodePng(size, renderRgba(size)),
}));
writeFileSync(join(outDir, "tray.ico"), encodeIco(icoEntries));

console.log(`Generated resources/tray.png (${PNG_SIZE}x${PNG_SIZE}, ${trayPng.length} B)`);
console.log(`Generated resources/tray.ico (${ICO_SIZES.join(", ")} px, ${icoEntries.reduce((n, e) => n + e.png.length, 0) + 6 + 16 * icoEntries.length} B)`);
