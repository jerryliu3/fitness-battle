import { describe, expect, it } from "vitest";
import { courseLiquidScrimTrim, courseLiquidWakeTrim } from "./course-liquid-trim";

describe("courseLiquidScrimTrim", () => {
  it("paints scrim on the path ahead during forward sync", () => {
    expect(courseLiquidScrimTrim(0, false)).toEqual([0, 1]);
    expect(courseLiquidScrimTrim(0.42, false)).toEqual([0.42, 1]);
    expect(courseLiquidScrimTrim(1, false)).toEqual([1, 1]);
  });

  it("paints scrim toward the start during return journeys", () => {
    expect(courseLiquidScrimTrim(0.42, true)).toEqual([0, 0.42]);
    expect(courseLiquidScrimTrim(1, true)).toEqual([0, 1]);
  });
});

describe("courseLiquidWakeTrim", () => {
  it("places the molten wake just behind the athlete on forward sync", () => {
    expect(courseLiquidWakeTrim(0.5, false, 0.08)).toEqual([0.42, 0.5]);
  });

  it("places the wake ahead of the athlete on return journeys", () => {
    expect(courseLiquidWakeTrim(0.5, true, 0.08)).toEqual([0.5, 0.58]);
  });
});