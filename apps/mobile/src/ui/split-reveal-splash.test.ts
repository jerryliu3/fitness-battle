import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mocks = vi.hoisted(() => ({
  active: true,
  reduced: false,
  mode: "light" as "light" | "dark",
  listeners: new Map<string, (value?: boolean) => void>(),
  timers: new Set<ReturnType<typeof setTimeout>>(),
}));

vi.mock("../appearance", () => ({
  useAppTheme: () => ({
    mode: mocks.mode,
    colors: {
      paper: mocks.mode === "dark" ? "#0b0c10" : "#f8f9f6",
      ink: mocks.mode === "dark" ? "#f4f6f9" : "#142b3b",
    },
  }),
}));

vi.mock("react-native", () => ({
  View: "View",
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles },
  AppState: {
    get currentState() {
      return mocks.active ? "active" : "background";
    },
    addEventListener: (name: string, fn: () => void) => {
      mocks.listeners.set(name, fn);
      return { remove: () => mocks.listeners.delete(name) };
    },
  },
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(mocks.reduced),
    addEventListener: (name: string, fn: () => void) => {
      mocks.listeners.set(name, fn);
      return { remove: () => mocks.listeners.delete(name) };
    },
  },
}));

vi.mock("react-native-reanimated", () => ({
  default: {
    View: "AnimatedView",
    createAnimatedComponent: (component: unknown) => component,
  },
  Easing: {
    linear: "linear",
    out: (easing: string) => easing,
    cubic: "cubic",
    inOut: (easing: string) => easing,
    sin: "sin",
  },
  ReduceMotion: { Never: "never" },
  useSharedValue: (value: number) => {
    const ref = useRef({ value });
    return ref.current;
  },
  useAnimatedStyle: (read: () => Record<string, unknown>) => read(),
  useAnimatedProps: (read: () => Record<string, unknown>) => read(),
  withTiming: (
    toValue: number,
    config?: { duration?: number },
    callback?: (finished: boolean) => void,
  ) => {
    const duration = config?.duration ?? 0;
    const timer = setTimeout(() => {
      mocks.timers.delete(timer);
      callback?.(true);
    }, duration);
    mocks.timers.add(timer);
    return toValue;
  },
  withRepeat: (animation: unknown) => animation,
  cancelAnimation: () => {
    for (const timer of mocks.timers) clearTimeout(timer);
    mocks.timers.clear();
  },
}));

vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Path: "Path",
}));

import {
  SPLIT_REVEAL_ARROW,
  SPLIT_REVEAL_CUT_RING,
  SPLIT_REVEAL_LAUNCH_FADE_MS,
  SPLIT_REVEAL_LAUNCH_STRIKE_MS,
} from "@fitness-battle/shared/boot";
import { SplitRevealSplash } from "./split-reveal-splash";

let renderer: ReactTestRenderer;

beforeEach(() => {
  mocks.active = true;
  mocks.reduced = false;
  mocks.mode = "light";
  mocks.listeners.clear();
  mocks.timers.clear();
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  expect(mocks.listeners.size).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("SplitRevealSplash", () => {
  it("pauses when backgrounded and resumes cleanly on foreground", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    mocks.active = false;
    await act(async () => {
      mocks.listeners.get("change")?.();
    });
    await advance(10_000);
    expect(onComplete).not.toHaveBeenCalled();

    mocks.active = true;
    await act(async () => {
      mocks.listeners.get("change")?.();
    });
    await advance(SPLIT_REVEAL_LAUNCH_STRIKE_MS + SPLIT_REVEAL_LAUNCH_FADE_MS + 50);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("uses dark mode surface and ink tokens for the splash", async () => {
    mocks.mode = "dark";
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete: vi.fn() }));
    });
    await act(async () => {
      renderer.root.findAllByType("View" as never)[0].props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
    });
    expect(renderer.root.findByType("Circle" as never).props.stroke).toBe("#f4f6f9");
  });

  it("snaps immediately when Reduce Motion resolves true mid-flight", async () => {
    mocks.reduced = true;
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});