import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR_RECIPE, avatarRecipeForIndex } from "@fitness-battle/shared";
import { PartsFile } from "./parts";
import { useParts } from "./wardrobe";
import {
  HYBRID_STRIDE_FRAMES,
  bakeRacerGlb,
  bakeRacerStrideFrames,
} from "./bake-glb";

const PARTS_BIN_PATH = resolve(
  __dirname,
  "../../../../apps/web/public/avatar/parts.bin",
);

describe("bakeRacerGlb", () => {
  it("emits a valid compact glTF 2.0 binary with POSITION, NORMAL, and U8 COLOR_0", () => {
    const bytes = new Uint8Array(readFileSync(PARTS_BIN_PATH));
    useParts(new PartsFile(bytes));

    const glb = bakeRacerGlb(DEFAULT_AVATAR_RECIPE, {
      mode: "run",
      phase: 0.14,
      detail: "far",
    });

    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67); // "glTF"
    expect(view.getUint32(4, true)).toBe(2); // version 2
    expect(view.getUint32(8, true)).toBe(glb.byteLength);
    expect(glb.byteLength % 4).toBe(0);
    // Compact size budget for mobile Mapbox ModelLayer (U8 COLOR_0 stays under 120 KB)
    expect(glb.byteLength).toBeGreaterThan(2_000);
    expect(glb.byteLength).toBeLessThan(120_000);

    const jsonLen = view.getUint32(12, true);
    const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen));
    const parsed = JSON.parse(jsonText);
    expect(parsed.asset.version).toBe("2.0");
    expect(parsed.materials[0]).toMatchObject({
      alphaMode: "OPAQUE",
      doubleSided: true,
    });
    expect(parsed.meshes[0].primitives[0].attributes).toEqual({
      POSITION: 0,
      NORMAL: 1,
      COLOR_0: 2,
    });
    expect(parsed.accessors[0].count).toBeGreaterThan(50);
    expect(parsed.accessors[2]).toMatchObject({
      componentType: 5121,
      normalized: true,
      type: "VEC4",
    });

    // Ensure cycling mode also bakes cleanly (includes bike mesh!)
    const rideGlb = bakeRacerGlb(avatarRecipeForIndex(1), {
      mode: "ride",
      phase: 0.25,
      detail: "far",
    });
    expect(rideGlb.byteLength).toBeGreaterThan(glb.byteLength);
  });

  it("bakes an 8-frame running stride cycle with distinct limb poses per frame", () => {
    const bytes = new Uint8Array(readFileSync(PARTS_BIN_PATH));
    useParts(new PartsFile(bytes));

    const frames = bakeRacerStrideFrames(DEFAULT_AVATAR_RECIPE, {
      mode: "run",
      detail: "far",
    });
    expect(frames).toHaveLength(HYBRID_STRIDE_FRAMES);
    for (const frame of frames) {
      expect(frame.byteLength % 4).toBe(0);
      expect(frame.byteLength).toBeLessThan(120_000);
    }
    // Frame 0 (left strike) and Frame 2 (flight/drive) must have distinct geometry bytes
    const diffCount = frames[0]!.reduce(
      (acc, b, i) => acc + (b !== frames[2]![i] ? 1 : 0),
      0,
    );
    expect(diffCount).toBeGreaterThan(500);
  });
});
