import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { avatarRecipeForIndex } from "../packages/shared/src/avatar-recipe";
import { PartsFile } from "../packages/pursuit/src/racer/parts";
import { useParts } from "../packages/pursuit/src/racer/wardrobe";
import { bakeRacerRmesh, HYBRID_RMESH_RUN_FRAMES } from "../packages/pursuit/src/racer/bake-glb";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PARTS_BIN = resolve(__dirname, "../apps/web/public/avatar/parts.bin");
const OUT_DIR = resolve(__dirname, "../apps/mobile/assets/racers");
const PRESET_COUNT = 4;

mkdirSync(OUT_DIR, { recursive: true });
for (const file of readdirSync(OUT_DIR)) {
  if (file.endsWith(".glb") || file.endsWith(".rmesh")) rmSync(resolve(OUT_DIR, file), { force: true });
}

useParts(new PartsFile(new Uint8Array(readFileSync(PARTS_BIN))));

let totalBytes = 0;
for (let i = 0; i < PRESET_COUNT; i++) {
  const recipe = avatarRecipeForIndex(i);
  const pack = bakeRacerRmesh(recipe, { runFrameCount: HYBRID_RMESH_RUN_FRAMES, detail: "far" });
  writeFileSync(resolve(OUT_DIR, `racer${i}.rmesh`), pack);
  totalBytes += pack.byteLength;
  console.log(
    `Baked racer${i}.rmesh (${(pack.byteLength / 1024).toFixed(1)} KB, 1 stand + ${HYBRID_RMESH_RUN_FRAMES} run frames)`,
  );
}
console.log(
  `Total: ${PRESET_COUNT} presets = ${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
);
