import { expect, it } from "vitest";
import { SPORTS } from "./compete/sports";
import { initialPortrait, portraitGroups, portraitSvg, portraitSwatch, presetAvatarStoragePath } from "./portraits";

it("maps presets to stable storage paths", () => {
  expect(presetAvatarStoragePath({ face: 1, activity: 2, tone: 3, color: 0 })).toBe("presets/v1/1-2-3-0.jpg");
});

it("starts on the athlete's sport and preserves the other choices", () => {
  for (const sport of SPORTS) {
    const { activity, ...appearance } = initialPortrait(sport.id);
    expect(activity).toBe(SPORTS.indexOf(sport));
    expect(appearance).toEqual({ face: 0, tone: 3, color: 0 });
  }
});

it("renders distinct options for the four independent controls", () => {
  expect(portraitGroups.map(group => group.field)).toEqual(["face", "tone", "activity", "color"]);
  for (const { field, options } of portraitGroups) {
    const variants = options.map((_, i) => {
      const svg = portraitSvg({ ...initialPortrait(), [field]: i });
      expect(svg.replace(/base64,[^"]+/, "base64,")).not.toMatch(/undefined|NaN/);
      if (field === "color") {
        for (const color of portraitSwatch(field, i) ?? []) expect(svg).toContain(color);
      }
      return svg;
    });
    expect(new Set(variants).size).toBe(variants.length);
  }
});

it("provides unique character artwork for every style, activity and skin tone", () => {
  const layers = new Set<string>();
  for (let face = 0; face < 2; face++) {
    for (let activity = 0; activity < 5; activity++) {
      for (let tone = 0; tone < 8; tone++) {
        const svg = portraitSvg({ face, activity, tone, color: 0 });
        const layer = svg.match(/data:image\/png;base64,([^"]+)/)?.[1];
        expect(layer).toMatch(/^iVBORw0KGgo/);
        expect(portraitSvg({ face, activity, tone, color: 5 })).toContain(layer);
        layers.add(layer!);
      }
    }
  }
  expect(layers.size).toBe(80);
});
