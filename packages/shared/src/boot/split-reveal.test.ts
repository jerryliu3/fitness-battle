import { describe, expect, it } from "vitest";
import { advanceSplitReveal, splitRevealSvg, SPLIT_REVEAL_END, SPLIT_REVEAL_HOLD } from "./split-reveal";

describe("split reveal", () => {
  it("stops at the fully grown route until the destination is ready", () => {
    expect(advanceSplitReveal(0, 10_000, false)).toBe(SPLIT_REVEAL_HOLD);
    expect(advanceSplitReveal(SPLIT_REVEAL_HOLD, 1000, false)).toBe(SPLIT_REVEAL_HOLD);
    const exiting = advanceSplitReveal(SPLIT_REVEAL_HOLD, 16, true);
    expect(exiting).toBeGreaterThan(SPLIT_REVEAL_HOLD);
    expect(advanceSplitReveal(exiting, 1000, false)).toBe(SPLIT_REVEAL_END);
  });

  it("draws the centered trail only after the cut and opens a transparent seam", () => {
    expect(splitRevealSvg(270, 440, 1100, 0, "test")).not.toContain("test-trail");
    const held = splitRevealSvg(270, 440, SPLIT_REVEAL_HOLD, 0, "test");
    expect(held).toContain("Q135 ");
    expect(held).toContain("135 452");
    expect(held).toContain('gradientUnits="userSpaceOnUse"');
    expect(splitRevealSvg(270, 440, SPLIT_REVEAL_END - 150, 0, "test")).toContain("V440 M");
    expect(splitRevealSvg(270, 440, SPLIT_REVEAL_END, 0, "test")).not.toContain("<rect");
  });
});
