import { describe, expect, it } from "vitest";
import { courseLiquidPaintedTrim, courseLiquidWakeTrim } from "./course-liquid-trim";

describe("courseLiquidPaintedTrim", () => {
  it("keeps completed gold on start → athlete for forward sync", () => {
    expect(courseLiquidPaintedTrim(0, false)).toEqual([0, 1]);
    expect(courseLiquidPaintedTrim(0.42, false)).toEqual([0.42, 1]);
    expect(courseLiquidPaintedTrim(1, false)).toEqual([1, 1]);
  });

  it("keeps completed gold on athlete → start for return journeys", () => {
    expect(courseLiquidPaintedTrim(0.42, true)).toEqual([0, 0.42]);
    expect(courseLiquidPaintedTrim(1, true)).toEqual([0, 1]);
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