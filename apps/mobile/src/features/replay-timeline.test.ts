import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const panConfig = vi.hoisted(() => ({ current: null as Record<string, (...args: unknown[]) => unknown> | null }));

vi.mock("react-native", () => ({
  View: "View",
  Pressable: "Pressable",
  StyleSheet: { create: (v: unknown) => v },
  PanResponder: {
    create: (cfg: Record<string, (...args: unknown[]) => unknown>) => {
      panConfig.current = cfg;
      return { panHandlers: {} };
    },
  },
}));
vi.mock("../ui/map-hud", () => ({
  useMapHud: () => ({ light: true, ink: "#000", muted: "#666" }),
}));
vi.mock("../theme", () => ({
  useThemeColors: () => ({ line: "#ccc", chartSeries: "#f6b21a", paper: "#fff", muted: "#666" }),
}));

import { ReplayTimeline } from "./replay-timeline";

let renderer: ReactTestRenderer;
const frames = new Map<number, FrameRequestCallback>();
let nextId = 0;

beforeEach(() => {
  frames.clear();
  nextId = 0;
  panConfig.current = null;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(++nextId, cb);
    return nextId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("throttles rapid drag moves to one onSeek per animation frame and flushes on release", async () => {
  const onSeek = vi.fn();
  await act(async () => {
    renderer = create(
      createElement(ReplayTimeline, {
        cursor: 50,
        count: 100,
        caption: "Now",
        onSeek,
        timeBased: true,
      }),
    );
  });

  const root = renderer.root.findAllByType("View" as never)[0]!;
  await act(async () => {
    root.props.onLayout({ nativeEvent: { layout: { width: 200 } } });
  });

  // Grant fires immediately.
  await act(async () => {
    panConfig.current!.onPanResponderGrant!({ nativeEvent: { pageX: 100, locationX: 100 } });
  });
  expect(onSeek).toHaveBeenCalledTimes(1);
  expect(onSeek).toHaveBeenLastCalledWith(50, true);

  // 100 rapid move events in one frame collapse to a single rAF callback with the latest position.
  await act(async () => {
    for (let i = 1; i <= 100; i++) {
      panConfig.current!.onPanResponderMove!({ nativeEvent: { pageX: 100 + i } });
    }
  });
  expect(onSeek).toHaveBeenCalledTimes(1);
  expect(frames.size).toBe(1);

  await act(async () => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((cb) => cb(16));
  });
  expect(onSeek).toHaveBeenCalledTimes(2);
  expect(onSeek).toHaveBeenLastCalledWith(100, true);

  // Release cancels any pending frame and immediately commits dragging=false.
  await act(async () => {
    panConfig.current!.onPanResponderMove!({ nativeEvent: { pageX: 40 } });
    panConfig.current!.onPanResponderRelease!();
  });
  expect(frames.size).toBe(0);
  expect(onSeek).toHaveBeenCalledTimes(3);
  expect(onSeek).toHaveBeenLastCalledWith(20, false);
});
