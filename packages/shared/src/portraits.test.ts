import { expect, it } from "vitest";
import { SPORTS } from "./compete/sports";
import { initialPortrait, portraitGroups, portraitSvg, portraitSwatch } from "./portraits";

it("starts on the athlete's sport and preserves the other choices", () => {
  for (const sport of SPORTS) {
    const { activity, ...appearance } = initialPortrait(sport.id);
    expect(portraitGroups[2].options[activity]).toBe(sport.name);
    expect(appearance).toEqual({ face: 0, tone: 3, color: 1 });
  }
});

it("renders distinct options for the four independent controls", () => {
  expect(portraitGroups.map(group => group.field)).toEqual(["face", "tone", "activity", "color"]);
  for (const { field, options } of portraitGroups) {
    const variants = options.map((_, i) => {
      const svg = portraitSvg({ ...initialPortrait(), [field]: i });
      expect(svg).not.toMatch(/undefined|NaN/);
      for (const color of portraitSwatch(field, i) ?? []) expect(svg).toContain(color);
      return svg;
    });
    expect(new Set(variants).size).toBe(variants.length);
  }
});
