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