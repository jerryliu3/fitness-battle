import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: vi.fn(),
  begin: vi.fn(),
  beginHighlights: vi.fn(),
  finish: vi.fn(),
  status: vi.fn(),
  window: vi.fn(),
  persistHighlights: vi.fn(),
  persistBatch: vi.fn(),
  completeImport: vi.fn(),
}));
vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId: mock.user }));
vi.mock("@/lib/fitness-history", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fitness-history")>();
  return {
    ...actual,
    beginFitnessHistory: mock.begin,
    beginFitnessHighlights: mock.beginHighlights,
    finishFitnessHistory: mock.finish,
    fitnessHistoryStatus: mock.status,
    fitnessSyncWindow: mock.window,
  };
});
vi.mock("@/lib/fitness-store", () => ({
  persistHighlightActivities: mock.persistHighlights,
  persistHistoryBatch: mock.persistBatch,
  completeHistoryImport: mock.completeImport,
  persistReadiness: vi.fn(),
  createProviderStore: vi.fn(() => undefined),
  serviceDb: vi.fn(() => null),
}));
vi.mock("@/lib/daily-health-store", () => ({ persistDailyHealth: vi.fn() }));
vi.mock("@/lib/garmin-record-store", () => ({ persistSleepNight: vi.fn() }));
vi.mock("@/lib/daily-digest-push", () => ({ markRecoveryCheckedIn: vi.fn() }));
import { GET, PATCH, POST, PUT, DELETE } from "./route";

function request(body: unknown, method = "POST") {
  return new Request("http://localhost/api/fitness/history", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.user.mockResolvedValue("owner");
  mock.status.mockResolvedValue({ completed: false, provider: null, days: null });
});
it("requires authentication for reading and starting history imports", async () => {
  mock.user.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost/api/fitness/history"))).status).toBe(401);
  expect((await POST(request({ provider: "strava", days: 90 }))).status).toBe(401);
  expect(mock.begin).not.toHaveBeenCalled();
});
it.each([0, 91, 1.5, "30", null])("rejects invalid history ranges: %s", async days => {
  expect((await POST(request({ provider: "strava", days }))).status).toBe(400);
  expect(mock.begin).not.toHaveBeenCalled();
});
it("claims the authenticated account's selected range without completing it", async () => {
  mock.begin.mockResolvedValue({ lease: "ticket", since: "2026-10-18", until: "2026-11-17" });
  expect((await POST(request({ userId: "other", provider: "apple_health", days: 30 }))).status).toBe(200);
  expect(mock.begin).toHaveBeenCalledWith("owner", "apple_health", 30);
  expect(mock.finish).not.toHaveBeenCalled();
});
it("supports lookback and repeatable highlights mode", async () => {
  mock.begin.mockResolvedValue({ lease: "ticket-1", since: "2026-10-18", until: "2026-11-17", mode: "initial", lookback: "5y" });
  expect((await POST(request({ provider: "strava", days: 90, lookback: "5y" }))).status).toBe(200);
  expect(mock.begin).toHaveBeenCalledWith("owner", "strava", 90, "5y");

  mock.beginHighlights.mockResolvedValue({ lease: "hl-ticket", since: "2025-12-05", until: "2026-12-05", mode: "highlights", lookback: "1y" });
  expect((await POST(request({ provider: "apple_health", mode: "highlights", lookback: "1y" }))).status).toBe(200);
  expect(mock.beginHighlights).toHaveBeenCalledWith("owner", "apple_health", "1y");

  expect((await POST(request({ provider: "strava", mode: "highlights", lookback: "invalid" }))).status).toBe(400);
});
it("persists verified highlight activities via PATCH without modifying Effort", async () => {
  mock.window.mockResolvedValue({
    since: "2020-01-01T00:00:00.000Z",
    until: "2026-12-05T00:00:00.000Z",
    mode: "highlights",
    highlightSince: "2020-01-01T00:00:00.000Z",
  });
  mock.persistHighlights.mockResolvedValue(true);
  const res = await PATCH(request({
    provider: "strava",
    lease: "hl-ticket",
    activities: [
      { externalId: "1", startedAt: "2022-05-01T12:00:00Z", categorySlug: "running", metricValue: 5000, movingSec: 1200 },
      { externalId: "2", startedAt: "2023-05-01T12:00:00Z", categorySlug: "running", metricValue: 4000, movingSec: 1100 },
    ],
  }, "PATCH"));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ persisted: true, count: 1 });
  expect(mock.persistHighlights).toHaveBeenCalledWith(
    "owner",
    "strava",
    "hl-ticket",
    [expect.objectContaining({ externalId: "1", historyHighlight: true })],
  );
});
it("reports the durable account-wide lock", async () => {
  mock.status.mockResolvedValue({ completed: true, provider: "strava", days: 14 });
  expect(await (await GET(new Request("http://localhost/api/fitness/history"))).json()).toEqual({ completed: true, provider: "strava", days: 14 });
  mock.begin.mockRejectedValue(new Error("history_locked"));
  expect((await POST(request({ provider: "oura", days: 90 }))).status).toBe(409);
});
it("releases an unsuccessful attempt without consuming the import", async () => {
  expect((await DELETE(request({ lease: "ticket" }, "DELETE"))).status).toBe(200);
  expect(mock.finish).toHaveBeenCalledWith("owner", "ticket", false);
});
it("persists chunked full-history batches and finalizes boost via PUT", async () => {
  mock.window.mockResolvedValue({
    since: "2026-09-22T00:00:00.000Z",
    until: "2026-12-22T00:00:00.000Z",
    mode: "initial",
    baselineSince: "2026-09-22T00:00:00.000Z",
    highlightSince: "2008-01-01T00:00:00.000Z",
  });
  mock.persistBatch.mockResolvedValue(true);
  const batchRes = await PUT(request({
    action: "batch",
    provider: "apple_health",
    lease: "lease-1",
    activities: [
      { externalId: "old-1", startedAt: "2021-05-01T12:00:00Z", categorySlug: "running", metricValue: 5000, movingSec: 1200 },
    ],
  }, "PUT"));
  expect(batchRes.status).toBe(200);
  expect(await batchRes.json()).toEqual({ persisted: true, count: 1 });
  expect(mock.persistBatch).toHaveBeenCalledWith(
    "owner",
    "apple_health",
    "lease-1",
    [expect.objectContaining({ externalId: "old-1" })],
    "2026-09-22T00:00:00.000Z",
  );

  const award = { multiplier: 3, coveredHistoryDays: 90 };
  mock.completeImport.mockResolvedValue(award);
  const completeRes = await PUT(request({
    action: "complete",
    provider: "apple_health",
    lease: "lease-1",
    dailyHealth: [],
  }, "PUT"));
  expect(completeRes.status).toBe(200);
  expect(await completeRes.json()).toEqual({ persisted: true, boost: award });
});
