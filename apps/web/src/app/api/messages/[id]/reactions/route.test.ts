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

describe("POST /api/messages/[id]/reactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveRequestUserId.mockResolvedValue(USER_ID);
  });

  it("rejects unauthenticated and invalid reaction requests", async () => {
    resolveRequestUserId.mockResolvedValueOnce(null);
    const unauth = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/reactions`, {
        method: "POST",
        body: JSON.stringify({ reactionKey: "fire" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(unauth.status).toBe(401);

    const invalid = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/reactions`, {
        method: "POST",
        body: JSON.stringify({ reactionKey: "poop" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(invalid.status).toBe(400);
  });

  it("toggles reaction via authenticated RPC and maps message_not_found to 404", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({
      data: {
        reacted: true,
        reactions: [{ key: "fire", count: 1, reacted: true }],
      },
      error: null,
    });
    createRequestClient.mockResolvedValueOnce({ rpc });

    const ok = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/reactions`, {
        method: "POST",
        body: JSON.stringify({ reactionKey: "fire" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(ok.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("toggle_message_reaction", {
      p_message_id: MSG_ID,
      p_reaction_key: "fire",
    });

    createRequestClient.mockResolvedValueOnce({
      rpc: vi.fn().mockResolvedValueOnce({ data: null, error: { message: "message_not_found" } }),
    });
    const missing = await POST(
      new Request(`http://localhost/api/messages/${MSG_ID}/reactions`, {
        method: "POST",
        body: JSON.stringify({ reactionKey: "fire" }),
      }),
      { params: Promise.resolve({ id: MSG_ID }) },
    );
    expect(missing.status).toBe(404);
  });
});
