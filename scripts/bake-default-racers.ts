import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { avatarRecipeForIndex } from "../packages/shared/src/avatar-recipe";
import { PartsFile } from "../packages/pursuit/src/racer/parts";
import { useParts } from "../packages/pursuit/src/racer/wardrobe";
import { bakeRacerGlb } from "../packages/pursuit/src/racer/bake-glb";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PARTS_BIN = resolve(__dirname, "../apps/web/public/avatar/parts.bin");
const OUT_DIR = resolve(__dirname, "../apps/mobile/assets/racers");
mkdirSync(OUT_DIR, { recursive: true });

useParts(new PartsFile(new Uint8Array(readFileSync(PARTS_BIN))));

const phases = [0.12, 0.37, 0.62, 0.87, 0.22, 0.72];
for (let i = 0; i < 6; i++) {
  const glb = bakeRacerGlb(avatarRecipeForIndex(i), {
    mode: "run",
    phase: phases[i],
    detail: "far",
  });
  const outPath = resolve(OUT_DIR, `racer${i}.glb`);
  writeFileSync(outPath, glb);
  console.log(`Baked racer${i}.glb (${(glb.byteLength / 1024).toFixed(1)} KB)`);
}
