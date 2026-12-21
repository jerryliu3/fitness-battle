import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: vi.fn(),
  window: vi.fn(),
  stage: vi.fn(),
  connection: vi.fn(),
  sync: vi.fn(),
  route: vi.fn(),
}));
vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId: mock.user }));
vi.mock("@/lib/fitness-history", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fitness-history")>();
  return {
    ...actual,
    fitnessSyncWindow: mock.window,
    stageFitnessHistoryReview: mock.stage,
  };
});
vi.mock("@/lib/fitness", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fitness")>();
  return {
    ...actual,
    isOAuthProvider: (p: string) => ["strava", "whoop", "oura", "garmin"].includes(p),
    getServerFitnessProvider: () => ({
      getConnection: mock.connection,
      syncActivities: mock.sync,
      routeForActivity: mock.route,
    }),
  };
});

import { POST } from "./route";

function req(body: unknown) {
  return new Request("http://localhost/api/fitness/history/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.user.mockResolvedValue("owner");
  mock.connection.mockResolvedValue({ status: "connected" });
  mock.window.mockResolvedValue({
    since: "2026-09-01T00:00:00.000Z",
    until: "2026-12-01T00:00:00.000Z",
    mode: "initial",
    baselineSince: "2026-09-01T00:00:00.000Z",
    highlightSince: "2020-01-01T00:00:00.000Z",
  });
});

it("clamps chunked scan windows to the lease highlight floor", async () => {
  mock.sync.mockResolvedValue({ activities: [{ id: "whoop-1" }], usedMock: false });
  const res = await POST(req({
    action: "scan",
    provider: "whoop",
    historyLease: "lease",
    since: "2018-01-01T00:00:00.000Z",
    until: "2021-01-01T00:00:00.000Z",
  }));
  expect(res.status).toBe(200);
  expect(mock.sync).toHaveBeenCalledWith("owner", {
    since: "2020-01-01T00:00:00.000Z",
    until: "2021-01-01T00:00:00.000Z",
    advanceCursor: false,
  });
});

it("rejects scan when the provider rollout is disabled", async () => {
  const res = await POST(req({
    action: "scan",
    provider: "strava",
    historyLease: "lease",
    since: "2020-01-01T00:00:00.000Z",
    until: "2021-01-01T00:00:00.000Z",
  }));
  expect(res.status).toBe(503);
  expect(mock.sync).not.toHaveBeenCalled();
});

it("rejects split batches when the provider rollout is disabled", async () => {
  const res = await POST(req({
    action: "splits",
    provider: "strava",
    historyLease: "lease",
    items: [{ externalId: "101", sport: "running", distanceM: 10000 }],
  }));
  expect(res.status).toBe(503);
  expect(mock.route).not.toHaveBeenCalled();
});

it("stages validated baseline + highlight activities in initial mode", async () => {
  mock.stage.mockResolvedValue(true);
  const res = await POST(req({
    action: "stage",
    provider: "whoop",
    historyLease: "lease",
    activities: [
      { externalId: "old-pb", startedAt: "2022-01-01T12:00:00Z", categorySlug: "running", metricValue: 5000, movingSec: 1200 },
      { externalId: "old-slow", startedAt: "2023-01-01T12:00:00Z", categorySlug: "running", metricValue: 4000, movingSec: 1100 },
      { externalId: "recent", startedAt: "2026-11-01T12:00:00Z", categorySlug: "running", metricValue: 5000, movingSec: 1500 },
    ],
  }));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.staged).toBe(true);
  expect(body.activities.map((a: { externalId: string }) => a.externalId)).toEqual(["old-pb", "recent"]);
});
