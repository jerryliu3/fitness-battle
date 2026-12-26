import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  REPLAY_MINUTES_PER_REAL_SECOND_1X, competitionReplayTimeMs, freshState,
  type CompeteState, type CompetitionReplay, type CompetitionReplaySelection, type CompetitionReplayIndex,
} from "@fitness-battle/shared";
const mocks = vi.hoisted(() => ({ request: vi.fn(), debug: false, userId: "account-a", pause: null as null | (() => void) }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: mocks.userId }, offlineMode: false, accessToken: "token" }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ debugActive: mocks.debug }) }));
vi.mock("../lib/api", () => ({ requestApi: mocks.request }));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://example.test" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => {}) } }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("./replay-focus-context", () => ({ useReplayFocusAthleteId: () => undefined }));
vi.mock("react-native", () => ({ AppState: { addEventListener: (_: string, fn: (status: string) => void) => { mocks.pause = () => fn("background"); return { remove() {} }; } } }));
import { resetReplaySkipDeadspotsForTest } from "../lib/replay-preferences";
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
const seekEvent = (cursor: number) => timeline().seekTime(
  (competitionReplayTimeMs(timeline().index!, cursor) - Date.parse(ledger.periodStart)) / 60_000,
);
const realMsBetweenCursors = (index: CompetitionReplayIndex, from: number, to: number) => (
  competitionReplayTimeMs(index, to) - competitionReplayTimeMs(index, from)
) / (REPLAY_MINUTES_PER_REAL_SECOND_1X * 60);
const replayTiming = () => {
  const index = timeline().index!;
  return {
    msTo: (cursor: number) => realMsBetweenCursors(index, 0, cursor),
    msBetween: (from: number, to: number) => realMsBetweenCursors(index, from, to),
  };
};
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-25T18:00:00Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: (now: number) => void) => setTimeout(() => callback(performance.now()), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  
  mocks.debug = false; mocks.userId = "account-a";
  resetReplaySkipDeadspotsForTest(false);
  mocks.request.mockReset(); mocks.request.mockResolvedValue(ledger);
});
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => { renderer = create(createElement(Harness)); }); }
it("starts with live totals, seeks forward and backward, and explicitly returns to Latest", async () => {
  await mount();
  expect(timeline().frame).toBeNull(); expect(timeline().count).toBe(2);
  expect(timeline().startLabel).toContain("Oct 19");
  expect(timeline().label).toContain("Oct 25");
  expect(timeline().label).toContain("2:00 PM");
  expect(timeline().label).not.toMatch(/:00:00/);
  await act(async () => timeline().seekTime((Date.parse("2026-10-21T12:05:00Z") - Date.parse(ledger.periodStart)) / 60_000));
  expect(timeline().startLabel).toContain("Oct 19");
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
  await act(async () => timeline().seekTime((Date.parse("2026-10-20T12:02:30Z") - Date.parse(ledger.periodStart)) / 60_000));
  expect(timeline().frame!.rows.find(row => row.you)!.value).toBeCloseTo(.5);
  await act(async () => timeline().live());
  expect(timeline().frame).toBeNull(); expect(timeline().cursor).toBe(2);
});
it("pauses on manual seeking and backgrounding, and finishes at live totals", async () => {
  await mount();
  const timing = replayTiming();
  await act(async () => timeline().toggle());
  await act(async () => { vi.advanceTimersByTime(Math.ceil(timing.msTo(.5))); });
  expect(timeline().cursor).toBeGreaterThan(.48); expect(timeline().cursor).toBeLessThan(.52);
  await act(async () => seekEvent(1));
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(timeline().cursor).toBe(1); expect(timeline().playing).toBe(false);
  await act(async () => timeline().toggle());
  await act(async () => mocks.pause!());
  expect(timeline().playing).toBe(false);
  await act(async () => timeline().toggle());
  await act(async () => { vi.advanceTimersByTime(Math.ceil(timing.msBetween(1, 2)) + 500); });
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
  await mount(); await act(async () => seekEvent(1));
  mocks.userId = "account-b";
  await act(async () => renderer.update(createElement(Harness)));
  expect(timeline().frame).toBeNull(); expect(mocks.request).toHaveBeenCalledTimes(2);
  await act(async () => seekEvent(1));
  await act(async () => renderer.update(createElement(Harness, { selected: { ...selection, periodStart: selection.periodEnd, periodEnd: "2026-11-02T05:00:00Z" } })));
  expect(timeline().frame).toBeNull();
});
it("uses Debug's local history and keeps authenticated failures explicit after Debug is reset", async () => {
  mocks.debug = true; await mount();
  expect(mocks.request).not.toHaveBeenCalled(); expect(timeline().index?.replay.scope).toBe("local");
  mocks.debug = false; mocks.request.mockRejectedValue(new Error("offline"));
  await act(async () => renderer.update(createElement(Harness)));
  expect(timeline().ready).toBe(false); expect(timeline().error).toContain("unavailable");
  expect(timeline().frame).toBeNull(); expect(timeline().index).toBeNull();
  mocks.request.mockResolvedValue(ledger);
  await act(async () => timeline().retry());
  expect(timeline().ready).toBe(true); expect(timeline().count).toBe(2);
});
it("starts from the beginning, autoplays, and holds the final frame in round replay mode", async () => {
  await act(async () => { renderer = create(createElement(Harness, { replay: true })); await Promise.resolve(); });
  expect(timeline().cursor).toBe(0);
  expect(timeline().playing).toBe(true);
  expect(timeline().frame).not.toBeNull();
  const timing = replayTiming();
  await act(async () => { vi.advanceTimersByTime(Math.ceil(timing.msTo(2)) + 500); });
  expect(timeline().playing).toBe(false);
  expect(timeline().cursor).toBe(2);
  expect(timeline().frame).not.toBeNull();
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

it("moves the displayed clock through quiet time after the final activity", async () => {
  await mount();
  const duration = timeline().duration;
  await act(async () => timeline().seekTime(duration - 120));
  const first = timeline();
  expect(first.cursor).toBe(first.count);
  expect(first.label).toContain("12:00 PM");
  expect(first.frame).not.toBeNull();

  await act(async () => timeline().seekTime(duration - 60));
  expect(timeline().frame).toBe(first.frame);
  expect(timeline().label).toContain("1:00 PM");
  expect(timeline().elapsedMinutes - first.elapsedMinutes).toBe(60);
  await act(async () => timeline().seekTime(duration, true));
  expect(timeline().scrubbing).toBe(true);
  expect(timeline().frame).toBe(first.frame);
  await act(async () => timeline().seekTime(duration));
  expect(timeline().scrubbing).toBe(false);
  expect(timeline().frame).toBeNull();
});

it("waits for the Steps map and keeps elapsed time across slow render frames", async () => {
  const walking = { ...selection, sport: "walking", track: "open" } as const;
  mocks.request.mockResolvedValue({
    ...ledger, ...walking, events: [{ ...ledger.events[0]!, at: walking.periodStart, distanceM: 0, movingSec: 0, effort: 7200 }],
  });
  vi.stubGlobal("requestAnimationFrame", (callback: (now: number) => void) => setTimeout(() => callback(performance.now()), 160));
  await act(async () => { renderer = create(createElement(Harness, { selected: walking })); });
  const map = Symbol("map");
  await act(async () => timeline().setPlaybackBlocked(map, true));
  await act(async () => timeline().toggle());
  expect(timeline().playing).toBe(false);
  await act(async () => timeline().setPlaybackBlocked(map, false));
  await act(async () => timeline().toggle());
  await act(async () => { vi.advanceTimersByTime(960); });
  expect(timeline().elapsedMinutes).toBeCloseTo(48);
  await act(async () => timeline().seekTime(timeline().duration, true));
  await act(async () => timeline().seekTime(timeline().duration));
  expect(timeline().frame).not.toBeNull();
  await act(async () => timeline().live());
  expect(timeline().frame).toBeNull();
});

it("keeps overtake pass effects alive across scrubber release and subsequent cursor ticks until their animation finishes", async () => {
  const passLedger: CompetitionReplay = {
    ...selection,
    scope: "field",
    through: "2026-10-25T18:00:00Z",
    athletes: [{ id: "you", name: "You", you: true }, { id: "peer", name: "Peer", you: false }],
    events: [
      { id: "e1", athleteId: "peer", at: "2026-10-20T12:00:00Z", distanceM: 1000, movingSec: 300, effort: 1 },
      { id: "e2", athleteId: "you", at: "2026-10-21T12:00:00Z", distanceM: 2000, movingSec: 600, effort: 2 },
    ],
  };
  mocks.request.mockResolvedValue(passLedger);
  await mount();
  const seekAtMs = (targetTimeMs: number, dragging: boolean) => timeline().seekTime(
    (targetTimeMs - Date.parse(passLedger.periodStart)) / 60_000,
    dragging,
  );
  // Midway to e2 start ("you" hasn't started e2 yet): no overtake yet.
  await act(async () => seekAtMs(Date.parse("2026-10-21T12:00:00Z"), true));
  expect(timeline().replayPassEffects).toEqual([]);
  // Finish e2 [12:00..12:10]: "you" crosses peer at 12:05.
  await act(async () => seekAtMs(Date.parse("2026-10-21T12:10:00Z"), true));
  expect(timeline().replayPassEffects).toHaveLength(1);
  expect(timeline().replayPassEffects[0]).toMatchObject({ id: "peer", kind: "gain" });
  const seq = timeline().replayPassEffects[0]!.seq!;
  expect(seq).toBeTypeOf("number");
  // Releasing the scrubber must NOT immediately drop the overtake bubble.
  await act(async () => seekAtMs(Date.parse("2026-10-21T12:10:00Z"), false));
  expect(timeline().replayPassEffects).toHaveLength(1);
  expect(timeline().replayPassEffects[0]!.seq).toBe(seq);
  await act(async () => { vi.advanceTimersByTime(1100); });
  expect(timeline().replayPassEffects).toEqual([]);
  // Re-grabbing the scrubber and dragging back across 12:05 replays the animation with a new seq.
  await act(async () => seekAtMs(Date.parse("2026-10-21T12:00:00Z"), true));
  expect(timeline().replayPassEffects).toHaveLength(1);
  expect(timeline().replayPassEffects[0]!.seq).toBeGreaterThan(seq);
});

it("compresses deadspots by default, maps markers onto active seams, and preserves wall time when toggling", async () => {
  resetReplaySkipDeadspotsForTest(true);
  await mount();
  expect(timeline().skipDeadspots).toBe(true);
  // Two events: 5m (+5m buffer = 10m) and 10m (+5m buffer = 15m) separated by 24h -> 25m total, 1 seam at 10/25.
  expect(timeline().duration).toBeCloseTo(25, 3);
  expect(timeline().seamFractions).toHaveLength(1);
  expect(timeline().seamFractions[0]).toBeCloseTo(10 / 25, 4);
  expect(timeline().startLabel).toContain("Oct 20");
  // Seek to midpoint of peer's 10m workout (10m cluster 1 + 2.5m lead-in + 5m mid = 17.5m).
  await act(async () => timeline().seekTime(17.5, false));
  const wallBeforeToggle = timeline().timeMs;
  expect(wallBeforeToggle).toBe(Date.parse("2026-10-21T12:05:00Z"));
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
  // Toggling Skip quiet time off preserves the exact wall-clock timestamp and athlete progress.
  await act(async () => timeline().setSkipDeadspots(false));
  expect(timeline().skipDeadspots).toBe(false);
  expect(timeline().timeMs).toBe(wallBeforeToggle);
  expect(timeline().frame!.rows.find(row => row.id === "peer")!.value).toBeCloseTo(1);
  // Toggling back on restores the compressed timeline without shifting the athlete.
  await act(async () => timeline().setSkipDeadspots(true));
  expect(timeline().timeMs).toBe(wallBeforeToggle);
  expect(timeline().elapsedMinutes).toBeCloseTo(17.5, 4);
});

it("keeps setSkipDeadspots referentially stable during playback and fires sky-strike pass effects in compressed mode", async () => {
  resetReplaySkipDeadspotsForTest(true);
  const passLedger: CompetitionReplay = {
    ...selection,
    scope: "field",
    through: "2026-10-25T18:00:00Z",
    athletes: [{ id: "you", name: "You", you: true }, { id: "peer", name: "Peer", you: false }],
    events: [
      { id: "e1", athleteId: "peer", at: "2026-10-20T12:00:00Z", distanceM: 1000, movingSec: 300, effort: 1 },
      { id: "e2", athleteId: "you", at: "2026-10-21T12:00:00Z", distanceM: 2000, movingSec: 600, effort: 2 },
    ],
  };
  mocks.request.mockResolvedValue(passLedger);
  await mount();
  const initialSetter = timeline().setSkipDeadspots;
  await act(async () => timeline().toggle());
  // Advance past cluster 1 (10m) + into cluster 2 past midpoint (17.5m -> ~467ms at 37.5 min/sec)
  await act(async () => { vi.advanceTimersByTime(550); });
  expect(timeline().setSkipDeadspots).toBe(initialSetter);
  expect(timeline().replayPassEffects.some(effect => effect.id === "peer" && effect.kind === "gain" && effect.style)).toBe(true);
});
