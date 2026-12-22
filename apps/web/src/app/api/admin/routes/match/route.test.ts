import { expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  authorize: vi.fn(),
  adminDb: vi.fn(),
  matchOne: vi.fn(),
  matchMany: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  authorizeAdmin: mock.authorize,
  adminDatabase: mock.adminDb,
}));
vi.mock("@/lib/env", () => ({ serverEnv: { geoapifyApiKey: "test-key" } }));
vi.mock("@/lib/map-matching/match-race-route", () => ({
  matchRaceRouteCatalogEntryFromEnv: mock.matchOne,
  matchRaceRouteCatalogEntriesFromEnv: mock.matchMany,
}));

import { POST } from "./route";

it("requires admin", async () => {
  mock.authorize.mockResolvedValue(false);
  const response = await POST(new Request("https://test/api/admin/routes/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ routeId: "central-park-loop" }),
  }));
  expect(response.status).toBe(403);
});

it("runs map matching for a catalog route", async () => {
  mock.authorize.mockResolvedValue("admin-id");
  mock.adminDb.mockReturnValue({});
  mock.matchOne.mockResolvedValue({
    route: { id: "central-park-loop", coordinates: [[0, 0], [0.01, 0]], match_status: "matched" },
    result: { status: "matched", metrics: { unmatched_ratio: 0 } },
  });
  const response = await POST(new Request("https://test/api/admin/routes/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ routeId: "central-park-loop", mode: "walk" }),
  }));
  expect(response.status).toBe(200);
  expect(mock.matchOne).toHaveBeenCalledWith({}, "central-park-loop", "walk");
});

it("batch matches active routes", async () => {
  mock.authorize.mockResolvedValue("admin-id");
  mock.adminDb.mockReturnValue({});
  mock.matchMany.mockResolvedValue([{ routeId: "a", status: "matched" }]);
  const response = await POST(new Request("https://test/api/admin/routes/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allActive: true, mode: "bicycle" }),
  }));
  expect(response.status).toBe(200);
  expect(mock.matchMany).toHaveBeenCalledWith({}, { routeIds: undefined, activeOnly: true, mode: "bicycle" });
});