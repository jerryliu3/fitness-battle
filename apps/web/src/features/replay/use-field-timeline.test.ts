import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  REPLAY_MINUTES_PER_REAL_SECOND_1X, competitionReplayTimeMs, freshState, indexCompetitionReplay,
  type CompeteState, type CompetitionReplay, type CompetitionReplaySelection,
} from "@fitness-battle/shared";
const mocks = vi.hoisted(() => ({ request: vi.fn(), debug: false, userId: "account-a", pause: null as null | (() => void) }));
vi.mock("@/components/auth-context", () => ({ useAuth: () => ({ user: { id: mocks.userId }, offlineMode: false }) }));
vi.mock("@/components/compete-context", () => ({ useCompete: () => ({ debugActive: mocks.debug }) }));
vi.mock("motion/react", () => ({ useReducedMotion: () => false }));
import { resetReplaySkipDeadspotsForTest } from "./use-replay-skip-deadspots";
import { useFieldTimeline } from "./use-field-timeline";
const selection: CompetitionReplaySelection = { sport: "running", track: "verified", periodStart: "2026-10-19T04:00:00.000Z", periodEnd: "2026-10-26T04:00:00.000Z" };
const state: CompeteState = { ...freshState(new Date("2026-10-25T18:00:00Z")), units: "metric" as const };
const ledger: CompetitionReplay = { ...selection, scope: "field", through: "2026-10-25T18:00:00Z", athletes: [{ id: "you", name: "You", you: true }, { id: "peer", name: "Peer", you: false }], events: [
  { id: "one", athleteId: "you", at: "2026-10-20T12:00:00Z", distanceM: 1000, movingSec: 300, effort: 1 },
  { id: "two", athleteId: "peer", at: "2026-10-21T12:00:00Z", distanceM: 2000, movingSec: 600, effort: 2 },
] };
let renderer: ReactTestRenderer;
function Harness({ active = true, selected = selection, current = state, replay = false }) {
  return createElement("timeline", { value: useFieldTimeline(current, selected, active, replay) });
}
const timeline = () => renderer.root.findByType("timeline" as never).props.value as ReturnType<typeof useFieldTimeline>;
const replayIndex = () => indexCompetitionReplay(ledger, state.units);
const realMsBetweenCursors = (from: number, to: number) => (
  competitionReplayTimeMs(replayIndex(), to) - competitionReplayTimeMs(replayIndex(), from)
) / (REPLAY_MINUTES_PER_REAL_SECOND_1X * 60);
const realMsToCursor = (cursor: number) => realMsBetweenCursors(0, cursor);
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-25T18:00:00Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.stubGlobal("fetch", mocks.request);
  vi.stubGlobal("document", { hidden: true, addEventListener: (_: string, fn: () => void) => { mocks.pause = fn; }, removeEventListener() {} });
  mocks.debug = false; mocks.userId = "account-a";
  resetReplaySkipDeadspotsForTest(false);
  mocks.request.mockReset(); mocks.request.mockImplementation(async () => new Response(JSON.stringify(ledger)));
});
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => { renderer = create(createElement(Harness)); }); }
it("starts with live totals, evaluates activity windows accurately, and explicitly returns to Latest", async () => {
  await mount();
  expect(timeline().frame).toBeNull(); expect(timeline().count).toBe(2);
  // Halfway through peer's 10m workout (12:00..12:10) -> 1 km
  await act(async () => timeline().seekTime((Date.parse("2026-10-21T12:05:00Z") - Date.parse(ledger.periodStart)) / 60_000));
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
  // Before event 1 starts, you are at 0 km (never stretched across empty gap)
  await act(async () => timeline().seekTime((Date.parse("2026-10-20T11:30:00Z") - Date.parse(ledger.periodStart)) / 60_000));
  expect(timeline().frame!.rows.find(row => row.you)!.value).toBe(0);
  // Midpoint of event 1 (12:00..12:05) -> 0.5 km
  await act(async () => timeline().seekTime((Date.parse("2026-10-20T12:02:30Z") - Date.parse(ledger.periodStart)) / 60_000));
  expect(timeline().frame!.rows.find(row => row.you)!.value).toBeCloseTo(.5);
  await act(async () => timeline().live());
  expect(timeline().frame).toBeNull(); expect(timeline().cursor).toBe(2);
});
it("pauses on manual seeking and backgrounding, and finishes at live totals", async () => {
  await mount();
  await act(async () => timeline().toggle());
  await act(async () => { vi.advanceTimersByTime(Math.ceil(realMsToCursor(.5))); });
  expect(timeline().cursor).toBeGreaterThan(.48); expect(timeline().cursor).toBeLessThan(.52);
  await act(async () => timeline().seek(1));
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(timeline().cursor).toBe(1); expect(timeline().playing).toBe(false);
  await act(async () => timeline().toggle());
  await act(async () => mocks.pause!());
  expect(timeline().playing).toBe(false);
  await act(async () => timeline().toggle());
  await act(async () => { vi.advanceTimersByTime(Math.ceil(realMsBetweenCursors(1, 2)) + 500); });
  expect(timeline().frame).toBeNull(); expect(timeline().playing).toBe(false);
});
it("retains history when changing units and pauses when its tab becomes inactive", async () => {
  await mount(); await act(async () => timeline().seekTime((Date.parse("2026-10-20T12:05:00Z") - Date.parse(ledger.periodStart)) / 60_000));
  await act(async () => renderer.update(createElement(Harness, { current: { ...state, units: "us" } as typeof state })));
  expect(timeline().frame!.rows.find(row => row.you)!.value).toBeCloseTo(1000 / 1609.344);
  await act(async () => timeline().toggle());
  await act(async () => renderer.update(createElement(Harness, { active: false })));
  expect(timeline().playing).toBe(false);
});
it("clears historical positions when the account or wave changes", async () => {
  await mount(); await act(async () => timeline().seek(1));
  mocks.userId = "account-b";
  await act(async () => renderer.update(createElement(Harness)));
  expect(timeline().frame).toBeNull(); expect(mocks.request).toHaveBeenCalledTimes(2);
  await act(async () => timeline().seek(1));
  await act(async () => renderer.update(createElement(Harness, { selected: { ...selection, periodStart: selection.periodEnd, periodEnd: "2026-11-02T05:00:00Z" } })));
  expect(timeline().frame).toBeNull();
});
it("uses Debug's local history and keeps authenticated failures explicit after Debug is reset", async () => {
  mocks.debug = true; await mount();
  expect(mocks.request).not.toHaveBeenCalled(); expect(timeline().preview).toBe(true);
  mocks.debug = false; mocks.request.mockRejectedValue(new Error("offline"));
  await act(async () => renderer.update(createElement(Harness)));
  expect(timeline().ready).toBe(false); expect(timeline().error).toContain("unavailable");
  expect(timeline().frame).toBeNull(); expect(timeline().preview).toBe(false);
  mocks.request.mockImplementation(async () => new Response(JSON.stringify(ledger)));
  await act(async () => timeline().retry());
  expect(timeline().ready).toBe(true); expect(timeline().count).toBe(2);
});
it("does not restart from the beginning when resuming playback in quiet time with skip quiet time off", async () => {
  await mount();
  const duration = timeline().duration;
  await act(async () => timeline().seekTime(duration - 120));
  const beforePlay = timeline().elapsedMinutes;
  expect(beforePlay).toBeGreaterThan(0);
  await act(async () => timeline().toggle());
  expect(timeline().playing).toBe(true);
  expect(timeline().elapsedMinutes).toBeCloseTo(beforePlay, 6);
  await act(async () => timeline().toggle());
  expect(timeline().playing).toBe(false);
  expect(timeline().elapsedMinutes).toBeCloseTo(beforePlay, 6);
});

it("starts from the beginning, autoplays, and holds the final frame in round replay mode", async () => {
  await act(async () => { renderer = create(createElement(Harness, { replay: true })); await Promise.resolve(); });
  expect(timeline().cursor).toBe(0);
  expect(timeline().playing).toBe(true);
  expect(timeline().frame).not.toBeNull();
  await act(async () => { vi.advanceTimersByTime(Math.ceil(realMsToCursor(2)) + 500); });
  expect(timeline().playing).toBe(false);
  expect(timeline().cursor).toBe(2);
  expect(timeline().frame).not.toBeNull();
});

it("compresses deadspots when enabled and preserves wall time when toggled", async () => {
  resetReplaySkipDeadspotsForTest(true);
  await mount();
  expect(timeline().skipDeadspots).toBe(true);
  expect(timeline().duration).toBeCloseTo(25, 3);
  expect(timeline().seamFractions).toHaveLength(1);
  await act(async () => timeline().seekTime(17.5, false));
  expect(timeline().timeMs).toBe(Date.parse("2026-10-21T12:05:00Z"));
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
  await act(async () => timeline().setSkipDeadspots(false));
  expect(timeline().timeMs).toBe(Date.parse("2026-10-21T12:05:00Z"));
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
});
