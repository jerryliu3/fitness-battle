import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), user: vi.fn(), persist: vi.fn() }));
vi.mock("./fitness-store", () => ({ createProviderStore: () => undefined, serviceDb: () => ({ rpc: mocks.rpc }), userIdForAthlete: mocks.user, persistSyncedActivities: mocks.persist }));
vi.mock("./garmin-record-store", () => ({ storeGarminRecord: vi.fn(), persistGarminSleep: vi.fn(), fetchGarminFile: vi.fn() }));
import { drainGarminPush, enqueueGarminPush, isPermanentGarminError, secretMatches } from "./garmin-inbox";

const raw = JSON.stringify({ activities: [{ userId: "garmin-user", summaryId: "123", activityType: "RUNNING", startTimeInSeconds: 1700000000, durationInSeconds: 200, distanceInMeters: 1000 }] });
describe("Garmin durable inbox", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it("requires a sufficiently strong matching secret", () => {
    expect(secretMatches("x", "x")).toBe(false);
    expect(secretMatches("a".repeat(32), "a".repeat(32))).toBe(true);
    expect(secretMatches("b".repeat(32), "a".repeat(32))).toBe(false);
  });
  it("stores a stable digest before acknowledging and rejects invalid payloads", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    await enqueueGarminPush(raw); await enqueueGarminPush(raw);
    expect(mocks.rpc.mock.calls[0][1].p_items[0].hash).toBe(mocks.rpc.mock.calls[1][1].p_items[0].hash);
    await expect(enqueueGarminPush('{}')).rejects.toThrow('invalid_payload');
  });
  it("finishes a leased delivery only after persistence", async () => {
    mocks.rpc.mockImplementation(async (name) => name === "claim_garmin_push" ? { data: [{ id: 1, lease_id: "lease", payload: JSON.parse(raw) }], error: null } : { error: null });
    mocks.user.mockResolvedValue("app-user"); mocks.persist.mockResolvedValue(true);
    await drainGarminPush(1);
    expect(mocks.persist).toHaveBeenCalledWith("app-user", [expect.objectContaining({ externalId: "123", provider: "garmin" })]);
    expect(mocks.rpc).toHaveBeenLastCalledWith("finish_garmin_push", { p_id: 1, p_lease: "lease", p_success: true });
  });
  it("releases failures for retry, including a user mapping race", async () => {
    mocks.rpc.mockImplementation(async name => name === "claim_garmin_push" ? { data: [{ id: 1, lease_id: "lease", payload: JSON.parse(raw) }], error: null } : { error: null });
    mocks.user.mockResolvedValue(null);
    await expect(drainGarminPush(1)).resolves.toEqual({ processed: 1, failed: 1 });
    expect(mocks.rpc).toHaveBeenLastCalledWith("finish_garmin_push", { p_id: 1, p_lease: "lease", p_success: false });
  });
  it("dead-letters deterministic permanent failures instead of retrying", async () => {
    const filePayload = { activityFiles: [{ userId: "garmin-user", summaryId: "123-file", activityId: 123, fileType: "FIT", callbackURL: "https://apis.garmin.com/wellness-api/rest/activityFile?id=123" }] };
    const { fetchGarminFile } = await import("./garmin-record-store");
    vi.mocked(fetchGarminFile).mockRejectedValueOnce(new Error("invalid_activity_file_sessions"));
    mocks.user.mockResolvedValue("app-user");
    mocks.rpc.mockImplementation(async name => name === "claim_garmin_push" ? { data: [{ id: 2, lease_id: "lease-2", payload: filePayload }], error: null } : { error: null });
    await expect(drainGarminPush(1)).resolves.toEqual({ processed: 1, failed: 0, deadLettered: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith("dead_letter_garmin_push", { p_id: 2, p_lease: "lease-2", p_error: "invalid_activity_file_sessions" });
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_garmin_push", expect.anything());
  });
  it("classifies 4xx download failures (except 429) as permanent and 5xx/429 as retryable", () => {
    expect(isPermanentGarminError("garmin_file_download_failed:401")).toBe(true);
    expect(isPermanentGarminError("garmin_file_download_failed:404")).toBe(true);
    expect(isPermanentGarminError("garmin_file_download_failed:429")).toBe(false);
    expect(isPermanentGarminError("garmin_file_download_failed:503")).toBe(false);
    expect(isPermanentGarminError("garmin_user_not_found")).toBe(false);
  });
});
