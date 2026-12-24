import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ request: vi.fn(), isOnline: true }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: "athlete", mode: "supabase" }, accessToken: "token", offlineMode: false }) }));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://api.example.test" } }));
vi.mock("../lib/network", () => ({ useNetworkStatus: () => ({ isOnline: mock.isOnline }) }));
vi.mock("../lib/api", () => ({ requestApi: mock.request }));
import { useCompetitionCourse, clearCourseCache } from "./use-competition-course";
const start = "2026-10-26T04:00:00Z", end = "2026-11-02T05:00:00Z";
function Probe({ from = start, to = end }: { from?: string; to?: string }) { const result = useCompetitionCourse("running", from, to); return createElement("Probe", result); }
let renderer: ReactTestRenderer;
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.unstubAllGlobals(); mock.request.mockReset(); clearCourseCache(); mock.isOnline = true; });
it("reads the assigned route with the native bearer request and fails closed", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.request.mockResolvedValueOnce({ name: "Server course", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end }).mockRejectedValueOnce(new Error("offline"));
  await act(async () => { renderer = create(createElement(Probe)); });
  expect(renderer.root.findByType("Probe" as never).props.course.name).toBe("Server course");
  expect(mock.request.mock.calls[0]).toEqual(["https://api.example.test", "token", expect.stringContaining("/api/compete/course?"), expect.objectContaining({ cacheMs: 0 })]);
  await act(async () => renderer.root.findByType("Probe" as never).props.retry());
  expect(renderer.root.findByType("Probe" as never).props.course).toBeNull();
  expect(renderer.root.findByType("Probe" as never).props.error).toContain("unavailable");
});
it("ignores a late response after the competition changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let finishOld!: (value: unknown) => void;
  const nextEnd = "2026-11-09T05:00:00Z";
  mock.request.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValueOnce({ name: "Next course", coordinates: [[0, 0], [.02, 0]], periodStart: end, periodEnd: nextEnd });
  await act(async () => { renderer = create(createElement(Probe)); });
  await act(async () => renderer.update(createElement(Probe, { from: end, to: nextEnd })));
  await act(async () => finishOld({ name: "Old course", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end }));
  expect(renderer.root.findByType("Probe" as never).props.course.name).toBe("Next course");
});

it("surfaces a connection error while offline without a cached course", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.isOnline = false;
  await act(async () => { renderer = create(createElement(Probe)); });
  expect(mock.request).not.toHaveBeenCalled();
  expect(renderer.root.findByType("Probe" as never).props.course).toBeNull();
  expect(renderer.root.findByType("Probe" as never).props.error).toContain("connection");
});

it("loads the registered course when the connection returns", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.isOnline = false;
  mock.request.mockResolvedValueOnce({ name: "Recovered course", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end });
  await act(async () => { renderer = create(createElement(Probe)); });
  expect(mock.request).not.toHaveBeenCalled();
  mock.isOnline = true;
  await act(async () => renderer.update(createElement(Probe)));
  expect(renderer.root.findByType("Probe" as never).props.course.name).toBe("Recovered course");
});

it("opens the course already loaded by the event preview without a second request", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.request.mockResolvedValueOnce({ name: "Preview course", coordinates: [[0, 0], [.02, 0]], periodStart: start, periodEnd: end });
  await act(async () => { renderer = create(createElement(Probe, { key: "preview" })); });
  await act(async () => renderer.update(createElement(Probe, { key: "race" })));
  expect(renderer.root.findByType("Probe" as never).props.course.name).toBe("Preview course");
  expect(mock.request).toHaveBeenCalledOnce();
});
