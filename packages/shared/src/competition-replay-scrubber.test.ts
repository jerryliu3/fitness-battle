import { describe, expect, it } from "vitest";
import {
  competitionReplayScrubberMarkers,
  indexCompetitionReplay,
  type CompetitionReplay,
} from "./competition-replay";

describe("competitionReplayScrubberMarkers", () => {
  it("emits gain and loss ticks when the focused athlete changes place", () => {
    const replay: CompetitionReplay = {
      sport: "running",
      track: "verified",
      periodStart: "2026-01-05T05:00:00.000Z",
      periodEnd: "2026-01-12T05:00:00.000Z",
      through: "2026-01-10T12:00:00.000Z",
      scope: "field",
      athletes: [
        { id: "you", name: "You", you: true },
        { id: "rival", name: "Rival", you: false },
      ],
      events: [
        { id: "e1", athleteId: "you", at: "2026-01-06T10:00:00.000Z", distanceM: 5000, movingSec: 1800, effort: 5000 },
        { id: "e2", athleteId: "rival", at: "2026-01-07T10:00:00.000Z", distanceM: 8000, movingSec: 2400, effort: 8000 },
        { id: "e3", athleteId: "you", at: "2026-01-08T10:00:00.000Z", distanceM: 12000, movingSec: 3600, effort: 12000 },
      ],
    };
    const index = indexCompetitionReplay(replay, "metric");
    const markers = competitionReplayScrubberMarkers(index, "you");
    expect(markers.length).toBeGreaterThanOrEqual(1);
    expect(markers.some((marker) => marker.kind === "loss")).toBe(true);
    expect(markers.some((marker) => marker.kind === "gain")).toBe(true);
    expect(markers.every((marker) => marker.timeFraction >= 0 && marker.timeFraction <= 1)).toBe(true);
  });

  it("uses wall-clock timeFraction for walking replays", () => {
    const replay: CompetitionReplay = {
      sport: "walking",
      track: "open",
      periodStart: "2026-01-05T05:00:00.000Z",
      periodEnd: "2026-01-12T05:00:00.000Z",
      through: "2026-01-10T12:00:00.000Z",
      scope: "field",
      athletes: [
        { id: "you", name: "You", you: true },
        { id: "rival", name: "Rival", you: false },
      ],
      events: [
        { id: "e1", athleteId: "you", at: "2026-01-06T10:00:00.000Z", distanceM: 1, movingSec: 0, effort: 5000 },
        { id: "e2", athleteId: "rival", at: "2026-01-07T10:00:00.000Z", distanceM: 1, movingSec: 0, effort: 8000 },
        { id: "e3", athleteId: "you", at: "2026-01-08T10:00:00.000Z", distanceM: 1, movingSec: 0, effort: 12000 },
      ],
    };
    const index = indexCompetitionReplay(replay, "metric");
    const markers = competitionReplayScrubberMarkers(index, "you");
    expect(markers.length).toBeGreaterThanOrEqual(1);
    expect(markers.every((marker) => marker.timeFraction > 0 && marker.timeFraction < 1)).toBe(true);
    for (let i = 1; i < markers.length; i++) {
      expect(markers[i]!.timeFraction).toBeGreaterThanOrEqual(markers[i - 1]!.timeFraction);
    }
  });
});