import { describe, expect, it } from "vitest";
import {
  ONBOARDING_OVERTAKE_ROUTE_ID,
  bundledOnboardingCourse,
  clearOnboardingCourseCache,
  parseRouteSurfaceCourse,
  prefetchOnboardingCourse,
  readOnboardingCourseCache,
  resolveOnboardingCourse,
  storeOnboardingCourseCache,
} from "./onboarding-course";
import { MARATHON_RACE_ROUTE_CATALOG } from "./marathon-race-routes";

describe("onboarding course", () => {
  it("pins the bundled onboarding course to San Francisco", () => {
    const sf = MARATHON_RACE_ROUTE_CATALOG.find((route) => route.id === ONBOARDING_OVERTAKE_ROUTE_ID)!;
    clearOnboardingCourseCache();
    expect(bundledOnboardingCourse().name).toBe(sf.name);
    expect(bundledOnboardingCourse().coordinates[0]).toEqual(sf.coordinates[0]);
  });

  it("falls back to the bundled course when cache is empty", () => {
    clearOnboardingCourseCache();
    storeOnboardingCourseCache(bundledOnboardingCourse());
    expect(resolveOnboardingCourse().name).toBe(bundledOnboardingCourse().name);
    clearOnboardingCourseCache();
    expect(resolveOnboardingCourse()).toEqual(bundledOnboardingCourse());
  });

  it("stores a valid server payload and ignores invalid geometry", async () => {
    await prefetchOnboardingCourse(async () => ({
      name: "Park",
      coordinates: [[0, 0], [0.02, 0]],
    }));
    expect(readOnboardingCourseCache()?.name).toBe("Park");
    await prefetchOnboardingCourse(async () => ({ name: "Bad", coordinates: [[999, 0]] }));
    expect(readOnboardingCourseCache()?.name).toBe("Park");
    expect(parseRouteSurfaceCourse(null)).toBeNull();
  });
});