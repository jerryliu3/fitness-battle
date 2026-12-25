import { describe, expect, it, vi } from "vitest";
import { createRaceCourse, raceCourseRacerPosition } from "@fitness-battle/shared";

vi.mock("react-native", () => ({ View: "View" }));
vi.mock("@rnmapbox/maps", () => ({ LineLayer: "LineLayer", ShapeSource: "ShapeSource" }));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Defs: "Defs",
  Ellipse: "Ellipse",
  RadialGradient: "RadialGradient",
  Stop: "Stop",
}));
vi.mock("react-native-reanimated", () => ({
  interpolateColor: (_v: number, _i: number[], o: string[]) => o[0]!,
}));
vi.mock("./user-avatar", () => ({ UserAvatar: "UserAvatar" }));

import { courseLiquidTrimDistances, courseTrimAtPosition } from "./course-liquid-surge";

describe("courseTrimAtPosition", () => {
  const course = createRaceCourse("Bent loop", [
    [-122.42, 37.80],
    [-122.41, 37.80],
    [-122.41, 37.81],
    [-122.40, 37.81],
  ]);
  const trims = courseLiquidTrimDistances(course);

  it("returns 0 at the start and increases monotonically along the forward leg", () => {
    const start = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, 0), false);
    const quarter = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length * 0.25), false);
    const mid = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length * 0.5), false);
    const threeQuarter = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length * 0.75), false);
    const end = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length), false);

    expect(start).toBe(0);
    expect(quarter).toBeGreaterThan(0.15);
    expect(quarter).toBeLessThan(mid);
    expect(mid).toBeLessThan(threeQuarter);
    expect(threeQuarter).toBeLessThan(end);
    expect(end).toBeCloseTo(1, 5);
  });

  it("tracks exact athlete position on the return leg when preserveEarned is false (Compete)", () => {
    const returnMetres = course.length * 1.4; // 40% back from finish -> 60% from start
    const pos = raceCourseRacerPosition(course, returnMetres);
    const competeTrim = courseTrimAtPosition(course, trims, pos, false);
    const surgeTrim = courseTrimAtPosition(course, trims, pos, true);

    expect(competeTrim).toBeGreaterThan(0.45);
    expect(competeTrim).toBeLessThan(0.75);
    expect(surgeTrim).toBe(1);
  });

  it("moves backward cleanly when scrubbing backward from finish", () => {
    const at80 = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length * 0.8), false);
    const at40 = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, course.length * 0.4), false);
    const at0 = courseTrimAtPosition(course, trims, raceCourseRacerPosition(course, 0), false);

    expect(at40).toBeLessThan(at80);
    expect(at0).toBe(0);
  });
});
