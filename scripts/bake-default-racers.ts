import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { avatarRecipeForIndex } from "../packages/shared/src/avatar-recipe";
import { PartsFile } from "../packages/pursuit/src/racer/parts";
import { useParts } from "../packages/pursuit/src/racer/wardrobe";
import { bakeRacerGlb } from "../packages/pursuit/src/racer/bake-glb";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PARTS_BIN = resolve(__dirname, "../apps/web/public/avatar/parts.bin");
const OUT_DIR = resolve(__dirname, "../apps/mobile/assets/racers");
const PRESET_COUNT = 4;

mkdirSync(OUT_DIR, { recursive: true });
for (const file of readdirSync(OUT_DIR)) {
  if (file.endsWith(".glb")) rmSync(resolve(OUT_DIR, file), { force: true });
}

useParts(new PartsFile(new Uint8Array(readFileSync(PARTS_BIN))));

let totalBytes = 0;
for (let i = 0; i < PRESET_COUNT; i++) {
  const recipe = avatarRecipeForIndex(i);
  const stand = bakeRacerGlb(recipe, { mode: "stand", phase: 0, detail: "far" });
  const run = bakeRacerGlb(recipe, { mode: "run", phase: 0.14, detail: "far" });
  writeFileSync(resolve(OUT_DIR, `racer${i}_stand.glb`), stand);
  writeFileSync(resolve(OUT_DIR, `racer${i}_run.glb`), run);
  totalBytes += stand.byteLength + run.byteLength;
  console.log(
    `Baked racer${i}_{stand,run}.glb (${(stand.byteLength / 1024).toFixed(1)} KB / ${(run.byteLength / 1024).toFixed(1)} KB)`,
  );
}
console.log(
  `Total: ${PRESET_COUNT} presets × 2 poses = ${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
);
