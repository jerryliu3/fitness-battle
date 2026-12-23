import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAdminRouteApi } from "./admin-route-shared";

let renderer: ReactTestRenderer;
let api: ReturnType<typeof useAdminRouteApi>;
function Harness() { api = useAdminRouteApi(); return null; }
const fetcher = vi.fn();

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher);
  fetcher.mockReset();
  await act(async () => { renderer = create(createElement(Harness)); });
});
afterEach(async () => { await act(async () => renderer.unmount()); vi.unstubAllGlobals(); });

it("keeps a mutation receipt through the following read, including while busy", async () => {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await act(async () => {
    await api.perform(async () => {
      api.setReceipt("Saved.");
      void api.perform(async () => { await gate; }, "read");
    });
  });
  expect(api.busy).toBe(true);
  expect(api.receipt).toEqual({ message: "Saved.", tone: "success" });
  await act(async () => { finish(); await gate; });
  expect(api.busy).toBe(false);
  expect(api.receipt?.message).toBe("Saved.");
});

it("distinguishes failed refresh from the successful mutation", async () => {
  await act(async () => { await api.perform(async () => { api.setReceipt("Saved."); }); });
  fetcher.mockResolvedValueOnce(Response.json({ error: "Database unavailable" }, { status: 503 }));
  await act(async () => { await api.perform(async signal => { await api.read("/api/admin/routes", signal); }, "read"); });
  expect(api.receipt?.message).toBe("Saved.");
  expect(api.notice).toEqual({ message: "Refresh failed: Database unavailable", tone: "error" });
  expect(api.busy).toBe(false);
});

it("surfaces a new mutation conflict instead of the old success", async () => {
  await act(async () => { await api.perform(async () => { api.setReceipt("Saved."); }); });
  fetcher.mockResolvedValueOnce(Response.json({ error: "Route changed. Reload before saving." }, { status: 409 }));
  await act(async () => { await api.perform(async signal => { await api.read("/api/admin/routes", signal, {}); }); });
  expect(api.receipt).toBeNull();
  expect(api.notice).toEqual({ tone: "error", message: "Conflict: Route changed. Reload before saving." });
});

it("ignores a superseded read and keeps the newer response", async () => {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await act(async () => {
    void api.perform(async (_signal, current) => {
      await gate;
      if (current()) api.setNote("Stale");
    }, "read");
    await api.perform(async () => { api.setNote("Current"); }, "read");
  });
  await act(async () => { finish(); await gate; });
  expect(api.notice?.message).toBe("Current");
  expect(api.busy).toBe(false);
});
