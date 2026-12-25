import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveRequestUserId, createRequestClient } = vi.hoisted(() => ({
  resolveRequestUserId: vi.fn(),
  createRequestClient: vi.fn(),
}));

vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId }));
vi.mock("@/lib/supabase/request", () => ({ createRequestClient }));

import { DELETE } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const MSG_ID = "55555555-5555-4555-8555-555555555555";

describe("DELETE /api/messages/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveRequestUserId.mockResolvedValue(USER_ID);
  });

  it("soft-deletes owned message and returns 404 when not found", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: true, error: null });
    createRequestClient.mockResolvedValueOnce({ rpc });

    const ok = await DELETE(
      new Request(`http://localhost/api/messages/${MSG_ID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(ok.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("soft_delete_contextual_message", {
      p_message_id: MSG_ID,
    });

    createRequestClient.mockResolvedValueOnce({
      rpc: vi.fn().mockResolvedValueOnce({ data: false, error: null }),
    });
    const missing = await DELETE(
      new Request(`http://localhost/api/messages/${MSG_ID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(missing.status).toBe(404);
  });
});
