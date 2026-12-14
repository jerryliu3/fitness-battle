import { expect, it } from "vitest";
import { createRaceCourse } from "./race-course";
import { weeklyFieldFinishRouteMetres, weeklyFieldFinishVolume } from "./weekly-race-finish";
import { POINTS_PER_RANK, SPORT_CONFIG } from "./compete/effort-score";

const course = createRaceCourse("Test", [
  [0, 0],
  [0.01, 0],
  [0.02, 0],
]);

it("maps median field Elo to anchor tier volume", () => {
  const rankIndex = 4;
  const elo = rankIndex * POINTS_PER_RANK + 100;
  expect(weeklyFieldFinishVolume("running", [elo - 50, elo, elo + 50])).toBe(
    SPORT_CONFIG.running.anchors[rankIndex],
  );
});

it("falls back to reference volume when no entry Elos are available", () => {
  expect(weeklyFieldFinishVolume("running", [])).toBe(SPORT_CONFIG.running.referenceVolume);
});

it("clamps finish distance to course length", () => {
  const huge = Array.from({ length: 8 }, () => 8000);
  expect(weeklyFieldFinishRouteMetres("running", huge, course)).toBe(course.length);
});