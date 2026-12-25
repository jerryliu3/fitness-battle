#!/usr/bin/env node
/**
 * Generates compact, tileable architectural facade PNG sprites for native
 * `@rnmapbox/maps` `<Images>` + `<FillExtrusionLayer>` (`fill-extrusion-pattern`).
 * Zero external dependencies — uses built-in Node `zlib` to encode crisp RGBA PNGs.
 *
 * Run: `node scripts/bake-facade-sprites.mjs`
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, "../apps/mobile/assets/facades");
mkdirSync(OUT_DIR, { recursive: true });

// Minimal CRC32 + PNG encoder (RGBA 8-bit)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}
function fillRect(buf, w, h, x0, y0, rw, rh, rgb) {
  const sx = Math.max(0, Math.floor(x0)), sy = Math.max(0, Math.floor(y0));
  const ex = Math.min(w, Math.ceil(x0 + rw)), ey = Math.min(h, Math.ceil(y0 + rh));
  for (let y = sy; y < ey; y++) {
    for (let x = sx; x < ex; x++) {
      const i = (y * w + x) * 4;
      buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
    }
  }
}

const HOME_WALLS = ["#e9dcc6", "#d9c9b4", "#c98f78", "#f1e8d8"];
const TOWER_WALLS = ["#8fb4d0", "#a8c6d8", "#7f9fc4"];
const TRIM = hexRgb("#fffaf0");
const GLASS_A = hexRgb("#6d9fc6");
const GLASS_B = hexRgb("#a3cde6");
const LOBBY_WARM = hexRgb("#f2d9a8");
const DOOR_TINTS = ["#a4504a", "#4a6d9c", "#5a8a74", "#8a5f45"].map(hexRgb);
const SHUTTER = hexRgb("#5d7a63");

function paintHome(variant, kind) {
  const w = 128, h = 128;
  const buf = Buffer.alloc(w * h * 4);
  const wall = hexRgb(HOME_WALLS[variant % HOME_WALLS.length]);
  fillRect(buf, w, h, 0, 0, w, h, wall);

  const cols = 4;
  const rows = kind === "home" ? 4 : 1;
  const cw = w / cols, ch = h / rows;

  for (let r = 0; r < rows; r++) {
    // Subtle cornice / floor ledge line
    fillRect(buf, w, h, 0, r * ch, w, 2, wall.map((v) => Math.max(0, v - 22)));
    for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * ch;
      const isDoor = kind !== "home" && (c + variant) % 4 === 0;
      const isShop = kind === "door" && variant % 2 === 1;
      if (isShop) {
        // Shopfront window + striped awning
        fillRect(buf, w, h, x + 3, y + 36, cw - 6, ch - 46, LOBBY_WARM);
        fillRect(buf, w, h, x + 2, y + 14, cw - 4, 16, DOOR_TINTS[variant % DOOR_TINTS.length]);
        for (let s = 0; s < cw - 4; s += 8) fillRect(buf, w, h, x + 2 + s, y + 14, 4, 16, TRIM);
      } else if (isDoor) {
        fillRect(buf, w, h, x + 7, y + 28, cw - 14, ch - 28, TRIM);
        fillRect(buf, w, h, x + 9, y + 30, cw - 18, ch - 30, DOOR_TINTS[variant % DOOR_TINTS.length]);
        fillRect(buf, w, h, x + 11, y + 34, cw - 22, 16, GLASS_B);
      } else {
        const padX = 7, padY = kind === "home" ? 6 : 26;
        const winH = kind === "home" ? ch - 12 : ch - 44;
        if (variant === 2 && kind === "home") {
          fillRect(buf, w, h, x + 2, y + padY, 4, winH, SHUTTER);
          fillRect(buf, w, h, x + cw - 6, y + padY, 4, winH, SHUTTER);
        }
        fillRect(buf, w, h, x + padX - 2, y + padY - 2, cw - padX * 2 + 4, winH + 4, TRIM);
        const glass = (r + c + variant) % 3 === 0 ? GLASS_B : GLASS_A;
        fillRect(buf, w, h, x + padX, y + padY, cw - padX * 2, winH, glass);
        // Window mullion
        fillRect(buf, w, h, x + cw / 2 - 1, y + padY, 2, winH, TRIM);
        fillRect(buf, w, h, x + padX, y + padY + winH / 2 - 1, cw - padX * 2, 2, TRIM);
      }
    }
  }
  return encodePng(w, h, buf);
}

function paintTower(variant, kind) {
  const w = 128, h = 128;
  const buf = Buffer.alloc(w * h * 4);
  const wall = hexRgb(TOWER_WALLS[variant % TOWER_WALLS.length]);
  const frame = wall.map((v) => Math.max(0, v - 30));
  fillRect(buf, w, h, 0, 0, w, h, frame);

  const cols = 4, rows = kind === "tower" ? 4 : 1;
  const cw = w / cols, ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = kind === "lobby"
        ? LOBBY_WARM
        : wall.map((v) => Math.min(255, v + (((r * 3 + c + variant) % 3) - 1) * 14));
      fillRect(buf, w, h, c * cw + 2, r * ch + 4, cw - 4, ch - 8, shade);
    }
  }
  return encodePng(w, h, buf);
}

const files = [];
for (let i = 0; i < 4; i++) {
  for (const kind of ["home", "door", "hut"]) {
    const name = `${kind}${i}.png`;
    writeFileSync(resolve(OUT_DIR, name), paintHome(i, kind));
    files.push(name);
  }
}
for (let i = 0; i < 3; i++) {
  for (const kind of ["tower", "lobby"]) {
    const name = `${kind}${i}.png`;
    writeFileSync(resolve(OUT_DIR, name), paintTower(i, kind));
    files.push(name);
  }
}
console.log(`Baked ${files.length} facade sprites into ${OUT_DIR}`);
