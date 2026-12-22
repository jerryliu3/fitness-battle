import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ actor: "admin" as string | null, rpc: vi.fn(), from: vi.fn(), database: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ authorizeAdmin: async () => mock.actor, adminDatabase: mock.database }));
import { GET, POST } from "./route";
const input = { id: "park-loop", name: "Park", location: "New York", coordinates: [[0, 0], [.02, 0]], is_active: true, updatedAt: null };
function request(body: unknown = input) { return new Request("https://test/api/admin/routes", { method: "POST", body: JSON.stringify(body) }); }
beforeEach(() => { vi.clearAllMocks(); mock.actor = "admin"; mock.database.mockReturnValue({ rpc: mock.rpc, from: mock.from }); });
it("checks owner authorization and same-origin writes before creating a service client", async () => {
  mock.actor = null;
  expect((await GET(new Request("https://test/api/admin/routes"))).status).toBe(403);
  expect((await POST(request())).status).toBe(403);
  mock.actor = "admin";
  const cross = request(); cross.headers.set("origin", "https://elsewhere.test");
  expect((await POST(cross)).status).toBe(403);
  expect(mock.database).not.toHaveBeenCalled();
});
it("reads metadata separately from an editable route", async () => {
  const catalog = { select: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [input], error: null }), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: input, error: null }) };
  const snapshots = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
  const surfaces = { select: vi.fn().mockResolvedValue({ data: [], error: null }) };
  mock.from.mockImplementation((table: string) => {
    if (table === "weekly_race_routes") return snapshots;
    if (table === "route_surface_assignments") return surfaces;
    return catalog;
  });
  const list = await GET(new Request("https://test/api/admin/routes"));
  expect(list.status).toBe(200); expect(list.headers.get("cache-control")).toBe("private, no-store");
  expect((await list.json()).overview.activeIds).toEqual(["park-loop"]);
  expect(catalog.select.mock.calls[0][0]).not.toContain("coordinates");
  expect(catalog.select.mock.calls[0][0]).not.toContain("matched_geometry");
  expect(catalog.select.mock.calls[0][0]).toContain("match_status");
  const detail = await GET(new Request("https://test/api/admin/routes?id=park-loop"));
  expect((await detail.json()).route.id).toBe("park-loop");
  expect(catalog.eq).toHaveBeenCalledWith("id", "park-loop");
});
it("validates and bounds geometry before any privileged write", async () => {
  expect((await POST(request({ ...input, coordinates: [[999, 0], [0, 0]] }))).status).toBe(400);
  expect((await POST(new Request("https://test/api/admin/routes", { method: "POST", body: 'x'.repeat(4 * 1024 * 1024 + 1) }))).status).toBe(413);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("saves through the audited RPC using the server-derived actor and observed revision", async () => {
  mock.rpc.mockResolvedValue({ data: { ...input, updated_at: "v2" }, error: null });
  expect((await POST(request({ ...input, actor: "forged", updatedAt: "2026-10-28T12:00:00Z" }))).status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledWith("admin_save_race_route", expect.objectContaining({ p_actor_id: "admin", p_expected_updated_at: "2026-10-28T12:00:00Z", p_route_id: "park-loop" }));
});
it("reports edit conflicts and keeps database details private", async () => {
  mock.rpc.mockResolvedValue({ error: { code: "40001", message: "sensitive" }, data: null });
  expect((await POST(request())).status).toBe(409);
  mock.rpc.mockRejectedValue(new Error("private credentials"));
  const response = await POST(request());
  expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain("credentials");
});

it("returns a bounded preview of authoritative matched geometry without exposing the editable record", async () => {
  const raw = Array.from({ length: 500 }, (_, i) => [0, i / 10000]);
  const matched = Array.from({ length: 500 }, (_, i) => [1, i / 10000]);
  const row = { coordinates: raw, matched_geometry: matched, active_geometry_source: "matched", match_status: "matched" };
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }) };
  mock.from.mockReturnValue(query);
  const response = await GET(new Request("https://test/api/admin/routes?id=park-loop&preview=1"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const data = await response.json();
  expect(Object.keys(data)).toEqual(["preview"]);
  expect(data.preview.source).toBe("matched");
  expect(data.preview.coordinates.length).toBeLessThanOrEqual(128);
  expect(data.preview.coordinates[0]).toEqual(matched[0]);
  expect(data.preview.coordinates.at(-1)).toEqual(matched.at(-1));
  expect(data.preview.distanceM).toBeGreaterThan(0);
  query.maybeSingle.mockResolvedValueOnce({ data: { ...row, match_status: "flagged" }, error: null });
  const flagged = await GET(new Request("https://test/api/admin/routes?id=park-loop&preview=1"));
  expect((await flagged.json()).preview).toMatchObject({ source: "raw", coordinates: expect.arrayContaining([raw[0]]) });
});

it("checks admin authorization and route ID before preview reads", async () => {
  mock.actor = null;
  expect((await GET(new Request("https://test/api/admin/routes?id=park-loop&preview=1"))).status).toBe(403);
  mock.actor = "admin";
  expect((await GET(new Request("https://test/api/admin/routes?preview=1"))).status).toBe(400);
  expect((await GET(new Request("https://test/api/admin/routes?id=bad%20id&preview=1"))).status).toBe(400);
  expect(mock.from).not.toHaveBeenCalled();
});

it("reads stored event and legacy geometry independently without consulting the catalog", async () => {
  const start = "2026-12-22T11:00:00.000Z";
  const eventPoints = Array.from({ length: 500 }, (_, i) => [1, i / 10000]);
  const legacyPoints = [[2,0],[2,.02]];
  const venues = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({
    data: [{ event_key: "running", route_id: "event-route", route_name: "Event snapshot", route_location: "", coordinates: eventPoints, created_at: start }], error: null,
  }) };
  const legacy = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({
    data: { route_id: "legacy-route", route_name: "Legacy snapshot", coordinates: legacyPoints, created_at: start }, error: null,
  }) };
  const fields = { select: vi.fn().mockReturnThis(), in: vi.fn().mockResolvedValue({ data: [], error: null }) };
  mock.from.mockImplementation((table: string) => table === "weekly_event_venues" ? venues : table === "weekly_race_routes" ? legacy : fields);
  const response = await GET(new Request(`https://test/api/admin/routes?waveDetail=${encodeURIComponent(start)}&kind=wave`));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const { detail } = await response.json();
  expect(venues.eq).toHaveBeenCalledWith("period_start", "2026-12-21T05:00:00.000Z");
  expect(legacy.eq).toHaveBeenCalledWith("wave_start", start);
  expect(detail.legacy.coordinates).toEqual(legacyPoints);
  expect(detail.eventVenues[0].coordinates.length).toBeLessThanOrEqual(256);
  expect(detail.eventVenues[0].coordinates[0]).toEqual(eventPoints[0]);
  expect(mock.from).not.toHaveBeenCalledWith("race_routes");
  expect(mock.rpc).not.toHaveBeenCalled();
});

