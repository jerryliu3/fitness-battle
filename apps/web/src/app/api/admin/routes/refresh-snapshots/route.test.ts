import { expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  authorize: vi.fn(),
  adminDb: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  authorizeAdmin: mock.authorize,
  adminDatabase: mock.adminDb,
}));

import { POST } from "./route";

it("refreshes in-progress snapshots", async () => {
  mock.authorize.mockResolvedValue("admin");
  mock.adminDb.mockReturnValue({ rpc: mock.rpc });
  mock.rpc.mockResolvedValue({ data: { weekly_event_venues: 3, weekly_race_routes: 1 }, error: null });
  const response = await POST(new Request("https://test/api/admin/routes/refresh-snapshots", { method: "POST" }));
  expect(response.status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledWith("admin_refresh_frozen_route_snapshots", {
    p_actor_id: "admin",
    p_period_start: null,
    p_wave_start: null,
  });
});
it("rejects malformed or past scoped refreshes instead of widening them to all weeks", async () => {
  mock.rpc.mockClear();
  mock.authorize.mockResolvedValue("admin");
  const request = (body: string) => new Request("https://test/api/admin/routes/refresh-snapshots", { method: "POST", body });
  expect((await POST(request("{"))).status).toBe(400);
  expect((await POST(request(JSON.stringify({ waveStart: "invalid" })))).status).toBe(400);
  expect((await POST(request(JSON.stringify({ wave_start: "2026-12-21" })))).status).toBe(400);
  expect((await POST(request(JSON.stringify({ waveStart: "2020-01-06T11:00:00Z" })))).status).toBe(409);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("scopes a valid wave refresh to its Eastern week and exact wave start", async () => {
  mock.authorize.mockResolvedValue("admin");
  mock.adminDb.mockReturnValue({ rpc: mock.rpc });
  mock.rpc.mockResolvedValue({ data: { weekly_event_venues: 2, weekly_race_routes: 1 }, error: null });
  const waveStart = "2099-01-05T11:00:00.000Z";
  const response = await POST(new Request("https://test/api/admin/routes/refresh-snapshots", { method: "POST", body: JSON.stringify({ waveStart }) }));
  expect(response.status).toBe(200);
  expect(mock.rpc).toHaveBeenLastCalledWith("admin_refresh_frozen_route_snapshots", {
    p_actor_id: "admin", p_period_start: "2099-01-05T05:00:00.000Z", p_wave_start: waveStart,
  });
});
