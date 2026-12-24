import { describe, expect, it } from "vitest";
import { courseLiquidPaintedTrim, courseLiquidWakeTrim } from "./course-liquid-trim";

describe("courseLiquidPaintedTrim", () => {
  it("grows completed paint from the route start to the athlete", () => {
    expect(courseLiquidPaintedTrim(0)).toEqual([0, 0]);
    expect(courseLiquidPaintedTrim(0.42)).toEqual([0, 0.42]);
    expect(courseLiquidPaintedTrim(1)).toEqual([0, 1]);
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