it("does not invent geometry for an event-only week or unauthorized detail", async () => {
  const start = "2026-12-21T05:00:00.000Z";
  mock.actor = null;
  expect((await GET(new Request(`https://test/api/admin/routes?waveDetail=${start}&kind=week`))).status).toBe(403);
  expect(mock.from).not.toHaveBeenCalled();
  mock.actor = "admin";
  const venues = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [], error: null }) };
  mock.from.mockReturnValue(venues);
  const response = await GET(new Request(`https://test/api/admin/routes?waveDetail=${start}&kind=week`));
  expect((await response.json()).detail).toEqual({ key: `week:${start}`, legacy: null, eventVenues: [], participants: [] });
  expect(mock.from).toHaveBeenCalledTimes(1);
  expect(mock.from).toHaveBeenCalledWith("weekly_event_venues");
});

it("indexes recorded waves and event-only weeks with metadata-only bounded queries", async () => {
  const query = (data: unknown[]) => ({ select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data, error: null }) });
  const catalog = { select: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [input], error: null }) };
  const fields = query([{ wave_start: "2026-12-22T11:00:00Z" }]);
  const venues = query([{ period_start: "2026-12-28T05:00:00Z", event_key: "running" }]);
  const legacy = query([]);
  const surfaces = { select: vi.fn().mockResolvedValue({ data: [], error: null }) };
  mock.from.mockImplementation((table: string) => table === "week_fields" ? fields : table === "weekly_event_venues" ? venues : table === "weekly_race_routes" ? legacy : table === "route_surface_assignments" ? surfaces : catalog);
  const response = await GET(new Request("https://test/api/admin/routes?waveIndex=1"));
  expect(response.status).toBe(200);
  const { waveIndex } = await response.json();
  expect(waveIndex.entries.map((row: { kind: string }) => row.kind)).toEqual(["week", "wave"]);
  expect(venues.select).toHaveBeenCalledWith("period_start,event_key");
  expect(fields.select).toHaveBeenCalledWith("wave_start");
  expect(mock.rpc).not.toHaveBeenCalled();
});
