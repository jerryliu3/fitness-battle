import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  authLoading: true,
  splashComplete: vi.fn(),
  phaseKind: "signed-out" as string,
  hasState: false,
  launchMarks: new Set<string>(),
}));

vi.mock("../lib/auth", () => ({ useAuth: () => ({ loading: mock.authLoading }) }));
vi.mock("../session/use-account-phase", () => ({
  useAccountPhase: () => ({ kind: mock.phaseKind }),
}));
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({ state: mock.hasState ? { onboardingCompleted: true } : null }),
}));
vi.mock("../lib/analytics", () => ({ useTrackMobileEvent: () => vi.fn() }));
vi.mock("../lib/launch-timing", () => ({
  markLaunch: vi.fn((stage: string) => {
    mock.launchMarks.add(stage);
  }),
  hasLaunchMark: (stage: string) => mock.launchMarks.has(stage),
  subscribeLaunchMarks: () => () => {},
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
    mock.phaseKind = "signed-out";
    mock.hasState = false;
    mock.launchMarks.clear();
    vi.mocked(markLaunch).mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens after fonts, auth, splash animation, and destination ready", async () => {
    await act(async () => {
      renderer = create(shell());
    });
    mock.authLoading = false;
    await act(async () => {
      mock.splashComplete();
      renderer.update(shell());
    });
    expect(markLaunch).not.toHaveBeenCalledWith("cover-opened");

    mock.launchMarks.add("welcome-settled");
    await act(async () => {
      renderer.update(shell());
    });

    expect(markLaunch).toHaveBeenCalledWith("shell-exit-normal");
    expect(markLaunch).toHaveBeenCalledWith("cover-opened");
  });

  it("waits for home-laid-out when account phase is ready", async () => {
    mock.phaseKind = "ready";
    mock.hasState = true;
    await act(async () => {
      renderer = create(shell());
    });
    mock.authLoading = false;
    await act(async () => {
      mock.splashComplete();
      renderer.update(shell());
    });
    expect(markLaunch).not.toHaveBeenCalledWith("cover-opened");
    mock.launchMarks.add("home-laid-out");
    await act(async () => {
      renderer.update(shell());
    });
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
    mock.launchMarks.add("welcome-settled");
    await act(async () => {
      renderer.update(shell());
    });
    expect(markLaunch).toHaveBeenCalledWith("splash-ceiling");
    expect(markLaunch).toHaveBeenCalledWith("shell-exit-timeout");
  });
});