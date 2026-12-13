import { describe, expect, it } from "vitest";
import { freshState } from "./compete/engine";
import { COARSE_COURSE_ROUTES, exploreEventPresentation } from "./compete-home";

describe("exploreEventPresentation", () => {
  it("shows Open and primary View event CTA for unenrolled solo events", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const base = freshState(now);
    const state = {
      ...base,
      ratings: base.ratings.map((r) => ({ ...r, optedIn: false })),
      healthRatings: base.healthRatings.map((r) => ({ ...r, optedIn: false })),
    };
    const meta = exploreEventPresentation(state, "cycling", new Set(), now);
    expect(meta.badgeLabel).toBe("Open");
    expect(meta.ctaLabel).toBe("View event");
    expect(meta.ctaPrimary).toBe(true);
  });

  it("shows Team open and Manage entries CTA when a team option is available", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const state = freshState(now);
    const meta = exploreEventPresentation(
      state,
      "running",
      new Set(["running"]),
      now,
    );
    expect(meta.badgeLabel).toBe("Team open");
    expect(meta.ctaLabel).toBe("Manage entries");
    expect(meta.ctaPrimary).toBe(false);
  });

  it("provides coarse course artwork routes for all distance sports", () => {
    expect(COARSE_COURSE_ROUTES.running.path).toBeTruthy();
    expect(COARSE_COURSE_ROUTES.cycling.path).toBeTruthy();
    expect(COARSE_COURSE_ROUTES.walking.path).toBeTruthy();
  });
});
