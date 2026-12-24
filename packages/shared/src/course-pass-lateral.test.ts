import { describe, expect, it } from "vitest";
import {
  COURSE_PASS_LATERAL_MAX_M,
  COURSE_PASS_LATERAL_PEAK_M,
  COURSE_PASS_METRE_APPROACH_M,
  COURSE_PASS_METRE_RECOVERY_M,
  passMetreBell,
  COURSE_PASS_TRAVEL_HALF_WIDTH,
  courseOverlapLaterals,
  coursePassEventsFromMoment,
  coursePassLaterals,
  coursePassSideSign,
} from "./course-pass-lateral";
import type { ArenaOvertakePlan } from "./arena-view";
import { createRaceCourse, raceCoursePosition } from "./race-course";
import { raceCourseScene } from "./course-scene";

describe("coursePassLaterals", () => {
  it("keeps athletes on centerline away from crossings", () => {
    const events = [{ moverId: "you", otherId: "peer", kind: "gain" as const, crossingTravel: 0.5 }];
    expect(coursePassLaterals(["you", "peer"], events, { travel: 0.1 })).toEqual({});
    expect(coursePassLaterals(["you", "peer"], events, { travel: 0.9 })).toEqual({});
  });

  it("peaks mover offset at the crossing and leaves the other athlete centered", () => {
    const events = [{ moverId: "you", otherId: "peer", kind: "gain" as const, crossingTravel: 0.5 }];
    const atCrossing = coursePassLaterals(["you", "peer"], events, { travel: 0.5 });
    expect(atCrossing.peer).toBeUndefined();
    expect(Math.abs(atCrossing.you!)).toBeCloseTo(COURSE_PASS_LATERAL_PEAK_M, 5);
    const sign = coursePassSideSign("you", "peer");
    expect(Math.sign(atCrossing.you!)).toBe(sign);
  });

  it("sums envelopes so chained passes stay wide between nearby crossings", () => {
    const events = [
      { moverId: "you", otherId: "a", kind: "gain" as const, crossingTravel: 0.48 },
      { moverId: "you", otherId: "b", kind: "gain" as const, crossingTravel: 0.52 },
    ];
    const between = coursePassLaterals(["you"], events, { travel: 0.5 });
    const midFirst = coursePassLaterals(["you"], [events[0]!], { travel: 0.5 }).you ?? 0;
    expect(Math.abs(between.you!)).toBeGreaterThan(Math.abs(midFirst) * 0.35);
  });

  it("clamps stacked pass offset to the virtual roadway width", () => {
    const events = Array.from({ length: 8 }, (_, index) => ({
      moverId: "you",
      otherId: `peer-${index}`,
      kind: "gain" as const,
      crossingTravel: 0.5,
    }));
    const stacked = coursePassLaterals(["you"], events, { travel: 0.5 }).you ?? 0;
    expect(Math.abs(stacked)).toBe(COURSE_PASS_LATERAL_MAX_M);
  });

  it("ramps pass lateral from 100 m before to 50 m after the crossing", () => {
    const crossing = 1_000;
    expect(passMetreBell(crossing - COURSE_PASS_METRE_APPROACH_M - 1, crossing)).toBe(0);
    expect(passMetreBell(crossing + COURSE_PASS_METRE_RECOVERY_M + 1, crossing)).toBe(0);
    expect(passMetreBell(crossing - 50, crossing)).toBeGreaterThan(0.2);
    expect(passMetreBell(crossing, crossing)).toBeCloseTo(1, 5);
    const events = [
      {
        moverId: "you",
        otherId: "peer",
        kind: "gain" as const,
        crossingTravel: 0.5,
        crossingMetres: crossing,
      },
    ];
    const at = coursePassLaterals(["you"], events, { alongMetres: crossing });
    const far = coursePassLaterals(["you"], events, { alongMetres: crossing + COURSE_PASS_METRE_RECOVERY_M + 5 });
    expect(Math.abs(at.you!)).toBeCloseTo(COURSE_PASS_LATERAL_PEAK_M, 4);
    expect(far).toEqual({});
  });

  it("moves the rival when you are passed", () => {
    const plan: ArenaOvertakePlan = {
      youId: "you",
      youBefore: 10,
      youAfter: 9,
      rankBefore: 2,
      rankAfter: 3,
      hasOvertake: false,
      anyRivalMoved: true,
      overtakenIds: [],
      passedByIds: ["rival"],
      rivalSlideEnd: 0.25,
      durationMs: 6000,
      rivals: {
        rival: {
          id: "rival",
          startValue: 8,
          endValue: 11,
          moved: true,
          overtaken: false,
          passedYou: true,
        },
      },
    };
    const events = coursePassEventsFromMoment(plan, "km");
    expect(events).toHaveLength(1);
    expect(events[0]?.moverId).toBe("rival");
    const peak = coursePassLaterals(["you", "rival"], events, { travel: events[0]!.crossingTravel! });
    expect(peak.you).toBeUndefined();
    expect(Math.abs(peak.rival!)).toBeCloseTo(COURSE_PASS_LATERAL_PEAK_M, 4);
  });
});

