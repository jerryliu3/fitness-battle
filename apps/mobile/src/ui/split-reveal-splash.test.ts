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
  ActivityIndicator: "ActivityIndicator",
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
  Easing: { linear: "linear" },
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
  SPLIT_REVEAL_END,
  SPLIT_REVEAL_HOLD,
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
  it("runs immediately on UI thread, holds at SPLIT_REVEAL_HOLD with a spinner until ready, then zooms and reveals", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await act(async () => {
      renderer.root.findAllByType("View" as never)[0].props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
    });

    // Vector geometry is rendered natively at infinite resolution (no SvgXml).
    const paths = renderer.root.findAllByType("Path" as never).map((node) => node.props.d);
    expect(paths).toContain(SPLIT_REVEAL_CUT_RING);
    expect(paths).toContain(SPLIT_REVEAL_ARROW);

    // At t = 0, the uncut clip box must span past the full outer ring radius (43 + 15/2 = 50.5).
    const circle = renderer.root.findByType("Circle" as never);
    const clipBoxes = renderer.root.findAllByType("AnimatedView" as never).filter((node) => {
      const style = Array.isArray(node.props.style) ? node.props.style : [node.props.style];
      return style.some((entry: { overflow?: string } | undefined) => entry?.overflow === "hidden");
    });
    expect(clipBoxes).toHaveLength(2);
    const uncutStyle = (Array.isArray(clipBoxes[0]!.props.style) ? clipBoxes[0]!.props.style : [clipBoxes[0]!.props.style])
      .reduce((acc: Record<string, unknown>, item: Record<string, unknown>) => ({ ...acc, ...item }), {});
    const clipHalfW = Number(uncutStyle.width) / 2;
    const translateX = (uncutStyle.transform as Array<{ translateX?: number }>).find((t) => typeof t.translateX === "number")!.translateX!;
    const ringOuterRadius = Number(circle.props.r) + Number(circle.props.strokeWidth) / 2;
    expect(translateX + clipHalfW).toBeGreaterThan(ringOuterRadius);

    // Advances to SPLIT_REVEAL_HOLD and holds there with a spinner as long as needed.
    await advance(SPLIT_REVEAL_HOLD);
    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(1);

    await advance(5_000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(1);

    // Once ready becomes true, spinner hides and the exit animation finishes even if ready toggles false mid-exit.
    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(0);

    await advance(150);
    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await advance(SPLIT_REVEAL_END - SPLIT_REVEAL_HOLD);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("pauses when backgrounded and resumes cleanly on foreground", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    mocks.active = false;
    await act(async () => {
      mocks.listeners.get("change")?.();
    });
    await advance(SPLIT_REVEAL_END * 2);
    expect(onComplete).not.toHaveBeenCalled();

    mocks.active = true;
    await act(async () => {
      mocks.listeners.get("change")?.();
    });
    await advance(SPLIT_REVEAL_END + 100);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("uses dark mode surface and ink tokens for the splash and spinner", async () => {
    mocks.mode = "dark";
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete: vi.fn() }));
    });
    await act(async () => {
      renderer.root.findAllByType("View" as never)[0].props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
    });
    await advance(SPLIT_REVEAL_HOLD);
    expect(renderer.root.findByType("Circle" as never).props.stroke).toBe("#f4f6f9");
    expect(renderer.root.findByType("ActivityIndicator" as never).props.color).toBe("#f4f6f9");
  });

  it("snaps immediately to hold and completes when Reduce Motion resolves true mid-flight", async () => {
    mocks.reduced = true;
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await act(async () => {
      renderer.root.findAllByType("View" as never)[0].props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
    });

    // Holds with spinner immediately without waiting for SPLIT_REVEAL_HOLD.
    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(1);

    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
