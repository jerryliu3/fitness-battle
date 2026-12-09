import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ drain: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/env", () => ({ serverEnv: { cronSecret: "a".repeat(32) } }));
vi.mock("@/lib/fitness-store", () => ({ serviceDb: () => ({ rpc: m.rpc }) }));
vi.mock("@/lib/garmin-inbox", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/garmin-inbox")>()), drainGarminPush: m.drain }));
import { GET } from "./route";

describe("Garmin retry endpoint", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it("returns 200 when permanent failures are dead-lettered and 503 when transient failures remain", async () => {
    const auth = { headers: { authorization: `Bearer ${"a".repeat(32)}` } };
    m.drain.mockResolvedValueOnce({ processed: 1, failed: 0, deadLettered: 1 });
    expect((await GET(new Request("https://example.com/api/fitness/garmin/retry", auth))).status).toBe(200);
    m.drain.mockResolvedValueOnce({ processed: 1, failed: 1 });
    expect((await GET(new Request("https://example.com/api/fitness/garmin/retry", auth))).status).toBe(503);
  });
});
