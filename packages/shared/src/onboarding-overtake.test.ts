import { describe, expect, it } from "vitest";
import { SPORT_IDS } from "./compete/sports";
import { createOnboardingOvertakeMoment } from "./onboarding-overtake";
import { floatingCoreScene } from "./floating-core";
import { OVERTAKE_PLAYBACK } from "./overtake-playback";
import { overtakeTimeline as buildTimeline, sampleOvertakeTimeline } from "./overtake-timeline";
import { raceEffortMetres } from "./race-course";

describe("guest sport overtake", () => {
  for (const sport of SPORT_IDS) {
    it(`illustrates an overtake for ${sport} without account state`, () => {
      const moment = createOnboardingOvertakeMoment("Taylor", sport, "data:image/jpeg;base64,/9j/");
      expect(moment.lanes.find((l) => l.you)?.avatarUrl).toBe("data:image/jpeg;base64,/9j/");
      expect(moment.lanes.filter((lane) => !lane.you).every((lane) => lane.avatarUrl?.startsWith("https://"))).toBe(true);
      expect(moment.sport).toBe(sport);
      expect(moment.unit).toBe(sport === "walking" ? "steps" : sport === "strength" ? "hrs" : "km");
      expect(moment.lanes.find((l) => l.you)?.name).toBe("Taylor");
      expect(moment.lanes).toHaveLength(10);
      expect(moment.plan.youAfter - moment.plan.youBefore).toBe(
        sport === "walking" ? 5000 : sport === "strength" ? 1 : 5,
      );
      expect(floatingCoreScene(moment, 0).rank).toBe(2);
      expect(floatingCoreScene(moment, 1).rank).toBe(1);
      expect(floatingCoreScene(moment, 1).overtakeCount).toBe(1);
    });
  }
});

it("slows near the pass on the shared overtake timeline without changing the finish", () => {
  const moment = createOnboardingOvertakeMoment("You", "cycling");
  const metresPerUnit = raceEffortMetres(1, moment.unit) ?? 0;
  const metres = (moment.plan.youAfter - moment.plan.youBefore) * metresPerUnit;
  const passes = moment.plan.overtakenIds.flatMap((id) => {
    const rival = moment.plan.rivals[id];
    return rival ? [(rival.endValue - moment.plan.youBefore) * metresPerUnit] : [];
  });
  const tuned = buildTimeline(metres, passes, OVERTAKE_PLAYBACK);
  const baseline = buildTimeline(metres, passes, { ...OVERTAKE_PLAYBACK, slowdownWeight: 0 });
  expect(tuned.at(-1)?.[1]).toBe(1);
  expect(baseline.at(-1)?.[1]).toBe(1);
  expect(sampleOvertakeTimeline(tuned, 0.5, 1)[0]).toBeGreaterThan(sampleOvertakeTimeline(baseline, 0.5, 1)[0]);
  expect(Math.max(...tuned.map((frame) => frame[2]))).toBeGreaterThan(0);
  let previous = 0;
  for (const [, progress] of tuned) {
    expect(progress).toBeGreaterThanOrEqual(previous);
    previous = progress;
  }
});