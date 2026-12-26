#!/usr/bin/env node
/**
 * Generates rich, tileable 256×256 architectural facade PNG sprites for native
 * `@rnmapbox/maps` `<Images>` + `<FillExtrusionLayer>` (`fill-extrusion-pattern`).
 * Mirrors avatar-race-app 2's warm toy architectural look: sunlit plaster/terracotta
 * walls, recessed window sills, sky-reflecting gradient glass + warm lit windows,
 * shutters, balconies, striped shop awnings, and reflective curtain-wall towers.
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
  ihdr[8] = 8;
  ihdr[9] = 6;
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
function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}
function shade(rgb, delta) {
  return rgb.map((v) => Math.max(0, Math.min(255, Math.round(v + delta))));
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
function fillGradY(buf, w, h, x0, y0, rw, rh, topRgb, botRgb) {
  const sx = Math.max(0, Math.floor(x0)), sy = Math.max(0, Math.floor(y0));
  const ex = Math.min(w, Math.ceil(x0 + rw)), ey = Math.min(h, Math.ceil(y0 + rh));
  const span = Math.max(1, ey - sy - 1);
  for (let y = sy; y < ey; y++) {
    const rgb = mix(topRgb, botRgb, (y - sy) / span);
    for (let x = sx; x < ex; x++) {
      const i = (y * w + x) * 4;
      buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
    }
  }
}

const HOME_WALLS = ["#f0e1c8", "#dfc7ae", "#d4987e", "#e5e3d2"];
const TOWER_WALLS = ["#7ea8cc", "#97bdd4", "#7092ba"];
const TRIM = hexRgb("#fffaf0");
const RECESS = hexRgb("#5a5159");
const GLASS_SKY = hexRgb("#95c7e6");
const GLASS_DEEP = hexRgb("#4f7da8");
const WARM_TOP = hexRgb("#ffe6a8");
const WARM_BOT = hexRgb("#e8b86b");
const DOOR_TINTS = ["#b0514a", "#476c9c", "#4e826b", "#8a5d42"].map(hexRgb);
const SHUTTER_TINTS = ["#557860", "#4d6785", "#945749", "#6a647a"].map(hexRgb);
const IRON = hexRgb("#3b3f4a");

function paintHome(variant, kind) {
  const w = 256, h = 256;
  const buf = Buffer.alloc(w * h * 4);
  const wall = hexRgb(HOME_WALLS[variant % HOME_WALLS.length]);
  fillGradY(buf, w, h, 0, 0, w, h, shade(wall, 6), shade(wall, -8));

  const cols = 4;
  const rows = kind === "home" ? 4 : 1;
  const cw = w / cols, ch = h / rows;

  for (let r = 0; r < rows; r++) {
    const ry = r * ch;
    // Crisp floor cornice ledge + drop shadow
    fillRect(buf, w, h, 0, ry, w, 4, TRIM);
    fillRect(buf, w, h, 0, ry + 4, w, 3, shade(wall, -26));

    // Ground-floor stone plinth for doors & huts
    if (kind !== "home") {
      fillRect(buf, w, h, 0, h - 22, w, 22, shade(wall, -22));
      fillRect(buf, w, h, 0, h - 24, w, 2, shade(wall, -38));
    }

    for (let c = 0; c < cols; c++) {
      const x = c * cw, y = ry;
      const isDoor = kind !== "home" && (c + variant) % 4 === 0;
      const isShop = kind === "door" && variant % 2 === 1 && !isDoor;

      if (isShop) {
        // Warm illuminated shopfront + striped awning
        fillRect(buf, w, h, x + 6, y + 66, cw - 12, ch - 92, RECESS);
        fillGradY(buf, w, h, x + 10, y + 70, cw - 20, ch - 100, WARM_TOP, WARM_BOT);
        fillRect(buf, w, h, x + cw / 2 - 2, y + 70, 4, ch - 100, TRIM);
        // Striped awning
        const awnColor = DOOR_TINTS[variant % DOOR_TINTS.length];
        fillRect(buf, w, h, x + 4, y + 32, cw - 8, 30, awnColor);
        for (let s = 0; s < cw - 8; s += 14) {
          fillRect(buf, w, h, x + 4 + s, y + 32, 7, 30, TRIM);
        }
        fillRect(buf, w, h, x + 4, y + 62, cw - 8, 5, shade(awnColor, -40));
      } else if (isDoor) {
        // Framed entryway with transom light
        fillRect(buf, w, h, x + 12, y + 54, cw - 24, ch - 54, TRIM);
        fillRect(buf, w, h, x + 16, y + 58, cw - 32, ch - 58, DOOR_TINTS[variant % DOOR_TINTS.length]);
        fillGradY(buf, w, h, x + 20, y + 64, cw - 40, 30, GLASS_SKY, GLASS_DEEP);
        fillRect(buf, w, h, x + 20, y + 104, cw - 40, 4, shade(DOOR_TINTS[variant % DOOR_TINTS.length], -30));
      } else {
        const padX = 14;
        const padY = kind === "home" ? 12 : 52;
        const winW = cw - padX * 2;
        const winH = kind === "home" ? ch - 24 : ch - 96;

        // Shutters on variants 1 and 2
        if ((variant === 1 || variant === 2) && kind === "home") {
          const sh = SHUTTER_TINTS[variant % SHUTTER_TINTS.length];
          fillRect(buf, w, h, x + 4, y + padY, 8, winH, sh);
          fillRect(buf, w, h, x + cw - 12, y + padY, 8, winH, sh);
        }
        // Outer trim + dark recess
        fillRect(buf, w, h, x + padX - 3, y + padY - 3, winW + 6, winH + 6, TRIM);
        fillRect(buf, w, h, x + padX - 1, y + padY - 1, winW + 2, winH + 2, RECESS);

        // Warm lit interior on ~25% of panes, reflective sky glass on the rest
        const warmLit = (r * 3 + c * 5 + variant) % 4 === 0;
        if (warmLit) {
          fillGradY(buf, w, h, x + padX, y + padY, winW, winH, WARM_TOP, WARM_BOT);
        } else {
          fillGradY(buf, w, h, x + padX, y + padY, winW, winH, GLASS_SKY, GLASS_DEEP);
        }
        // Crisp window mullions
        fillRect(buf, w, h, x + cw / 2 - 1, y + padY, 3, winH, TRIM);
        fillRect(buf, w, h, x + padX, y + padY + Math.round(winH * 0.48), winW, 3, TRIM);
        // Window sill ledge + shadow
        fillRect(buf, w, h, x + padX - 5, y + padY + winH + 2, winW + 10, 4, TRIM);
        fillRect(buf, w, h, x + padX - 4, y + padY + winH + 6, winW + 8, 2, shade(wall, -30));

        // Subtle Juliet balcony railing on variant 0 upper floors
        if (variant === 0 && kind === "home") {
          fillRect(buf, w, h, x + padX - 4, y + padY + winH - 10, winW + 8, 2, IRON);
          for (let b = 0; b <= winW + 6; b += 6) {
            fillRect(buf, w, h, x + padX - 4 + b, y + padY + winH - 10, 2, 12, IRON);
          }
        }
      }
    }
  }
  return encodePng(w, h, buf);
}

function paintTower(variant, kind) {
  const w = 256, h = 256;
  const buf = Buffer.alloc(w * h * 4);
  const base = hexRgb(TOWER_WALLS[variant % TOWER_WALLS.length]);
  const frame = shade(base, -42);
  fillRect(buf, w, h, 0, 0, w, h, frame);

  const cols = 4, rows = kind === "tower" ? 4 : 1;
  const cw = w / cols, ch = h / rows;
  for (let r = 0; r < rows; r++) {
    // Structural spandrel band
    fillRect(buf, w, h, 0, r * ch, w, 8, shade(base, -26));
    for (let c = 0; c < cols; c++) {
      const px = c * cw + 4;
      const py = r * ch + 10;
      const pw = cw - 8;
      const ph = ch - 14;
      if (kind === "lobby") {
        fillGradY(buf, w, h, px, py + 12, pw, ph - 12, WARM_TOP, WARM_BOT);
      } else {
        const shift = (((r * 3 + c + variant) % 3) - 1) * 16;
        const lit = (r * 5 + c * 3 + variant) % 7 === 0;
        if (lit) {
          fillGradY(buf, w, h, px, py, pw, ph, WARM_TOP, mix(base, WARM_BOT, 0.65));
        } else {
          fillGradY(buf, w, h, px, py, pw, ph, shade(base, shift + 24), shade(base, shift - 14));
        }
      }
    }
  }
  return encodePng(w, h, buf);
}

const files = [];
let totalBytes = 0;
for (let i = 0; i < 4; i++) {
  for (const kind of ["home", "door", "hut"]) {
    const name = `${kind}${i}.png`;
    const png = paintHome(i, kind);
    writeFileSync(resolve(OUT_DIR, name), png);
    totalBytes += png.byteLength;
    files.push(name);
  }
}
for (let i = 0; i < 3; i++) {
  for (const kind of ["tower", "lobby"]) {
    const name = `${kind}${i}.png`;
    const png = paintTower(i, kind);
    writeFileSync(resolve(OUT_DIR, name), png);
    totalBytes += png.byteLength;
    files.push(name);
  }
}
console.log(`Baked ${files.length} facade sprites (${(totalBytes / 1024).toFixed(1)} KB) into ${OUT_DIR}`);
