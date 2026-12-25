import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveRequestUserId, createRequestClient } = vi.hoisted(() => ({
  resolveRequestUserId: vi.fn(),
  createRequestClient: vi.fn(),
}));

vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId }));
vi.mock("@/lib/supabase/request", () => ({ createRequestClient }));

import { POST } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const MSG_ID = "55555555-5555-4555-8555-555555555555";
const REPORT_ID = "66666666-6666-4666-8666-666666666666";

describe("POST /api/messages/[id]/report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveRequestUserId.mockResolvedValue(USER_ID);
  });

  it("validates reason and creates report via authenticated RPC", async () => {
    const bad = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: "not_real" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(bad.status).toBe(400);

    const rpc = vi.fn().mockResolvedValueOnce({ data: REPORT_ID, error: null });
    createRequestClient.mockResolvedValueOnce({ rpc });

    const ok = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: "spam", details: "repeated links" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(ok.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("report_contextual_message", {
      p_message_id: MSG_ID,
      p_reason: "spam",
      p_details: "repeated links",
    });

    createRequestClient.mockResolvedValueOnce({
      rpc: vi.fn().mockResolvedValueOnce({
        data: null,
        error: { message: "cannot_report_own_message" },
      }),
    });
    const selfReport = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: "harassment" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(selfReport.status).toBe(400);
  });
});
