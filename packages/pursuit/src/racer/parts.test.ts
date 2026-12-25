import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PartsFile } from "./parts";
import { useParts, wardrobe, wearing, type Mode } from "./wardrobe";
import { DEFAULT_AVATAR_RECIPE } from "@fitness-battle/shared";
import { recipeToLook } from "./racer-avatar";

const PARTS_BIN_PATH = resolve(
  __dirname,
  "../../../../apps/web/public/avatar/parts.bin",
);

describe("PartsFile (near / group / far LODs)", () => {
  it("unpacks all three LODs with finite vertices and valid indices across modes", () => {
    const bytes = new Uint8Array(readFileSync(PARTS_BIN_PATH));
    const file = new PartsFile(bytes);
    useParts(file);

    expect(Object.keys(file.builds)).toEqual(
      expect.arrayContaining(["regular", "broad"]),
    );

    const look = recipeToLook(DEFAULT_AVATAR_RECIPE, "Test");
    const modes: Mode[] = ["stand", "run", "ride", "drive"];
    for (const mode of modes) {
      const list = wearing(look, mode);
      expect(list.length).toBeGreaterThan(0);
      const w = wardrobe(look.build);
      for (const [, partName] of list) {
        const part = w.part(partName);
        for (const lod of ["near", "group", "far"] as const) {
          const kit = part[lod];
          expect(kit.p.length).toBeGreaterThan(0);
          expect(kit.i.length).toBeGreaterThan(0);
          expect(Number.isFinite(kit.p[0])).toBe(true);
          expect(Number.isFinite(kit.n[0])).toBe(true);
        }
        expect(part.far.i.length).toBeLessThanOrEqual(part.near.i.length);
      }
    }
  });
});
