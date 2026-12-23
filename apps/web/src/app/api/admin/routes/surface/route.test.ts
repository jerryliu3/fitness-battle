import { beforeEach, expect, it, vi } from "vitest";
import { ONBOARDING_OVERTAKE_SURFACE_ID } from "@fitness-battle/shared";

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

const input = { surfaceId: ONBOARDING_OVERTAKE_SURFACE_ID, routeId: "park-loop" };
function request(body: unknown = input, origin = "https://test") {
  return new Request("https://test/api/admin/routes/surface", {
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

it("rejects unauthorized or cross-origin writes before creating the service client", async () => {
  mock.actor = null;
  expect((await POST(request())).status).toBe(403);
  mock.actor = "admin";
  expect((await POST(request(input, "https://elsewhere.test"))).status).toBe(403);
  expect(mock.database).not.toHaveBeenCalled();
});

it("rejects non-editable surfaces and malformed route IDs", async () => {
  expect((await POST(request({ ...input, surfaceId: "weekly-competition" }))).status).toBe(400);
  expect((await POST(request({ ...input, routeId: "INVALID!" }))).status).toBe(400);
  expect(mock.database).not.toHaveBeenCalled();
});

it("uses the authorized actor to assign the onboarding surface and disables caching", async () => {
  const surface = { surface_id: input.surfaceId, route_id: input.routeId };
  mock.rpc.mockResolvedValue({ data: surface, error: null });
  const response = await POST(request({ ...input, actor: "forged" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ surface });
  expect(mock.rpc).toHaveBeenCalledWith("admin_assign_route_surface", {
    p_actor_id: "admin", p_surface_id: input.surfaceId, p_route_id: input.routeId,
  });
});

it("reports a missing route without exposing database details", async () => {
  mock.rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "private detail" } });
  const response = await POST(request());
  expect(response.status).toBe(404);
  expect((await response.json()).error).toBe("Route not found. Reload the catalog.");
});
