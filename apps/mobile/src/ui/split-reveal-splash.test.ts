import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mocks = vi.hoisted(() => ({
  reduced: false,
  mode: "light" as "light" | "dark",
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
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles },
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove: () => {} }),
  },
}));

vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (component: string) => component },
  Easing: { linear: "linear" },
  ReduceMotion: { Never: "never" },
  useReducedMotion: () => mocks.reduced,
  useFrameCallback: (callback: (frame: { timeSincePreviousFrame: number }) => void) => {
    const ref = useRef({
      interval: null as ReturnType<typeof setInterval> | null,
      setActive(active: boolean) {
        if (this.interval) clearInterval(this.interval);
        this.interval = active ? setInterval(() => callback({ timeSincePreviousFrame: 10 }), 10) : null;
      },
    });
    return ref.current;
  },
  useSharedValue: (value: number) => {
    const ref = useRef({ value });
    return ref.current;
  },
  useAnimatedStyle: (read: () => Record<string, unknown>) => read(),
  useAnimatedProps: (read: () => Record<string, unknown>) => read(),
  useDerivedValue: (read: () => unknown) => ({ value: read() }),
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
  ClipPath: "ClipPath",
  Defs: "Defs",
  G: "G",
  Path: "Path",
  Rect: "Rect",
}));

import { SplitRevealSplash } from "./split-reveal-splash";

let renderer: ReactTestRenderer;

beforeEach(() => {
  mocks.reduced = false;
  mocks.mode = "light";
  mocks.timers.clear();
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  expect(mocks.timers.size).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("SplitRevealSplash", () => {
  it("fades out when fadeOut becomes true and calls onComplete once", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { fadeOut: false, onComplete }));
    });
    await advance(800);
    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { fadeOut: true, onComplete }));
    });
    await advance(300);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("skips animation with Reduce Motion", async () => {
    mocks.reduced = true;
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { fadeOut: true, onComplete }));
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});