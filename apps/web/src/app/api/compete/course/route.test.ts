import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  owner: "owner" as string | null,
  rpc: vi.fn(),
  venue: vi.fn(),
  access: vi.fn(),
}));
vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId: async () => mock.owner }));
vi.mock("@/lib/competition-course", () => ({
  registeredCompetitionVenue: (...args: unknown[]) => mock.venue(...args),
  hasRegisteredVenueAccess: (...args: unknown[]) => mock.access(...args),
}));
vi.mock("@/lib/supabase/request", () => ({ createRequestClient: async () => ({ rpc: mock.rpc }) }));
import { GET } from "./route";
const start = "2026-10-26T04:00:00Z";
const end = "2026-11-02T05:00:00Z";
const url = `https://test/api/compete/course?sport=running&start=${start}&end=${end}`;
beforeEach(() => {
  mock.owner = "owner";
  vi.clearAllMocks();
  mock.rpc.mockReset();
  mock.venue.mockReset();
  mock.access.mockReset();
  mock.access.mockResolvedValue(false);
});
it("requires authentication and valid bounds", async () => {
  mock.owner = null;
  expect((await GET(new Request(url))).status).toBe(401);
  mock.owner = "owner";
  expect((await GET(new Request(url.replace("running", "invalid")))).status).toBe(400);
  expect((await GET(new Request(url.replace(end, start)))).status).toBe(400);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("allows strength and sleep venue reads with valid keys", async () => {
  mock.access.mockResolvedValue(true);
  mock.venue.mockResolvedValue({
    routeId: "route-a",
    location: "Boston, MA",
    course: { name: "Boston Marathon 2026", coordinates: [[0, 0], [.02, 0]] },
  });
  expect((await GET(new Request(url.replace("running", "strength")))).status).toBe(200);
  expect((await GET(new Request(url.replace("running", "sleep")))).status).toBe(200);
});
it("reads only the assigned course through the membership-checked RPC", async () => {
  mock.rpc.mockResolvedValue({
    data: {
      id: "route-a",
      name: "Park",
      location: "Boston, MA",
      coordinates: [[0, 0], [.02, 0]],
      periodStart: start,
      periodEnd: end,
    },
    error: null,
  });
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const body = await response.json();
  expect(body.name).toBe("Park");
  expect(body.location).toBe("Boston, MA");
  expect(mock.rpc).toHaveBeenCalledWith("competition_route", { p_sport: "running", p_start: start, p_end: end });
});
it("serves the registered event course without a field or roster read", async () => {
  mock.access.mockResolvedValue(true);
  mock.venue.mockResolvedValue({
    routeId: "route-a",
    location: "Boston, MA",
    course: { name: "Park", coordinates: [[0, 0], [.02, 0]], elevation: [{ distanceM: 0, elevationM: 42 }, { distanceM: 2224, elevationM: 51 }] },
  });
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    name: "Park", elevation: [{ distanceM: 0, elevationM: 42 }, { distanceM: 2224, elevationM: 51 }],
  });
  expect(mock.venue).toHaveBeenCalledWith("running", start, end);
  expect(mock.rpc).not.toHaveBeenCalled();
});