import { describe, expect, it } from "vitest";
import type { CompetitionMoment } from "./competition-moments";
import {
  FLOATING_CORE_PACING,
  computeFloatingCoreDurationMs,
  createFloatingCoreVfxState,
  evalQuadBezier,
  evalQuadBezierAngle,
  evaluateHoldRampMultiplier,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreOrbSize,
  floatingCoreReceiptText,
  floatingCoreRemainingCharge,
  floatingCorePlaybackRate,
  floatingCoreScene,
  generateTeslaArcGeometry,
  getLightningBoltPolygon,
  resolveEnergyTransferTier,
  stepFloatingCoreVfx,
} from "./floating-core";

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeMoment({
  youBefore = 2,
  youAfter = 12,
  rivals = [{ id: "jamie", name: "Jamie", value: 7 }],
  unit = "mi" as const,
}: {
  youBefore?: number;
  youAfter?: number;
  rivals?: { id: string; name: string; value: number }[];
  unit?: "mi" | "km";
} = {}): CompetitionMoment {
  const overtakenIds = rivals
    .filter((r) => r.value > youBefore && youAfter > r.value)
    .map((r) => r.id);
  const rankBefore = 1 + rivals.filter((r) => r.value > youBefore).length;
  const rankAfter = 1 + rivals.filter((r) => r.value > youAfter).length;
  return {
    id: "test-moment",
    sport: "running",
    unit,
    lanes: [
      { id: "you", name: "You", initials: "Y", you: true, value: youAfter },
      ...rivals.map((r) => ({ id: r.id, name: r.name, initials: r.name[0]!, value: r.value })),
    ],
    plan: {
      youId: "you",
      youBefore,
      youAfter,
      rankBefore,
      rankAfter,
      hasOvertake: overtakenIds.length > 0,
      anyRivalMoved: false,
      overtakenIds,
      rivalSlideEnd: 0,
      durationMs: 3200,
      rivals: Object.fromEntries(
        rivals.map((r) => [
          r.id,
          {
            id: r.id,
            name: r.name,
            startValue: r.value,
            endValue: r.value,
            moved: false,
            overtaken: overtakenIds.includes(r.id),
            passedYou: false,
          },
        ]),
      ),
    },
  };
}

describe("floatingCoreChargeTotal & tier resolution", () => {
  it("derives 500 charge for 10.0 mi of running using the app's actual Training XP config", () => {
    expect(floatingCoreChargeTotal({ sport: "running", deltaValue: 10, unit: "mi" })).toBeCloseTo(500, 6);
    expect(floatingCoreChargeTotal({ sport: "running", deltaValue: 6, unit: "mi" })).toBeCloseTo(300, 6);
    expect(floatingCoreChargeTotal({ sport: "running", deltaValue: 4, unit: "mi" })).toBeCloseTo(200, 6);
  });

  it("prefers exact earnedXp from the receipt when supplied", () => {
    expect(floatingCoreChargeTotal({ sport: "running", deltaValue: 10, unit: "mi", earnedXp: 542.5 })).toBe(542.5);
  });

  it("selects direct_shots for small efforts and tesla_zap for larger efforts", () => {
    expect(resolveEnergyTransferTier({ sport: "running", deltaValue: 3, unit: "mi", totalCharge: 150 })).toBe("direct_shots");
    expect(resolveEnergyTransferTier({ sport: "running", deltaValue: 5, unit: "mi", totalCharge: 250 })).toBe("tesla_zap");
    expect(resolveEnergyTransferTier({ sport: "running", deltaValue: 10, unit: "mi", totalCharge: 500 })).toBe("tesla_zap");
    expect(resolveEnergyTransferTier({ sport: "cycling", deltaValue: 10, unit: "mi", totalCharge: 100 })).toBe("direct_shots");
    expect(resolveEnergyTransferTier({ sport: "cycling", deltaValue: 15, unit: "mi", totalCharge: 150 })).toBe("tesla_zap");
    // High XP upgrades even if distance is below threshold
    expect(resolveEnergyTransferTier({ sport: "cycling", deltaValue: 8, unit: "mi", totalCharge: 260 })).toBe("tesla_zap");
  });
});

describe("pacing & ease-in acceleration", () => {
  it("clamps drain duration logarithmically between 1.8s and 3.8s", () => {
    expect(computeFloatingCoreDurationMs(0)).toBeGreaterThanOrEqual(FLOATING_CORE_PACING.minDurationMs);
    expect(computeFloatingCoreDurationMs(120)).toBeCloseTo(2389, -1);
    expect(computeFloatingCoreDurationMs(500)).toBeCloseTo(3194, -1);
    expect(computeFloatingCoreDurationMs(5000)).toBe(FLOATING_CORE_PACING.maxDurationMs);
  });

  it("accelerates smoothly from 0.35x to 1.0x over the ease-in ramp", () => {
    expect(evaluateHoldRampMultiplier(0)).toBeCloseTo(0.35, 6);
    const mid = evaluateHoldRampMultiplier(FLOATING_CORE_PACING.easeInRampSec / 2);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(0.9);
    expect(evaluateHoldRampMultiplier(FLOATING_CORE_PACING.easeInRampSec)).toBe(1);
    expect(evaluateHoldRampMultiplier(2)).toBe(1);
  });

  it("maps labeled sync speed so 1× matches the former 0.5× clock", () => {
    expect(floatingCorePlaybackRate(1)).toBe(0.5);
    expect(floatingCorePlaybackRate(2)).toBe(1);
    expect(floatingCorePlaybackRate(0.5)).toBe(0.25);
  });
});

