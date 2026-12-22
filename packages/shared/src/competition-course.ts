import { createRaceCourse, type RaceCourse } from "./race-course";
import type { LngLat } from "./routeGeoUtils";
import { bundledMarathonRaceCourse } from "./marathon-race-routes";

/** Local preview only. Live competitions always read a stored assignment. */
export const DEMO_RACE_COURSE = bundledMarathonRaceCourse();

/** Validate the database assignment before passing its geometry to a map. */
export function raceCourseFromAssignment(value: unknown, periodStart: string, periodEnd: string): RaceCourse {
  if (!value || typeof value !== "object") throw new Error("The weekly course is unavailable.");
  const row = value as Record<string, unknown>;
  if (typeof row.name !== "string" || !Array.isArray(row.coordinates)
    || typeof row.periodStart !== "string" || typeof row.periodEnd !== "string"
    || Date.parse(row.periodStart) !== Date.parse(periodStart)
    || Date.parse(row.periodEnd) !== Date.parse(periodEnd)) throw new Error("The weekly course is invalid.");
  const course = createRaceCourse(row.name, row.coordinates as LngLat[]);
  const elevation = row.elevation as RaceCourse["elevation"];
  if (Array.isArray(elevation) && elevation.length >= 2 && elevation.length <= 20_000 &&
    elevation.every((sample, i) => sample && Number.isFinite(sample.distanceM) &&
      Number.isFinite(sample.elevationM) && (i === 0 || sample.distanceM > elevation[i - 1]!.distanceM) &&
      (i === elevation.length - 1 || sample.distanceM < course.length)) &&
    elevation[0]!.distanceM === 0 && Math.abs(elevation.at(-1)!.distanceM - course.length) <= 1) {
    course.elevation = elevation.map(({ distanceM, elevationM }) => ({ distanceM, elevationM }));
  }
  return course;
}
