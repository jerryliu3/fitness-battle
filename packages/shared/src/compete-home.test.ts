import { describe, expect, it } from "vitest";
import { freshState } from "./compete/engine";
import { COARSE_COURSE_ROUTES, exploreEventPresentation } from "./compete-home";

describe("exploreEventPresentation", () => {
  it("shows Open, Join event CTA when open, and disabled Already registered when enrolled without team formats", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const base = freshState(now);
    const openState = {
      ...base,
      ratings: base.ratings.map((r) => ({ ...r, optedIn: false })),
      healthRatings: base.healthRatings.map((r) => ({ ...r, optedIn: false })),
    };
    const meta = exploreEventPresentation(openState, "cycling", new Set(), now);
    expect(meta.badgeLabel).toBe("Open");
    expect(meta.ctaLabel).toBe("Join event");
    expect(meta.ctaPrimary).toBe(true);
    expect(meta.ctaDisabled).toBe(false);

    const registeredState = {
      ...base,
      ratings: base.ratings.map((r) => (r.sport === "cycling" ? { ...r, optedIn: true } : r)),
    };
    const enrolledMeta = exploreEventPresentation(registeredState, "cycling", new Set(), now);
    expect(enrolledMeta.badgeLabel).toBe("Registered");
    expect(enrolledMeta.ctaLabel).toBe("Already registered");
    expect(enrolledMeta.ctaPrimary).toBe(false);
    expect(enrolledMeta.ctaDisabled).toBe(true);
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