describe("floatingCoreRemainingCharge & floatingCoreScene", () => {
  it("tracks 500 -> 250 (+5.0 mi) -> 0 (+10.0 mi) from one normalized progress value", () => {
    const moment = makeMoment({ youBefore: 2, youAfter: 12 });
    const charge = floatingCoreChargeTotal({ sport: "running", deltaValue: 10, unit: "mi" });

    const start = floatingCoreScene(moment, 0);
    expect(floatingCoreRemainingCharge(charge, 0)).toBe(500);
    expect(floatingCoreDistancePill(moment, start)).toEqual({ text: "10.0 mi ready", overtakeLabel: null });

    const half = floatingCoreScene(moment, 0.5);
    expect(floatingCoreRemainingCharge(charge, 0.5)).toBe(250);
    expect(half.added).toBeCloseTo(5.0, 6);
    expect(floatingCoreDistancePill(moment, half)).toEqual({ text: "+5.0 mi added", overtakeLabel: null });

    const past = floatingCoreScene(moment, 0.62);
    expect(floatingCoreDistancePill(moment, past)).toEqual({ text: "+6.2 mi added", overtakeLabel: "1 overtake" });

    const done = floatingCoreScene(moment, 1);
    expect(floatingCoreRemainingCharge(charge, 1)).toBe(0);
    expect(done.done).toBe(true);
    expect(floatingCoreReceiptText(moment, charge)).toBe("+10.0 mi added  ·  +500 XP");
  });

  it("omits overtake badge when zero overtakes and pluralizes multiple overtakes", () => {
    const none = makeMoment({ youBefore: 1, youAfter: 5, rivals: [{ id: "a", name: "Alex", value: 12 }] });
    expect(floatingCoreDistancePill(none, floatingCoreScene(none, 1))).toEqual({
      text: "+4.0 mi added",
      overtakeLabel: null,
    });

    const multi = makeMoment({
      youBefore: 1,
      youAfter: 11,
      rivals: [
        { id: "a", name: "Alex", value: 4 },
        { id: "b", name: "Jamie", value: 8 },
      ],
    });
    expect(floatingCoreDistancePill(multi, floatingCoreScene(multi, 0.5))).toEqual({
      text: "+5.0 mi added",
      overtakeLabel: "1 overtake",
    });
    expect(floatingCoreDistancePill(multi, floatingCoreScene(multi, 1))).toEqual({
      text: "+10.0 mi added",
      overtakeLabel: "2 overtakes",
    });
  });

  it("sizes the circular orb at about 24% of screen width within bounds", () => {
    expect(floatingCoreOrbSize(390)).toBe(94);
    expect(floatingCoreOrbSize(430)).toBe(103);
    expect(floatingCoreOrbSize(320)).toBe(84);
    expect(floatingCoreOrbSize(600)).toBe(116);
  });
});

describe("Direct Shots & Tesla Zap geometry", () => {
  it("evaluates quadratic Bezier positions, tangent angles, and 6-point bolt polygon", () => {
    const p0 = { x: 195, y: 660 };
    const p1 = { x: 215, y: 500 };
    const p2 = { x: 195, y: 340 };
    expect(evalQuadBezier(p0, p1, p2, 0)).toEqual(p0);
    expect(evalQuadBezier(p0, p1, p2, 1)).toEqual(p2);
    expect(evalQuadBezierAngle(p0, p1, p2, 0.5)).toBeCloseTo(-Math.PI / 2, 4);
    expect(getLightningBoltPolygon(10)).toHaveLength(6);
  });

  it("pins Tesla Zap arc endpoints exactly and generates forks", () => {
    const arc = generateTeslaArcGeometry({
      coreX: 195,
      coreY: 660,
      athleteX: 195,
      athleteY: 360,
      viewportWidth: 390,
      viewportHeight: 844,
      progress: 0.4,
      rng: seededRng(42),
    });
    expect(arc).not.toBeNull();
    expect(arc!.primaryPoints[0]).toEqual({ x: 195, y: 660 });
    expect(arc!.primaryPoints.at(-1)).toEqual({ x: 195, y: 360 });
    expect(arc!.forkPaths).toHaveLength(3);
    expect(arc!.secondaryPath.startsWith("M195.0 660.0")).toBe(true);
  });

  it("hides Tesla Zap arc when the athlete leaves the viewport", () => {
    expect(
      generateTeslaArcGeometry({
        coreX: 195,
        coreY: 660,
        athleteX: -12,
        athleteY: 340,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBeNull();
  });

  it("steps both VFX tiers cleanly and clears state when offscreen", () => {
    const rng = seededRng(7);
    const tesla = stepFloatingCoreVfx(createFloatingCoreVfxState(), {
      tier: "tesla_zap", nowMs: 100, dtSec: 0.016, progress: 0.2,
      coreX: 195, coreY: 660, orbSize: 94, athleteX: 195, athleteY: 340,
      viewportWidth: 390, viewportHeight: 844, rng,
    });
    expect(tesla.state.teslaArc).not.toBeNull();
    expect(tesla.hapticLight).toBe(true);

    const shot = stepFloatingCoreVfx(createFloatingCoreVfxState(), {
      tier: "direct_shots", nowMs: 100, dtSec: 0.12, progress: 0.2,
      coreX: 195, coreY: 660, orbSize: 94, athleteX: 195, athleteY: 340,
      viewportWidth: 390, viewportHeight: 844, rng,
    });
    expect(shot.state.projectiles.length).toBeGreaterThan(0);
    expect(shot.state.teslaArc).toBeNull();

    const offscreen = stepFloatingCoreVfx(shot.state, {
      tier: "direct_shots", nowMs: 120, dtSec: 0.016, progress: 0.25,
      coreX: 195, coreY: 660, orbSize: 94, athleteX: -20, athleteY: 340,
      viewportWidth: 390, viewportHeight: 844, rng,
    });
    expect(offscreen.state.projectiles).toHaveLength(0);
  });
});
