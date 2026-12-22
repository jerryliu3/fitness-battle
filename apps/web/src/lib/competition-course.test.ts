import { beforeEach, expect, it, vi } from "vitest";
import {
  competitionEasternWeekStartIso,
  weeklyEventRouteId,
} from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({ snapshot: vi.fn(), catalog: vi.fn(), route: vi.fn(), save: vi.fn(), from: vi.fn(), filter: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./competition-authority", () => ({ competitionAuthorityDatabase: () => ({ from: mock.from }) }));
import { registeredCompetitionVenue } from "./competition-course";
const waveStart = "2026-11-09T11:00:00Z";
const waveEnd = "2026-11-16T05:00:00Z";
const periodStart = competitionEasternWeekStartIso(waveStart);
const frozen = {
  route_id: "route-a",
  route_name: "Frozen course",
  route_location: "Boston, MA",
  coordinates: [[0, 0], [.02, 0]],
};
beforeEach(() => {
  vi.resetAllMocks();
  mock.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: (...args: unknown[]) => { mock.filter(table, ...args); return query; },
      order: mock.catalog,
      maybeSingle: mock.snapshot,
      single: mock.route,
      upsert: mock.save,
    };
    return query;
  });
  mock.save.mockResolvedValue({ error: null });
});
it("returns the frozen geometry without consulting the editable catalog", async () => {
  mock.snapshot.mockResolvedValue({ data: frozen, error: null });
  const result = await registeredCompetitionVenue("running", waveStart, waveEnd);
  expect(result.course.name).toBe(frozen.route_name);
  expect(result.location).toBe("Boston, MA");
  expect(mock.catalog).not.toHaveBeenCalled();
  expect(mock.save).not.toHaveBeenCalled();
});
it("returns the persisted winner if another reader assigns a route concurrently", async () => {
  mock.snapshot.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: frozen, error: null });
  mock.catalog.mockResolvedValue({ data: [{ id: "a" }, { id: "b" }, { id: "c" }], error: null });
  const routeId = weeklyEventRouteId(periodStart, "running", ["a", "b", "c"])!;
  mock.route.mockResolvedValue({
    data: {
      id: routeId,
      name: "Candidate course",
      location: "Chicago, IL",
      coordinates: [[1, 1], [1.02, 1]],
      matched_geometry: null,
      active_geometry_source: "raw",
      match_status: "pending",
    },
    error: null,
  });
  const result = await registeredCompetitionVenue("running", waveStart, waveEnd);
  expect(mock.filter).toHaveBeenCalledWith("weekly_event_venues", "period_start", periodStart);
  expect(mock.filter).toHaveBeenCalledWith("race_routes", "id", routeId);
  expect(mock.save).toHaveBeenCalledWith(expect.objectContaining({ period_start: periodStart, event_key: "running" }), {
    onConflict: "period_start,event_key",
    ignoreDuplicates: true,
  });
  expect(result.course.name).toBe("Frozen course");
});
it("does not invent a preview when the active catalog is empty", async () => {
  mock.snapshot.mockResolvedValue({ data: null, error: null });
  mock.catalog.mockResolvedValue({ data: [], error: null });
  await expect(registeredCompetitionVenue("walking", waveStart, waveEnd)).rejects.toThrow("competition_route_unavailable");
  expect(mock.save).not.toHaveBeenCalled();
});