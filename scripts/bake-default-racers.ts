import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { avatarRecipeForIndex } from "../packages/shared/src/avatar-recipe";
import { PartsFile } from "../packages/pursuit/src/racer/parts";
import { useParts } from "../packages/pursuit/src/racer/wardrobe";
import {
  HYBRID_STRIDE_FRAMES,
  bakeRacerStrideFrames,
} from "../packages/pursuit/src/racer/bake-glb";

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
  const frames = bakeRacerStrideFrames(avatarRecipeForIndex(i), {
    mode: "run",
    detail: "far",
    frameCount: HYBRID_STRIDE_FRAMES,
  });
  frames.forEach((glb, f) => {
    const outPath = resolve(OUT_DIR, `racer${i}_f${f}.glb`);
    writeFileSync(outPath, glb);
    totalBytes += glb.byteLength;
  });
  console.log(
    `Baked racer${i}_f0..${frames.length - 1}.glb (~${(frames[0]!.byteLength / 1024).toFixed(1)} KB/frame)`,
  );
}
console.log(
  `Total: ${PRESET_COUNT} presets × ${HYBRID_STRIDE_FRAMES} frames = ${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
);
