import { describe, expect, it } from "vitest";
import {
  assignVenueStations,
  buildSleepVenueRanked,
  clampVenueCamera,
  computeRecoveryFillFraction,
  computeSharedStrengthScale,
  computeStrengthPlateStack,
  projectVenuePoint,
  DEFAULT_VENUE_CAMERA,
} from "./stadium-venue";

describe("stadium & recovery spatial venue model", () => {
  it("assigns deterministic rank-independent station coordinates across roster reorders", () => {
    const a = assignVenueStations(["p1", "p2", "p3", "p4", "p5"], "week-42");
    const b = assignVenueStations(["p5", "p3", "p1", "p4", "p2"], "week-42");
    const mapA = new Map(a.map((s) => [s.id, [s.worldX, s.worldZ]]));
    const mapB = new Map(b.map((s) => [s.id, [s.worldX, s.worldZ]]));
    expect(mapA.get("p1")).toEqual(mapB.get("p1"));
    expect(mapA.get("p3")).toEqual(mapB.get("p3"));
    for (const station of a) {
      expect(Math.abs(station.worldX)).toBeLessThanOrEqual(0.95);
      expect(Math.abs(station.worldZ)).toBeLessThanOrEqual(0.75);
    }
  });

  it("computes exact fractional Olympic plates without rounding or minimum plate at zero", () => {
    const scale = computeSharedStrengthScale([6.8, 4.25, 1.7, 0], 1);
    expect(scale.unitPerPlate).toBe(1);
    const stack = computeStrengthPlateStack(4.25, scale.unitPerPlate, scale.maxUnits)!;
    expect(stack.fullPlates).toBe(4);
    expect(stack.partialFraction).toBeCloseTo(0.25);
    const zeroStack = computeStrengthPlateStack(0, scale.unitPerPlate, scale.maxUnits)!;
    expect(zeroStack.fullPlates).toBe(0);
    expect(zeroStack.partialFraction).toBe(0);
    expect(zeroStack.heightFraction).toBe(0);
    expect(computeStrengthPlateStack(null, scale.unitPerPlate, scale.maxUnits)).toBeNull();
  });

  it("distinguishes missing recovery data from zero and scales cumulative peaks cleanly", () => {
    expect(computeRecoveryFillFraction(null, 100)).toBeNull();
    expect(computeRecoveryFillFraction(0, 100)).toBe(0);
    expect(computeRecoveryFillFraction(70.1, 100)).toBeCloseTo(0.701);
    expect(computeRecoveryFillFraction(120, 150)).toBeCloseTo(0.8);
  });

  it("clamps camera bounds and projects points cleanly", () => {
    const clamped = clampVenueCamera({ yaw: 3, pitch: 0.1, zoom: 5 });
    expect(clamped.yaw).toBe(0.85);
    expect(clamped.pitch).toBe(0.32);
    expect(clamped.zoom).toBe(2.2);
    const p = projectVenuePoint(0, 0, 0, DEFAULT_VENUE_CAMERA, { width: 390, height: 500 });
    expect(Number.isFinite(p.sx)).toBe(true);
    expect(Number.isFinite(p.sy)).toBe(true);
    expect(p.scale).toBeGreaterThan(0);
  });

  it("guards invalid scale inputs and preserves missing sleep rows across scrub", () => {
    expect(computeSharedStrengthScale([10, NaN], 0).unitPerPlate).toBe(1);
    expect(computeStrengthPlateStack(0, 1, 0)?.maxUnits).toBe(1);
    expect(computeRecoveryFillFraction(50, NaN)).toBe(0.5);
    const rows = buildSleepVenueRanked(
      { nightsLogged: 0, rows: [{ id: "you", name: "You", you: true, score: 0 }, { id: "alex", name: "Alex", you: false, score: 82, nights: 3 }] },
      { athletes: [{ id: "you", valueAtCursor: 0 }, { id: "alex", valueAtCursor: 45 }] },
      0.5,
      (name) => name.slice(0, 2).toUpperCase(),
    );
    expect(rows.find((r) => r.id === "you")?.nullableValue).toBeNull();
    expect(rows.find((r) => r.id === "alex")?.nullableValue).toBe(45);
  });
});
