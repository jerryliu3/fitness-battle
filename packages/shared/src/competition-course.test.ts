import { expect, it } from "vitest";
import { raceCourseFromAssignment } from "./competition-course";

it("accepts only valid geometry for the requested competition window", () => {
  const start = "2026-10-26T04:00:00Z", end = "2026-11-02T05:00:00Z";
  expect(raceCourseFromAssignment({ name: "Park", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end }, start, end).name).toBe("Park");
  expect(() => raceCourseFromAssignment({ name: "Park", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end }, "2026-10-19T04:00:00Z", end)).toThrow();
  expect(() => raceCourseFromAssignment({ name: "Park", coordinates: [[0, 0], [999, 0]], periodStart: start, periodEnd: end }, start, end)).toThrow();
});

it("keeps only ordered elevation samples covering the assigned course distance", () => {
  const start = "2026-10-26T04:00:00Z", end = "2026-11-02T05:00:00Z";
  const assignment = { name: "Park", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end };
  const { length } = raceCourseFromAssignment(assignment, start, end);
  const elevation = [
    { distanceM: 0, elevationM: -10 },
    { distanceM: length / 2, elevationM: 66 },
    { distanceM: length, elevationM: 28 },
  ];
  expect(raceCourseFromAssignment({ ...assignment, elevation }, start, end).elevation).toEqual(elevation);
  expect(raceCourseFromAssignment({ ...assignment, elevation: [...elevation].reverse() }, start, end).elevation).toBeUndefined();
  expect(raceCourseFromAssignment({ ...assignment, elevation: elevation.slice(0, 2) }, start, end).elevation).toBeUndefined();
});
