import { expect, it } from "vitest";
import { crewLineup, crewOverview, crewReplayEvents, crewReplayHighlightMember, readCrewReplay, type CrewOverviewInput } from "./crew-overview";
const input: CrewOverviewInput = {
  now: "2026-11-11T18:00:00Z", sport: "running", format: "volume", targetSessions: 4, targetDistanceM: 1000, units: "metric",
  members: [{ user_id: "a", display_name: "Alice" }, { user_id: "b", display_name: "Bob" }],
  entries: [{ user_id: "a", distance_m: 1000, moving_sec: 600, started_at: "2026-11-10T12:00:00Z" }, { user_id: "b", distance_m: 500, moving_sec: 300, started_at: "2026-11-10T12:00:00Z" }],
};
it("smoothly replays individual contributions even when all timestamps match", () => {
  const events = crewReplayEvents(input, input.entries);
  expect(crewOverview(input, 0, events).relay.model.total).toBe(0);
  expect(crewOverview(input, 0.25, events).relay.model.total).toBe(500);
  expect(crewOverview(input, 0.5, events).relay.model.total).toBe(1000);
  expect(crewOverview(input, 0.75, events).relay.model.total).toBe(1250);
  const before = crewOverview(input, 0.25, events).relay.model;
  const after = crewOverview(input, 1, events).relay.model;
  expect(before.finish).toBe(after.finish);
  expect(before.segments.map(s => [s.id, s.color])).toEqual(after.segments.map(s => [s.id, s.color]));
});
it("highlights the active replay contributor while scrubbing", () => {
  const events = crewReplayEvents(input, input.entries);
  expect(crewReplayHighlightMember(events, 0)).toBe("a");
  expect(crewReplayHighlightMember(events, 0.6)).toBe("b");
  expect(crewReplayHighlightMember(events, 1)).toBeNull();
});

it("omits future, out-of-week and non-member replay events", () => {
  const extra = [
    { ...input.entries[0]!, started_at: "2026-11-08T12:00:00Z" },
    { ...input.entries[0]!, started_at: "2026-11-12T12:00:00Z" },
    { ...input.entries[0]!, user_id: "outsider" },
  ];
  expect(crewReplayEvents(input, [...input.entries, ...extra])).toHaveLength(2);
});
it("orders the lineup by exact weekly distance, preserving zero contributors", () => {
  const members = [...input.members, { user_id: "c", display_name: "Carla" }];
  expect(crewLineup(members.reverse(), input.entries, "running").map(m => m.user_id)).toEqual(["a", "b", "c"]);
});
it("drives the 3D relay reading, unit, and finish position from the active contract", () => {
  const timeView = crewOverview({ ...input, contract: { metric: "moving_sec", target: 3600 } });
  expect(timeView.reading).toBe("0.3");
  expect(timeView.targetReading).toBe("1");
  expect(timeView.unit).toBe("hours");
  expect(timeView.relay.model.target).toBe(3600);
  expect(timeView.relay.model.finish).toBeCloseTo(1 / 1.2, 4);
  const sessionsView = crewOverview({ ...input, contract: { metric: "sessions", target: 2 } });
  expect(sessionsView.reading).toBe("2");
  expect(sessionsView.targetReading).toBe("2");
  expect(sessionsView.unit).toBe("sessions");
  expect(sessionsView.complete).toBe(true);
  expect(sessionsView.remainingText).toBe("Goal reached");
  expect(timeView.remainingText).toBe("0.8 hours to go");
  const noTargetView = crewOverview({ ...input, format: "volume", targetDistanceM: 0, contract: null });
  expect(noTargetView.remainingText).toBeNull();
  const nearTimeView = crewOverview({ ...input, contract: { metric: "moving_sec", target: 1000 } });
  expect(nearTimeView.remainingText).toBe("0.1 hours to go");
});

it("includes all sports in readCrewReplay when sport is null and filters when specified", async () => {
  const page = async () => ({
    activities: [
      { id: "1", userId: "a", name: "Alice", avatarUrl: null, sport: "running" as const, startedAt: "2026-11-10T12:00:00Z", distanceM: 5000, movingSec: 1800, verified: true, source: "strava" },
      { id: "2", userId: "a", name: "Alice", avatarUrl: null, sport: "strength" as const, startedAt: "2026-11-11T12:00:00Z", distanceM: 0, movingSec: 3600, verified: false, source: "apple_health" },
    ],
    next: null,
  });
  expect(await readCrewReplay(page, null)).toHaveLength(2);
  expect(await readCrewReplay(page, "running")).toHaveLength(1);
});
