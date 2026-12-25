import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeAdmin, adminDatabase } = vi.hoisted(() => ({
  authorizeAdmin: vi.fn(),
  adminDatabase: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ authorizeAdmin, adminDatabase }));

import { GET, POST } from "./route";

const REPORT_ID = "66666666-6666-4666-8666-666666666666";
const MSG_ID = "55555555-5555-4555-8555-555555555555";

describe("/api/admin/messages/reports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeAdmin.mockResolvedValue("admin-1");
  });

  it("enforces admin authorization on GET and POST", async () => {
    authorizeAdmin.mockResolvedValueOnce(null);
    const res = await GET(new Request("http://localhost/api/admin/messages/reports"));
    expect(res.status).toBe(403);
  });

  it("lists open reports and applies moderation actions", async () => {
    const updateMsg = vi.fn().mockReturnValue({
      eq: async () => ({ error: null }),
    });
    const updateRep = vi.fn().mockReturnValue({
      eq: async () => ({ error: null }),
    });

    adminDatabase.mockReturnValue({
      from: (table: string) => {
        if (table === "message_reports") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [{ id: REPORT_ID, message_id: MSG_ID, status: "open" }],
                    error: null,
                  }),
                }),
                maybeSingle: async () => ({
                  data: { id: REPORT_ID, message_id: MSG_ID },
                  error: null,
                }),
              }),
            }),
            update: updateRep,
          };
        }
        return { update: updateMsg };
      },
    });

    const list = await GET(new Request("http://localhost/api/admin/messages/reports?status=open"));
    expect(list.status).toBe(200);
    expect((await list.json()).reports).toHaveLength(1);

    const action = await POST(
      new Request("http://localhost/api/admin/messages/reports", {
        method: "POST",
        body: JSON.stringify({ reportId: REPORT_ID, action: "remove" }),
      }),
    );
    expect(action.status).toBe(200);
    expect(updateMsg).toHaveBeenCalledWith({ moderation_status: "removed" });
    expect(updateRep).toHaveBeenCalledWith({ status: "actioned" });
  });
});
