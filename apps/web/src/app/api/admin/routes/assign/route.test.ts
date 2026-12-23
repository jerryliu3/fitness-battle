import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  actor: "admin" as string | null,
  database: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  authorizeAdmin: async () => mock.actor,
  adminDatabase: mock.database,
}));
import { POST } from "./route";

const input = { waveStart: "2026-12-28T11:00:00.000Z", routeId: "park-loop" };
function request(body: unknown = input, origin = "https://test") {
  return new Request("https://test/api/admin/routes/assign", {
    method: "POST",
    headers: { origin },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.actor = "admin";
  mock.database.mockReturnValue({ rpc: mock.rpc });
});

it("rejects non-admin and cross-origin assignments before creating the service client", async () => {
  mock.actor = null;
  expect((await POST(request())).status).toBe(403);
  mock.actor = "admin";
  expect((await POST(request(input, "https://elsewhere.test"))).status).toBe(403);
  expect(mock.database).not.toHaveBeenCalled();
});

it("rejects invalid wave times and route IDs before writing", async () => {
  expect((await POST(request({ ...input, waveStart: "invalid" }))).status).toBe(400);
  expect((await POST(request({ ...input, routeId: "INVALID!" }))).status).toBe(400);
  expect(mock.database).not.toHaveBeenCalled();
});

it("uses the authorized actor and returns the saved assignment without caching", async () => {
  const assignment = { wave_start: input.waveStart, route_id: input.routeId };
  mock.rpc.mockResolvedValue({ data: assignment, error: null });
  const response = await POST(request({ ...input, actor: "forged" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ assignment });
  expect(mock.rpc).toHaveBeenCalledWith("admin_assign_weekly_race_route", {
    p_actor_id: "admin", p_wave_start: input.waveStart, p_route_id: input.routeId,
  });
});

it("reports a started wave as frozen and a missing route as not found", async () => {
  mock.rpc.mockResolvedValueOnce({ data: null, error: { code: "40001" } });
  const frozen = await POST(request());
  expect(frozen.status).toBe(409);
  expect((await frozen.json()).error).toContain("already started");
  mock.rpc.mockResolvedValueOnce({ data: null, error: { code: "23503" } });
  expect((await POST(request())).status).toBe(404);
});
