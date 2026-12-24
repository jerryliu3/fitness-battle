import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  authLoading: true,
  splashComplete: vi.fn(),
}));

vi.mock("../lib/auth", () => ({ useAuth: () => ({ loading: mock.authLoading }) }));
vi.mock("../lib/analytics", () => ({ useTrackMobileEvent: () => vi.fn() }));
vi.mock("../lib/launch-timing", () => ({
  markLaunch: vi.fn(),
  armLaunchTelemetryFlush: vi.fn(),
  disarmLaunchTelemetryFlush: vi.fn(),
  sealLaunchTiming: vi.fn(),
  finishLaunchTiming: vi.fn(() => ({
    marks: { "cover-opened": 100 },
    route_policy_target: undefined,
  })),
}));
vi.mock("./split-reveal-splash", () => ({
  SplitRevealSplash: (props: { fadeOut: boolean; onComplete: () => void }) => {
    mock.splashComplete.mockImplementation(props.onComplete);
    return null;
  },
}));

import { LaunchGate, MAX_SPLASH_MS } from "./launch-gate";
import { markLaunch } from "../lib/launch-timing";

function Marker() {
  return null;
}

function shell(fontsReady = true) {
  return createElement(
    LaunchGate,
    { fontsReady, fallback: null, children: createElement(Marker) },
  );
}

describe("LaunchGate", () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    mock.authLoading = true;
    vi.mocked(markLaunch).mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens only after fonts, auth, and splash complete", async () => {
    await act(async () => {
      renderer = create(shell());
    });
    mock.authLoading = false;
    await act(async () => {
      mock.splashComplete();
      renderer.update(shell());
    });

    expect(markLaunch).toHaveBeenCalledWith("shell-exit-normal");
    expect(markLaunch).toHaveBeenCalledWith("cover-opened");
  });

  it("forces splash completion at the hard ceiling", async () => {
    await act(async () => {
      renderer = create(shell());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MAX_SPLASH_MS);
    });
    mock.authLoading = false;
    await act(async () => {
      renderer.update(shell());
    });
    expect(markLaunch).toHaveBeenCalledWith("splash-ceiling");
    expect(markLaunch).toHaveBeenCalledWith("shell-exit-timeout");
  });
});