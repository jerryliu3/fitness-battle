import { describe, expect, it } from "vitest";
import {
  auroraPulseOpacity,
  homeRhythmAuroraSweepFrame,
  homeRhythmCatchupEase,
  HOME_RHYTHM_AURORA_GROW_MS,
  HOME_RHYTHM_AURORA_SPEED,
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

  it("treats a same-day midnight anchor as the start of the dial", () => {
    const midnight = Date.parse("2026-12-20T00:03:00-05:00");
    expect(homeRhythmSyncAnchorMinute(midnight, midnight + 3_600_000, "America/New_York")).toBe(3);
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

  it("aurora sweep reaches full opacity at grow end and dims like flow on fade", () => {
    const grow = HOME_RHYTHM_AURORA_GROW_MS / HOME_RHYTHM_AURORA_SPEED;
    const fade = 1600 / HOME_RHYTHM_AURORA_SPEED;
    const atGrowEnd = homeRhythmAuroraSweepFrame(grow - 1, HOME_RHYTHM_AURORA_SPEED);
    expect(atGrowEnd.u).toBeCloseTo(1, 1);
    expect(atGrowEnd.opacity).toBeCloseTo(1, 1);
    const fadeStart = homeRhythmAuroraSweepFrame(grow, HOME_RHYTHM_AURORA_SPEED);
    expect(fadeStart.u).toBe(1);
    expect(fadeStart.opacity).toBeCloseTo(auroraPulseOpacity(0.25), 2);
    const fadeEnd = homeRhythmAuroraSweepFrame(grow + fade - 1, HOME_RHYTHM_AURORA_SPEED);
    expect(fadeEnd.opacity).toBeLessThan(0.08);
  });
});