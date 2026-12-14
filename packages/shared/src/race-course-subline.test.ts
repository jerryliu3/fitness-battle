import { expect, it } from "vitest";
import { createRaceCourse, raceCourseRacerPosition, raceCourseSubline } from "./race-course";

const course = createRaceCourse("Line", [
  [0, 0],
  [0.01, 0],
  [0.02, 0],
]);

it("returns the centreline from the start through the finish metres", () => {
  const line = raceCourseSubline(course, 0, 1000);
  expect(line.length).toBeGreaterThan(1);
  expect(line.at(-1)).toEqual(raceCourseRacerPosition(course, 1000, 0).coordinate);
});