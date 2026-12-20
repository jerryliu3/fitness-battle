import { describe, expect, it } from "vitest";
import {
  homeRhythmCatchupEase,
  homeRhythmSyncAnchorMinute,
  shouldShowHomeRhythmSyncGap,
} from "./home-rhythm-sync";

describe("home rhythm sync helpers", () => {
  it("maps lastSyncedAt to a minute on the same calendar day", () => {
    const tz = "America/New_York";
    const morning = Date.parse("2026-12-20T09:30:00-05:00");
    const later = Date.parse("2026-12-20T11:00:00-05:00");
    expect(homeRhythmSyncAnchorMinute(morning, later, tz)).toBe(9 * 60 + 30);
  });

  it("resets anchor to midnight on a new calendar day", () => {
    const tz = "America/New_York";
    const yesterday = Date.parse("2026-12-19T22:00:00-05:00");
    const today = Date.parse("2026-12-20T08:00:00-05:00");
    expect(homeRhythmSyncAnchorMinute(yesterday, today, tz)).toBe(0);
  });

  it("skips gap chrome for tiny windows", () => {
    expect(shouldShowHomeRhythmSyncGap(600, 604)).toBe(false);
    expect(shouldShowHomeRhythmSyncGap(600, 610)).toBe(true);
  });

  it("eases catch-up with cubic-out", () => {
    expect(homeRhythmCatchupEase(0)).toBe(0);
    expect(homeRhythmCatchupEase(1)).toBe(1);
    expect(homeRhythmCatchupEase(0.5)).toBeGreaterThan(0.5);
  });
});