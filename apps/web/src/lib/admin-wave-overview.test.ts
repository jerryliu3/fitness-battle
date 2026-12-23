import { expect, it } from "vitest";
import { buildAdminWaveIndex, waveLifecycle } from "./admin-wave-overview";

const start = "2026-03-08T10:00:00.000Z";
it("merges actual wave starts and event-only weeks without inventing assignments", () => {
  const rows = buildAdminWaveIndex([{ wave_start: start }, { wave_start: "2026-03-08T05:00:00-05:00" }], [], [
    { period_start: "2026-03-02T05:00:00Z", event_key: "running" },
    { period_start: "2026-03-09T04:00:00Z", event_key: "cycling" },
  ]);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ kind: "week", periodStart: "2026-03-09T04:00:00.000Z", legacyAssignment: null, eventVenueCount: 1 });
  expect(rows[1]).toMatchObject({ kind: "wave", startsAt: start, fieldCount: 2, eventVenueCount: 1, legacyAssignment: null });
});
it("uses DST-aware Eastern end and the exclusive boundary for lifecycle", () => {
  const [row] = buildAdminWaveIndex([{ wave_start: start }], [], []);
  expect(row!.endsAt).toBe("2026-03-09T04:00:00.000Z");
  expect(waveLifecycle(row!, Date.parse(start) - 1)).toBe("upcoming");
  expect(waveLifecycle(row!, Date.parse(start))).toBe("current");
  expect(waveLifecycle(row!, Date.parse(row!.endsAt))).toBe("past");
});