describe("courseOverlapLaterals", () => {
  it("fans athletes that share the same metres", () => {
    const offsets = courseOverlapLaterals(
      [
        { id: "a", metres: 500 },
        { id: "b", metres: 500.1 },
      ],
      4,
    );
    expect(offsets.get("a")).toBe(-2);
    expect(offsets.get("b")).toBe(2);
  });
});

describe("raceCourseScene shared lane", () => {
  it("offsets markers during shared-lane pass replay only", () => {
    const course = createRaceCourse("Street", [
      [0, 0],
      [0.01, 0],
    ]);
    const lanes = [
      { id: "you", name: "You", initials: "Y", you: true, value: 0.5 },
      { id: "peer", name: "Peer", initials: "P", value: 0.5 },
    ];
    const flat = raceCourseScene(course, lanes, "km", "you");
    const center = raceCoursePosition(course, 500).coordinate;
    const youFlat = flat.callouts.find((c) => c.id === "you")!;
    const peerFlat = flat.callouts.find((c) => c.id === "peer")!;
    expect(youFlat.lateralMetres).not.toBe(0);
    expect(peerFlat.lateralMetres).not.toBe(0);
    expect(youFlat.lateralMetres + peerFlat.lateralMetres).toBeCloseTo(0, 5);

    const events = [{ moverId: "you", otherId: "peer", kind: "gain" as const, crossingTravel: 0.5 }];
    const passLaterals = coursePassLaterals(["you", "peer"], events, { travel: 0.5 });
    const duel = raceCourseScene(course, lanes, "km", "you", true, true, null, passLaterals);
    const youPass = duel.callouts.find((c) => c.id === "you")!;
    const peerPass = duel.callouts.find((c) => c.id === "peer")!;
    expect(Math.abs(youPass.lateralMetres)).toBeCloseTo(COURSE_PASS_LATERAL_PEAK_M, 4);
    expect(peerPass.lateralMetres).toBe(0);
    expect(new Set(duel.markers.features.map((m) => m.geometry.coordinates.join(","))).size).toBe(2);
  });

  it("does not apply pass laterals in separate-lane mode", () => {
    const course = createRaceCourse("Street", [
      [0, 0],
      [0.01, 0],
    ]);
    const lanes = [
      { id: "you", name: "You", initials: "Y", you: true, value: 0.5 },
      { id: "peer", name: "Peer", initials: "P", value: 0.5 },
    ];
    const passLaterals = { you: COURSE_PASS_TRAVEL_HALF_WIDTH };
    const separate = raceCourseScene(course, lanes, "km", "you", false, false, null, passLaterals);
    expect(
      new Set(separate.markers.features.map((m) => m.geometry.coordinates.join(","))).size,
    ).toBeGreaterThan(1);
    const you = separate.callouts.find((c) => c.you)!;
    expect(you.lateralMetres).not.toBe(COURSE_PASS_TRAVEL_HALF_WIDTH);
  });
});