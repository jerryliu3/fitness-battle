import { describe, expect, it } from "vitest";
import {
  Spring,
  clampDt,
  expSmooth,
  unwrapAngleDeg,
  unwrapAngleRad,
} from "./spring";

describe("Spring & smoothing", () => {
  it("produces frame-rate-independent trajectories at 30, 60, and 120 Hz", () => {
    const step = (hz: number) => {
      const s = new Spring(0, 0.15);
      const dt = 1 / hz;
      for (let i = 0; i < hz / 2; i++) s.to(10, dt);
      return { x: s.x, v: s.v };
    };
    const r30 = step(30);
    const r60 = step(60);
    const r120 = step(120);

    expect(r30.x).toBeCloseTo(r60.x, 8);
    expect(r60.x).toBeCloseTo(r120.x, 8);
    expect(r30.v).toBeCloseTo(r120.v, 8);
    expect(r60.x).toBeGreaterThan(7);
    expect(r60.x).toBeLessThan(10);
  });

  it("never overshoots a stationary target from rest", () => {
    const s = new Spring(0, 0.12);
    for (let i = 0; i < 200; i++) {
      const x = s.to(1, 1 / 60);
      expect(x).toBeLessThanOrEqual(1 + 1e-12);
    }
    expect(s.atRest(1, 1e-4)).toBe(true);
  });

  it("expSmooth is frame-rate independent and halves error every halfLife", () => {
    const oneStep = expSmooth(0, 100, 0.08, 0.08);
    expect(oneStep).toBeCloseTo(50, 8);

    let multi = 0;
    for (let i = 0; i < 8; i++) multi = expSmooth(multi, 100, 0.01, 0.08);
    expect(multi).toBeCloseTo(50, 8);
  });

  it("unwraps shortest angular distance across 0/360 and ±PI boundaries", () => {
    expect(unwrapAngleDeg(355, 5)).toBeCloseTo(365, 8);
    expect(unwrapAngleDeg(5, 355)).toBeCloseTo(-5, 8);
    expect(unwrapAngleRad(Math.PI * 1.9, 0.1)).toBeCloseTo(
      Math.PI * 2 + 0.1,
      8,
    );
  });

  it("clamps large or invalid frame deltas", () => {
    expect(clampDt(16)).toBeCloseTo(0.016, 6);
    expect(clampDt(5000)).toBe(0.1);
    expect(clampDt(-10)).toBe(0);
    expect(clampDt(Number.NaN)).toBe(0);
  });
});
