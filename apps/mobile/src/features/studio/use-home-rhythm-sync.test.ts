import { accountState } from "@fitness-battle/shared";
import { renderHook } from "@testing-library/react-native";
import { describe, expect, it, vi } from "vitest";
import { useHomeRhythmSync } from "./use-home-rhythm-sync";

const commitDialAnchor = vi.fn();
let dialAnchorAt: number | null = Date.parse("2026-12-20T09:00:00-05:00");
let homeBackgroundSyncing = false;
let loadStatus: "ready" | "failed" = "ready";

vi.mock("../../lib/auth", () => ({ useAuth: () => ({ offlineMode: false }) }));
vi.mock("../../lib/compete-store", () => ({
  useCompeteStore: () => ({
    dialAnchorAt,
    commitDialAnchor,
    homeBackgroundSyncing,
    loadStatus,
  }),
}));
vi.mock("../../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));

describe("useHomeRhythmSync", () => {
  it("starts catch-up on first paint when the anchor lags even if sync already finished", () => {
    const state = accountState("Test");
    state.timezone = "America/New_York";
    const now = new Date("2026-12-20T11:00:00-05:00");
    homeBackgroundSyncing = false;
    loadStatus = "ready";

    const { result } = renderHook(() => useHomeRhythmSync(state, now, 11 * 60));

    expect(result.current?.displayMinute).toBe(11 * 60);
    expect(commitDialAnchor).toHaveBeenCalled();
  });

  it("returns null when no dial anchor has been stored yet", () => {
    dialAnchorAt = null;
    const state = accountState("Test");
    const now = new Date("2026-12-20T11:00:00-05:00");
    const { result } = renderHook(() => useHomeRhythmSync(state, now, 11 * 60));
    expect(result.current).toBeNull();
    dialAnchorAt = Date.parse("2026-12-20T09:00:00-05:00");
  });
});