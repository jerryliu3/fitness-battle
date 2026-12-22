import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { loadCompeteAccount } from "@/lib/compete-persist";
import { GET } from "./route";

vi.mock("@/lib/admin-auth", () => ({ authorizeAdmin: vi.fn(), adminDatabase: vi.fn() }));
vi.mock("@/lib/compete-persist", () => ({ loadCompeteAccount: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
const request = new Request("https://example.com/api/admin/sandbox?target=other");

describe("sandbox snapshot", () => {
  it("rejects unauthorized requests before database access", async () => {
    vi.mocked(authorizeAdmin).mockResolvedValue(null);
    expect((await GET(request)).status).toBe(403);
    expect(adminDatabase).not.toHaveBeenCalled();
    expect(loadCompeteAccount).not.toHaveBeenCalled();
  });
  it("reads only the authenticated actor even with a target parameter", async () => {
    vi.mocked(authorizeAdmin).mockResolvedValue("actor");
    const db = {} as NonNullable<ReturnType<typeof adminDatabase>>;
    vi.mocked(adminDatabase).mockReturnValue(db);
    vi.mocked(loadCompeteAccount).mockResolvedValue({ state: { name: "Actor" }, updatedAt: "revision" } as NonNullable<Awaited<ReturnType<typeof loadCompeteAccount>>>);
    const response = await GET(request);
    expect(loadCompeteAccount).toHaveBeenCalledWith(db, "actor");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({ state: { name: "Actor" } });
  });
});
