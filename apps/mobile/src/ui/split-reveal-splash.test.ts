import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mocks = vi.hoisted(() => ({
  reduced: false,
  now: 0,
  mode: "light" as "light" | "dark",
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

vi.mock("./use-reduced-motion", () => ({
  useReducedMotionPreference: () => mocks.reduced,
}));

vi.mock("react-native-svg", () => ({
  SvgXml: "SvgXml",
}));

vi.mock("react-native", () => ({
  View: "View",
  ActivityIndicator: "ActivityIndicator",
  StyleSheet: { absoluteFill: {} },
  AppState: {
    currentState: "active",
    addEventListener: () => ({ remove() {} }),
  },
}));

import { SPLIT_REVEAL_END, SPLIT_REVEAL_HOLD } from "@fitness-battle/shared/boot";
import { SplitRevealSplash } from "./split-reveal-splash";

let renderer: ReactTestRenderer;

beforeEach(() => {
  mocks.reduced = false;
  mocks.mode = "light";
  mocks.now = 0;
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (fn: (t: number) => void) =>
    setTimeout(() => {
      mocks.now += 40;
      fn(mocks.now);
    }, 40),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SplitRevealSplash", () => {
  it("holds at SPLIT_REVEAL_HOLD with a spinner until ready, then zooms and reveals", async () => {
    const onComplete = vi.fn();
    await act(async () => {
      renderer = create(createElement(SplitRevealSplash, { ready: false, onComplete }));
    });
    await act(async () => {
      renderer.root.findAllByType("View" as never)[0].props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLIT_REVEAL_HOLD + 200);
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(1);
    const heldXml = renderer.root.findByType("SvgXml" as never).props.xml as string;
    expect(heldXml).toContain("split");

    // Verify no extra JS-thread SVG re-renders occur while paused waiting.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(renderer.root.findByType("SvgXml" as never).props.xml).toBe(heldXml);
    expect(onComplete).not.toHaveBeenCalled();

    // Once ready becomes true, spinner hides and the exit animation finishes even if ready toggles false mid-exit.
    await act(async () => {
      renderer.update(createElement(SplitRevealSplash, { ready: true, onComplete }));
    });
    expect(renderer.root.findAllByType("ActivityIndicator" as never)).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
      renderer.update(createElement(SplitRevealSplash, { ready: false, onComplete }));
      await vi.advanceTimersByTimeAsync(SPLIT_REVEAL_END);
    });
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
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLIT_REVEAL_HOLD + 200);
    });
    const xml = renderer.root.findByType("SvgXml" as never).props.xml as string;
    expect(xml).toContain('fill="#0b0c10"');
    expect(renderer.root.findByType("ActivityIndicator" as never).props.color).toBe("#f4f6f9");
  });
});
