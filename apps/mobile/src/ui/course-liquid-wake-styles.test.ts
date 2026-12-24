import { describe, expect, it } from "vitest";
import {
  courseLiquidPaintedTrimField,
  courseLiquidWakeLayerFields,
} from "./course-liquid-wake-styles";

describe("courseLiquidWakeLayerFields", () => {
  const trim: [number, number] = [0.4, 0.5];

  it("delegates wake trim to native when nativeClock is on", () => {
    expect(courseLiquidWakeLayerFields(true, trim)).toEqual({
      lineTrimOffset: undefined,
      useLineGradient: false,
    });
  });

  it("drives wake from JS when nativeClock is off", () => {
    expect(courseLiquidWakeLayerFields(false, trim)).toEqual({
      lineTrimOffset: trim,
      useLineGradient: true,
    });
  });
});

describe("courseLiquidPaintedTrimField", () => {
  it("omits gold trim on native clock (unchanged vs #1395)", () => {
    expect(courseLiquidPaintedTrimField(true, [0.2, 1])).toBeUndefined();
    expect(courseLiquidPaintedTrimField(false, [0.2, 1])).toEqual([0.2, 1]);
  });
});