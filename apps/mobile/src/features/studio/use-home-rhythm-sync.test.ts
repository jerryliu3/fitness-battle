import { freshState, HOME_RHYTHM_CATCHUP_MS, HOME_RHYTHM_SYNC_UI_DELAY_MS } from "@fitness-battle/shared";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useHomeRhythmSync, type LivingDialSync } from "./use-home-rhythm-sync";

const store = vi.hoisted(() => ({
  dialAnchorAt: Date.parse("2026-12-20T09:00:00-05:00"),
  commitDialAnchor: vi.fn(),
  homeBackgroundSyncing: true,
  loadStatus: "ready",
  standingsStale: true,
}));
vi.mock("../../lib/compete-store", () => ({ useCompeteStore: () => store }));
vi.mock("../../lib/auth", () => ({ useAuth: () => ({ offlineMode: false }) }));
vi.mock("../../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));

const now = new Date("2026-12-20T12:00:00-05:00");
const state = freshState(now);
let timeline: LivingDialSync | null;
let renderer: ReactTestRenderer;

function Probe() {
  timeline = useHomeRhythmSync(state, now, 720);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  store.homeBackgroundSyncing = true;
  store.standingsStale = true;
  store.commitDialAnchor.mockClear();
  act(() => { renderer = create(createElement(Probe)); });
});

afterEach(() => {
  act(() => renderer.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("ends the spinner on failure, keeps the gap, then animates when a retry succeeds", () => {
  expect(timeline).toMatchObject({ displayMinute: 540, showSpinner: false });
  act(() => { vi.advanceTimersByTime(HOME_RHYTHM_SYNC_UI_DELAY_MS); });
  expect(timeline).toMatchObject({ displayMinute: 540, showSpinner: true, showAuroraSweep: true });

  store.homeBackgroundSyncing = false;
  act(() => renderer.update(createElement(Probe)));
  act(() => { vi.advanceTimersByTime(HOME_RHYTHM_CATCHUP_MS + 16); });
  expect(timeline).toMatchObject({ displayMinute: 540, showSpinner: false, showSyncFailedGap: true });
  expect(store.commitDialAnchor).not.toHaveBeenCalled();

  store.homeBackgroundSyncing = true;
  act(() => renderer.update(createElement(Probe)));
  store.homeBackgroundSyncing = false;
  store.standingsStale = false;
  act(() => renderer.update(createElement(Probe)));
  act(() => { vi.advanceTimersByTime(160); });
  expect(timeline!.displayMinute).toBeGreaterThan(540);
  expect(timeline!.displayMinute).toBeLessThan(720);
  act(() => { vi.advanceTimersByTime(HOME_RHYTHM_CATCHUP_MS); });
  expect(timeline?.displayMinute).toBe(720);
  expect(store.commitDialAnchor).toHaveBeenCalledTimes(1);
});
