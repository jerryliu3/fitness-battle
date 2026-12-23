import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { GET } from "./route";

vi.mock("@/lib/admin-auth", () => ({ authorizeAdmin: vi.fn(), adminDatabase: vi.fn() }));
const request = (query = "") => new Request("https://example.com/api/admin/athletes" + query);
beforeEach(() => { vi.resetAllMocks(); });

describe("admin athlete directory", () => {
  it("returns no roster for unauthorized or demo requests", async () => {
    vi.mocked(authorizeAdmin).mockResolvedValue(null);
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "admin_required" });
    expect(adminDatabase).not.toHaveBeenCalled();
  });
  it("returns a bounded minimal page with no email or extra profile fields", async () => {
    vi.mocked(authorizeAdmin).mockResolvedValue("admin");
    const chain = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), ilike: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: Array.from({ length: 26 }, (_, i) => ({ id: String(i), display_name: "Athlete", email: "private@example.com" })), error: null }) };
    vi.mocked(adminDatabase).mockReturnValue({ from: vi.fn().mockReturnValue(chain) } as unknown as ReturnType<typeof adminDatabase>);
    const response = await GET(request("?q=Ann%25&page=2"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(chain.range).toHaveBeenCalledWith(50, 75);
    expect(chain.ilike).toHaveBeenCalledWith("display_name", "%Ann\\%%");
    const data = await response.json();
    expect(data.athletes).toHaveLength(25);
    expect(data.athletes[0]).toEqual({ id: "0", displayName: "Athlete" });
    expect(data.hasMore).toBe(true);
  });
  it("rejects invalid page parameters before querying", async () => {
    vi.mocked(authorizeAdmin).mockResolvedValue("admin");
    vi.mocked(adminDatabase).mockReturnValue({} as ReturnType<typeof adminDatabase>);
    expect((await GET(request("?page=-1"))).status).toBe(400);
    expect((await GET(request("?page=401"))).status).toBe(400);
  });
});
