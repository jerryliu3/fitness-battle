import { describe, expect, it } from "vitest";
import {
  competitionReplayMarkersCrossed,
  competitionReplayMarkersCrossedBidirectional,
  competitionReplayScrubberMarkers,
  competitionReplayScrubberPassChip,
  competitionReplayScrubberSeekCursor,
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

  it("aggregates crossed gain markers into a pass chip", () => {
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
    const gain = markers.find((marker) => marker.kind === "gain");
    expect(gain).toBeDefined();
    const crossed = competitionReplayMarkersCrossed(markers, gain!.cursor - 1, gain!.cursor);
    expect(crossed.some((marker) => marker.kind === "gain")).toBe(true);
    expect(competitionReplayScrubberPassChip(crossed)?.tone).toBe("gain");
  });

  it("seeks to the instant before a rank tick", () => {
    expect(competitionReplayScrubberSeekCursor(0)).toBe(0);
    expect(competitionReplayScrubberSeekCursor(3)).toBe(2.5);
  });

  it("detects markers crossed while scrubbing backward", () => {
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
    const gain = markers.find((marker) => marker.kind === "gain");
    expect(gain).toBeDefined();
    const crossed = competitionReplayMarkersCrossedBidirectional(markers, gain!.cursor, gain!.cursor - 1);
    expect(crossed.some((marker) => marker.id === gain!.id)).toBe(true);
  });

  it("never emits overtakes at the starting line and personalizes markers per athlete", () => {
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
        // Both start at 0 (starting line). Rival moving first does NOT overtake "you" at 0.
        { id: "e1", athleteId: "rival", at: "2026-01-06T10:00:00.000Z", distanceM: 5000, movingSec: 1800, effort: 5000 },
        // "you" overtakes "rival" from behind (0 < 5) to ahead (8 > 5).
        { id: "e2", athleteId: "you", at: "2026-01-07T10:00:00.000Z", distanceM: 8000, movingSec: 2400, effort: 8000 },
      ],
    };
    const index = indexCompetitionReplay(replay, "metric");
    const yourMarkers = competitionReplayScrubberMarkers(index, "you");
    const rivalMarkers = competitionReplayScrubberMarkers(index, "rival");
    expect(yourMarkers.map((m) => [m.cursor, m.kind])).toEqual([[2, "gain"]]);
    expect(rivalMarkers.map((m) => [m.cursor, m.kind])).toEqual([[2, "loss"]]);
  });

  it("emits pass effects for every peer overtaken in a single step", () => {
    const replay: CompetitionReplay = {
      sport: "running",
      track: "verified",
      periodStart: "2026-01-05T05:00:00.000Z",
      periodEnd: "2026-01-12T05:00:00.000Z",
      through: "2026-01-10T12:00:00.000Z",
      scope: "field",
      athletes: [
        { id: "you", name: "You", you: true },
        { id: "a", name: "A", you: false },
        { id: "b", name: "B", you: false },
      ],
      events: [
        { id: "e1", athleteId: "a", at: "2026-01-06T10:00:00.000Z", distanceM: 3000, movingSec: 1200, effort: 3000 },
        { id: "e2", athleteId: "b", at: "2026-01-06T11:00:00.000Z", distanceM: 5000, movingSec: 1800, effort: 5000 },
        { id: "e3", athleteId: "you", at: "2026-01-07T10:00:00.000Z", distanceM: 8000, movingSec: 2400, effort: 8000 },
      ],
    };
    const index = indexCompetitionReplay(replay, "metric");
    const markers = competitionReplayScrubberMarkers(index, "you");
    // "you" at 0 crosses a=3 and b=5 inside e3 [10:00..10:40] at exact 3/8 (10:15:00) and 5/8 (10:25:00).
    expect(markers).toHaveLength(2);
    expect(markers[0]!.peerIds).toEqual(["a"]);
    expect(markers[1]!.peerIds).toEqual(["b"]);
    expect(markers[0]!.timeMs).toBeCloseTo(Date.parse("2026-01-07T10:15:00.000Z"), -2);
    expect(markers[1]!.timeMs).toBeCloseTo(Date.parse("2026-01-07T10:25:00.000Z"), -2);
  });

  it("does not emit an overtake when merely catching up to an exact tie", () => {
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
        { id: "e1", athleteId: "rival", at: "2026-01-06T10:00:00.000Z", distanceM: 5000, movingSec: 1200, effort: 5000 },
        { id: "e2", athleteId: "you", at: "2026-01-07T09:30:00.000Z", distanceM: 5000, movingSec: 1800, effort: 5000 },
      ],
    };
    const markers = competitionReplayScrubberMarkers(indexCompetitionReplay(replay, "metric"), "you");
    expect(markers).toEqual([]);
  });
});