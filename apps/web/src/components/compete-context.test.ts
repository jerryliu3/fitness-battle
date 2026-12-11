vi.mock("react-dom", async (original) => ({ ...await original<typeof import("react-dom")>(), createPortal: (node: unknown) => node }));
// Exercise the Suspense state even when the module loads slowly in CI.
const lazyReview = vi.hoisted(() => {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  return { ready, release: () => release() };
});
vi.mock("@/features/club/sync-review", async () => {
  await lazyReview.ready;
  const { createElement } = await import("react");
  return { SyncReview: (props: object) => createElement("SyncReview", props) };
});
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";
const auth = vi.hoisted(() => ({ user: { id: "athlete", mode: "supabase", dataOrigin: "recorded", displayName: "Athlete", email: "test@example.com" } }));
vi.mock("@/components/auth-context", () => ({ useAuth: () => ({ user: auth.user, loading: false, offlineMode: false }) }));
import { CompeteProvider, useCompete } from "./compete-context";
import { useBootCover } from "@/shell/boot-readiness";
let renderer: ReactTestRenderer;
let api: ReturnType<typeof useCompete>;
let fetcher: ReturnType<typeof vi.fn>;
const values = new Map<string,string>();
function Probe() { api = useCompete(); return null; }
async function flush() { for (let i=0;i<30;i++) await Promise.resolve(); }
function isAccountSaveCall(url: string, init?: RequestInit) {
  if (!init?.method) return false;
  const path = String(url);
  if (init.method === "PUT" && path.includes("/api/compete") && !path.includes("/intents")) return true;
  return init.method === "POST" && path.includes("/api/compete/intents");
}
function accountSaveCalls() {
  return fetcher.mock.calls.filter(([url, init]) => isAccountSaveCall(String(url), init));
}
function savedAccountStateFromBody(
  body: { state?: ReturnType<typeof freshState>; actions?: Array<{ type: string; city?: string; units?: "metric" | "us" }> },
) {
  if (body.state) return body.state;
  const state = freshState();
  for (const action of body.actions ?? []) {
    if (action.type === "set-city" && action.city) state.city = action.city;
    if (action.type === "set-units" && action.units) state.units = action.units;
  }
  return state;
}
beforeEach(() => {
 vi.stubEnv("NODE_ENV", "development");
 vi.useFakeTimers();
 vi.setSystemTime(new Date("2026-10-22T16:00:00Z"));
 values.clear(); auth.user.mode = "supabase"; auth.user.dataOrigin = "recorded";
 vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
 vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string,value: string) => values.set(key,value), removeItem: (key: string) => values.delete(key) });
 vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
 vi.stubGlobal("document", { visibilityState: "visible", addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("web account revision handling", () => {
 it("loads and saves authenticated synthetic accounts regardless of the legacy mode label", async () => {
  auth.user.mode = "demo"; auth.user.dataOrigin = "synthetic";
  fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    isAccountSaveCall(url, init)
      ? Response.json({ updatedAt: "revision-2", state: savedAccountStateFromBody(JSON.parse(String(init?.body))) })
      : Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  expect(api.loadStatus).toBe("ready");
  await act(async () => api.dispatch({ type: "set-city", city: "Boston" }));
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  expect(accountSaveCalls().length).toBeGreaterThan(0);
 });
 it("does not rebase dirty competition state onto a newer server revision, and offers explicit recovery", async () => {
  let reads=0;
  fetcher = vi.fn(async (url: string, init?: RequestInit) => {
   if (isAccountSaveCall(url, init)) return Response.json({ error: "account_changed_reload" }, { status: 409 });
   reads++;
   return Response.json({ state: { ...freshState(), city: reads===1 ? "Original" : "Server city" }, updatedAt: reads===1 ? "revision-1" : "revision-2" });
  });
  vi.stubGlobal("fetch",fetcher);
  await act(async () => { renderer=create(createElement(CompeteProvider,null,createElement(Probe))); await flush(); });
  await act(async () => api.dispatch({ type: "set-city", city: "Local draft" }));
  await act(async () => { await api.refresh(); });
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  const writes=()=>accountSaveCalls();
  expect(JSON.parse(writes()[0]![1]!.body as string).updatedAt).toBe("revision-1");
  expect(renderer.root.findByProps({ role: "alert" })).toBeTruthy();
  await act(async () => api.dispatch({ type: "set-city", city: "Another draft" }));
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  expect(writes()).toHaveLength(1);
  const setItem = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    if (key.endsWith(":recovery")) throw new Error("quota");
    setItem(key, value);
  };
  await act(async () => { api.retryLoad(); await flush(); });
  expect(api.state?.city).toBe("Another draft");
  const alert = renderer.root.findByProps({ role: "alert" });
  expect(alert.findByType("p").props.children).toBe("Could not preserve the local draft. Try again.");
  localStorage.setItem = setItem;
  await act(async () => { api.retryLoad(); await flush(); });
  expect(values.has("fb-compete-v1:athlete:recovery")).toBe(true);
  expect(api.state?.city).toBe("Server city");
 });
});

it("runs web debug sync through the real receipt and combo coordinator without uploading fixtures", async () => {
  const fetcher = vi.fn(async () => Response.json({ state: freshState(), updatedAt: "initial" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  const original = api.state;
  await act(async () => { api.triggerDebugEvent?.("sync-combo"); await flush(); });
  expect(renderer.root.findByProps({ role: "status" })).toBeTruthy();
  lazyReview.release();
  await act(async () => { await vi.dynamicImportSettled(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); await flush(); });
  let screen = renderer.root.findByType("SyncReview" as never);
  expect(screen.props.receipt.activities).toHaveLength(2);
  expect(screen.props.moment).toBeNull();
  const ids = screen.props.receipt.activities.map((a: { id: string }) => a.id);
  await act(async () => { screen.props.onComplete(ids); await flush(); });
  screen = renderer.root.findByType("SyncReview" as never);
  expect(screen.props.receipt).toBeNull();
  expect(screen.props.moment.plan.overtakenIds.length).toBeGreaterThanOrEqual(2);
  await act(async () => { screen.props.onAcknowledge(); });
  expect(renderer.root.findAllByType("SyncReview" as never)).toHaveLength(0);
  await act(async () => { vi.advanceTimersByTime(1000); await flush(); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => { api.resetDebugState?.(); });
  expect(api.state).toBe(original);
});

it("persists the dirty marker before a debounced save and retries saving without reloading", async () => {
  let fail = true;
  fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    isAccountSaveCall(url, init)
      ? fail
        ? Response.json({ error: "unavailable" }, { status: 503 })
        : Response.json({
            updatedAt: "revision-2",
            state: savedAccountStateFromBody(JSON.parse(String(init?.body))),
          })
      : Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  await act(async () => api.dispatch({ type: "set-city", city: "Pending city" }));
  expect(values.get("fb-compete-v1:athlete:device-only")).toBe("1");
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  expect(api.saveError).toBeTruthy();
  fail = false;
  await act(async () => { api.retryLoad(); await flush(); });
  expect(accountSaveCalls()).toHaveLength(3);
  expect(fetcher.mock.calls.filter(([url, init]) => !isAccountSaveCall(String(url), init))).toHaveLength(1);
  expect(values.has("fb-compete-v1:athlete:device-only")).toBe(false);
  expect(api.saveError).toBeNull();
});

it("does not upload an unchanged preference", async () => {
  const fetcher = vi.fn(async () => Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  await act(async () => api.dispatch({ type: "set-units", units: api.state!.units }));
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(values.has("fb-compete-v1:athlete:device-only")).toBe(false);
});

it.each([null, "not-json", JSON.stringify({ state: { broken: true } })])(
  "ignores orphan dirty metadata when the cached snapshot is %s",
  async (cached) => {
    if (cached !== null) values.set("fb-compete-v1:athlete", cached);
    values.set("fb-compete-v1:athlete:device-only", "1");
    values.set("fb-compete-v1:athlete:revision", "revision-1");
    const remote = { ...freshState(), city: "Real server city", name: "Saved athlete" };
    fetcher = vi.fn(async (url: string, init?: RequestInit) =>
      isAccountSaveCall(url, init)
        ? Response.json({ updatedAt: "revision-2", state: remote })
        : Response.json({ state: remote, updatedAt: "revision-1" }));
    vi.stubGlobal("fetch", fetcher);
    await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
    await act(async () => { vi.advanceTimersByTime(500); await flush(); });
    expect(api.state?.city).toBe(remote.city);
    expect(api.state?.name).toBe(remote.name);
    expect(values.has("fb-compete-v1:athlete:device-only")).toBe(false);
    expect(accountSaveCalls()).toHaveLength(0);
  },
);

it("keeps edits and server retry working when browser storage is unavailable", async () => {
  let fail = true;
  fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    isAccountSaveCall(url, init)
      ? fail
        ? Response.json({ error: "unavailable" }, { status: 503 })
        : Response.json({
            updatedAt: "revision-2",
            state: savedAccountStateFromBody(JSON.parse(String(init?.body))),
          })
      : Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.setItem = () => { throw new Error("quota"); };
  localStorage.removeItem = () => { throw new Error("storage disabled"); };
  try {
    await act(async () => api.dispatch({ type: "set-city", city: "New city" }));
    expect(api.state?.city).toBe("New city");
    await act(async () => { vi.advanceTimersByTime(500); await flush(); });
    expect(api.saveError).toBeTruthy();
    fail = false;
    await act(async () => { api.retryLoad(); await flush(); });
    const writes = accountSaveCalls();
    expect(writes).toHaveLength(3);
    expect(
      writes.every(([, init]) => {
        const body = JSON.parse(init!.body as string);
        return (
          body.state?.city === "New city" ||
          body.actions?.some(
            (action: { type: string; city?: string }) =>
              action.type === "set-city" && action.city === "New city",
          )
        );
      }),
    ).toBe(true);
    expect(api.saveError).toBeNull();
  } finally { warn.mockRestore(); }
});

it("preserves restored draft units through refresh and automatic retry", async () => {
  values.set("fb-compete-v1:athlete", JSON.stringify({ state: { ...freshState(), units: "metric" }, savedAt: "2026-10-22T15:00:00Z" }));
  values.set("fb-compete-v1:athlete:device-only", "1");
  values.set("fb-compete-v1:athlete:revision", "revision-1");
  fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    isAccountSaveCall(url, init)
      ? Response.json({
          updatedAt: "revision-2",
          state: savedAccountStateFromBody(JSON.parse(String(init?.body))),
        })
      : Response.json({ state: { ...freshState(), units: "us" }, updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  expect(api.state?.units).toBe("metric");
  await act(async () => { await api.refresh(); });
  expect(api.state?.units).toBe("metric");
  await act(async () => { vi.advanceTimersByTime(500); await flush(); });
  const writes = accountSaveCalls();
  expect(writes).toHaveLength(1);
  const body = JSON.parse(writes[0]![1]!.body as string);
  expect(body.state?.units ?? body.actions?.[0]?.units).toBe("metric");
  expect(values.has("fb-compete-v1:athlete:device-only")).toBe(false);
  expect(api.saveError).toBeNull();
});

it("defers presenting SyncReview / overtake replay until ApplicationBootGate unmounts its cover", async () => {
  fetcher = vi.fn(async () => Response.json({ state: freshState(), updatedAt: "initial" }));
  vi.stubGlobal("fetch", fetcher);
  function CoveredChild({ covering }: { covering: boolean }) {
    useBootCover(covering);
    return createElement(Probe);
  }
  const tree = (covering: boolean) => createElement(CompeteProvider, null, createElement(CoveredChild, { covering }));
  await act(async () => { renderer = create(tree(true)); await flush(); });
  await act(async () => { api.triggerDebugEvent?.("sync-combo"); await flush(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); await flush(); });
  expect(renderer.root.findAllByType("SyncReview" as never)).toHaveLength(0);
  await act(async () => { renderer.update(tree(false)); await flush(); });
  const review = renderer.root.findByType("SyncReview" as never);
  expect(review.props.receipt.activities).toHaveLength(2);
});

it("rejects debug event actions outside development for non-demo accounts", async () => {
  vi.stubEnv("NODE_ENV", "production");
  auth.user.email = "test@example.com";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ state: freshState(), updatedAt: "revision-1" })));
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  expect(api.triggerDebugEvent?.("overtake")).toBeNull();
  expect(api.debugActive).toBe(false);
});

it("allows debug event actions in production for alice@example.com and seeded demo accounts without saving", async () => {
  vi.stubEnv("NODE_ENV", "production");
  auth.user.email = "alice@example.com";
  fetcher = vi.fn(async () => Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(CompeteProvider, null, createElement(Probe))); await flush(); });
  await act(async () => { expect(api.triggerDebugEvent?.("overtake")?.event).toBe("overtake"); });
  expect(api.debugActive).toBe(true);
  await act(async () => { await api.dispatch({ type: "set-city", city: "Debug Only" }); });
  await act(async () => { vi.advanceTimersByTime(1000); await flush(); });
  expect(accountSaveCalls()).toHaveLength(0);
});

it("reuses cached compete state in passive mode without fetching /api/compete", async () => {
  const cached = { ...freshState(), city: "Cached City" };
  values.set("fb-compete-v1:athlete", JSON.stringify({ state: cached, savedAt: "2026-10-22T15:00:00Z" }));
  fetcher = vi.fn(async () => Response.json({ state: freshState(), updatedAt: "revision-1" }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => {
    renderer = create(createElement(CompeteProvider, { passive: true, children: createElement(Probe) }));
    await flush();
  });
  expect(api.loadStatus).toBe("ready");
  expect(api.state?.city).toBe("Cached City");
  expect(fetcher).not.toHaveBeenCalled();
});
