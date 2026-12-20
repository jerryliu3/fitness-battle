/**
 * One-off maintenance: convert indexed PNG portrait layers to truecolor RGBA
 * so skin tones and edges stay smooth when scaled. Re-run after replacing source art.
 *
 *   node apps/web/scripts/reencode-portrait-art.mjs [--write]
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const artPath = join(root, "packages/shared/src/portrait-art.ts");
const write = process.argv.includes("--write");

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = createRequire(require.resolve("next/package.json"))("sharp");
} catch {
  sharp = (await import(join("/tmp/portrait-tool/node_modules/sharp/lib/index.js"))).default;
}

const { portraitArt } = await import(join(root, "packages/shared/src/portrait-art.ts"));

const next = [[], []];
for (let face = 0; face < 2; face++) {
  next[face] = [];
  for (let activity = 0; activity < 5; activity++) {
    next[face][activity] = [];
    for (let tone = 0; tone < 8; tone++) {
      const input = Buffer.from(portraitArt[face][activity][tone], "base64");
      const output = await sharp(input).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();
      const meta = await sharp(output).metadata();
      if (meta.width !== 256 || meta.height !== 256 || meta.palette) {
        throw new Error(`Unexpected output for ${face}/${activity}/${tone}: ${JSON.stringify(meta)}`);
      }
      next[face][activity][tone] = output.toString("base64");
    }
  }
}

const lines = [
  "/** Portrait character layers (256×256 RGBA). Regenerate with `node apps/web/scripts/reencode-portrait-art.mjs --write`. */",
  "export const portraitArt: string[][][] = [",
];
for (let face = 0; face < 2; face++) {
  lines.push("  [");
  for (let activity = 0; activity < 5; activity++) {
    lines.push("    [");
    for (let tone = 0; tone < 8; tone++) {
      lines.push(`      ${JSON.stringify(next[face][activity][tone])},`);
    }
    lines.push("    ],");
  }
  lines.push("  ],");
}
lines.push("];", "");
const out = lines.join("\n");

if (!write) {
  console.log(`Dry run: would write ${artPath} (${Buffer.byteLength(out, "utf8")} bytes)`);
} else {
  writeFileSync(artPath, out);
  console.log(`Wrote ${artPath}`);
}