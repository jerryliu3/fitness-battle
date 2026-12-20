import { describe, expect, it } from "vitest";
import {
  advanceSplitReveal,
  splitRevealSvg,
  SPLIT_REVEAL_ARROW,
  SPLIT_REVEAL_CUT_RING,
  SPLIT_REVEAL_END,
  SPLIT_REVEAL_HOLD,
  SPLIT_REVEAL_LAUNCH_STRIKE_AT,
} from "./split-reveal";

describe("split reveal", () => {
  it("stops at the fully grown route until the destination is ready", () => {
    expect(advanceSplitReveal(0, 10_000, false)).toBe(SPLIT_REVEAL_HOLD);
    expect(advanceSplitReveal(SPLIT_REVEAL_HOLD, 1000, false)).toBe(SPLIT_REVEAL_HOLD);
    const exiting = advanceSplitReveal(SPLIT_REVEAL_HOLD, 16, true);
    expect(exiting).toBeGreaterThan(SPLIT_REVEAL_HOLD);
    expect(advanceSplitReveal(exiting, 1000, false)).toBe(SPLIT_REVEAL_END);
  });

  it("keeps the launch strike on the completed mark before trail or post-cut exit", () => {
    const launch = splitRevealSvg(270, 440, SPLIT_REVEAL_LAUNCH_STRIKE_AT, 0, "launch");
    expect(launch).not.toContain("-trail");
    expect(launch).toContain(SPLIT_REVEAL_ARROW);
    expect(launch).toContain("A81.45 81.45");
  });

  it("clears the logo before the camera rolls up from the diagonal", () => {
    const render = (time: number) => splitRevealSvg(270, 440, time, 0, "test");
    expect(render(650)).toMatch(/test-uncut"><rect x="1\d\d/);
    expect(render(1000)).toMatch(/rotate\(0\) scale\(0.62\) translate\(-180 -7\)/);
    expect(render(1800)).toMatch(/rotate\(-45\) scale\(0.62\) translate\(-180 -7\)/);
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

  it("uses crisp vector arcs and straight arrow edges instead of raster pixel steps", () => {
    expect(SPLIT_REVEAL_CUT_RING).toContain("A81.45 81.45");
    expect(SPLIT_REVEAL_CUT_RING).toContain("A57.26 57.26");
    expect(SPLIT_REVEAL_ARROW).toBe("M137 30.5L179 8L159.5 53L167 22Z");
  });

  it("renders dark mode background and ring colors when requested", () => {
    const startDark = splitRevealSvg(270, 440, 650, 0, "test", "dark");
    expect(startDark).toContain('fill="#0b0c10"');
    expect(startDark).toContain('stroke="#f4f6f9"');
    const splitDark = splitRevealSvg(270, 440, SPLIT_REVEAL_END - 150, 0, "test", "dark");
    expect(splitDark).toContain('fill="#0b0c10"');
  });
});
