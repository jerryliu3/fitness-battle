import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mocks = vi.hoisted(() => ({
  active: true,
  reduced: false,
  mode: "light" as "light" | "dark",
  listeners: new Map<string, (value?: boolean | string) => void>(),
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

import { SPLIT_REVEAL_ARROW, SPLIT_REVEAL_CUT_RING } from "@fitness-battle/shared/boot";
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
  it("waits in the background and completes one reveal on foreground", async () => {
    const onComplete = vi.fn();
    mocks.active = false;
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    await advance(10_000);
    expect(onComplete).not.toHaveBeenCalled();

    mocks.active = true;
    await act(async () => {
      mocks.listeners.get("change")?.("active");
    });
    await advance(800);
    expect(onComplete).not.toHaveBeenCalled();
    await advance(200);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("uses dark mode surface and ink tokens for the splash", async () => {
    mocks.mode = "dark";
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete: vi.fn() }));
    });
    const cover = renderer.root.findAllByType("AnimatedView" as never)[0];
    expect(cover.props.style).toContainEqual({ backgroundColor: "#0b0c10" });
    expect(renderer.root.findByType("Circle" as never).props.stroke).toBe("#f4f6f9");
  });

  it("draws the ring before flying the arrow in from outside the screen", async () => {
    const onComplete = vi.fn();
    const splash = () => createElement(SplitRevealSplash, { ready: false, onComplete });
    await act(async () => { renderer = create(splash()); });
    const ring = () => renderer.root.findByType("Circle" as never).props;
    const arrow = () => renderer.root.findAllByType("AnimatedView" as never)[1].props.style[1];

    expect(ring().animatedProps.strokeOpacity).toBe(0);
    expect(arrow().opacity).toBe(0);
    const length = ring().strokeDasharray[0];
    expect(ring().animatedProps.strokeDashoffset).toBe(length);

    await advance(170);
    await act(async () => { renderer.update(splash()); });
    expect(ring().animatedProps.strokeDashoffset).toBeGreaterThan(0);
    expect(ring().animatedProps.strokeDashoffset).toBeLessThan(length);
    expect(arrow().opacity).toBe(0);

    await advance(180);
    await act(async () => { renderer.update(splash()); });
    expect(ring().animatedProps.strokeDashoffset).toBe(0);
    expect(arrow().opacity).toBe(0);
    const startX = arrow().transform[0].translateX;
    expect(startX).toBeLessThan(-195);

    await advance(10);
    await act(async () => { renderer.update(splash()); });
    expect(arrow().opacity).toBe(1);
    expect(arrow().transform[0].translateX).toBeGreaterThan(startX);
  });

  it("holds the complete logo until the destination is ready", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await advance(5_000);
    const [uncut, cut] = renderer.root.findAllByType("Rect" as never);
    expect(uncut.props.animatedProps.x).toBeGreaterThan(81.45);
    expect(cut.props.animatedProps.width + cut.props.x).toBeCloseTo(uncut.props.animatedProps.x);
    expect(renderer.root.findAllByType("Path" as never).map((path) => path.props.d)).toEqual([
      SPLIT_REVEAL_CUT_RING,
      SPLIT_REVEAL_ARROW,
    ]);
    const arrow = renderer.root.findAllByType("AnimatedView" as never)[1];
    expect(arrow.props.style[1].opacity).toBe(1);
    expect(arrow.props.style[1].transform[0].translateX).toBeCloseTo(0);
    expect(onComplete).not.toHaveBeenCalled();

    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    await advance(199);
    expect(onComplete).not.toHaveBeenCalled();
    await advance(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("shows the complete mark and skips the fade with Reduce Motion", async () => {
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
