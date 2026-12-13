import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  reduced: true,
  storage: new Map<string, string>(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(mocks.storage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => {
      mocks.storage.set(key, value);
      return Promise.resolve();
    }),
  },
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: mocks.push, navigate: mocks.push }),
}));

vi.mock("../lib/haptics", () => ({
  playCue: vi.fn(),
}));

vi.mock("../lib/athlete-blocks", () => ({
  useAthleteBlocks: () => ({ blocks: [], ready: true, setBlocked: vi.fn() }),
}));

vi.mock("../ui/use-reduced-motion", () => ({
  useReducedMotion: () => mocks.reduced,
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, right: 0, bottom: 34, left: 0 }),
}));

vi.mock("react-native", () => ({
  useColorScheme: () => "light",
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  useWindowDimensions: () => ({ fontScale: 1, width: 390, height: 844 }),
  StyleSheet: {
    absoluteFill: {},
    create: (value: unknown) => value,
  },
  Easing: {
    cubic: "cubic",
    quad: "quad",
    in: (v: unknown) => v,
    out: (v: unknown) => v,
  },
  PanResponder: {
    create: (config: unknown) => ({ panHandlers: config }),
  },
  Animated: {
    View: "AnimatedView",
    Value: class {
      value: number;
      constructor(v: number) {
        this.value = v;
      }
      setValue(v: number) {
        this.value = v;
      }
      interpolate() {
        return "0deg";
      }
    },
    timing: (value: { setValue(value: number): void }, config: { toValue: number }) => ({ start: (cb?: () => void) => { value.setValue(config.toValue); cb?.(); } }),
    parallel: (animations: { start(): void }[]) => ({ stop() {}, start: (cb?: (result: { finished: boolean }) => void) => { animations.forEach(animation => animation.start()); cb?.({ finished: true }); } }),
    spring: () => ({ start: (cb?: () => void) => cb?.() }),
  },
}));

vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  G: "G",
  Line: "Line",
  Path: "Path",
  Polyline: "Polyline",
  Text: "SvgText",
}));

import { clearMemoryHomeDeckDismissals, HomeDeck } from "./home-deck";

let renderer: ReactTestRenderer;

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  clearMemoryHomeDeckDismissals();
  mocks.reduced = true;
  mocks.push.mockReset();
  mocks.storage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Mobile HomeDeck", () => {
  it("treats swipe and dismiss identically, keeps dot count fixed, and auto-hides Reset after 3s", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    const now = new Date("2026-10-22T14:00:00.000Z");
    const state = freshState(now);
    state.demoNow = now.toISOString();
    state.units = "metric";
    state.activities = [
      {
        id: "mon-run",
        sport: "running",
        startedAt: "2026-10-19T12:00:00.000Z",
        distanceM: 5200,
        movingSec: 1680,
        avgHr: 142,
        verified: true,
        source: "strava",
        provenance: "recorded",
        disposition: "counted",
      },
    ];
    const onOpenTodaySession = vi.fn();
    const onOpenActivities = vi.fn();

    await act(async () => {
      renderer = create(
        createElement(HomeDeck, {
          accountKey: "test-mobile-user",
          state,
          onOpenTodaySession,
          onOpenActivities,
        }),
      );
    });

    const jsonText = () => JSON.stringify(renderer.toJSON());
    const indicatorLabel = () =>
      renderer.root.find(
        (n) =>
          (n.type as unknown) === "View" &&
          typeof n.props.accessibilityLabel === "string" &&
          n.props.accessibilityLabel.startsWith("Recommendation "),
      ).props.accessibilityLabel;
    const dotViews = () =>
      renderer.root.findAll(
        (n) =>
          (n.type as unknown) === "View" &&
          Array.isArray(n.props.style) &&
          n.props.style[0]?.width === 5 &&
          n.props.style[0]?.height === 5,
      );

    expect(jsonText()).toContain("RECOVERY-FRIENDLY");
    expect(indicatorLabel()).toBe("Recommendation 1 of 4");
    expect(dotViews()).toHaveLength(4);

    // Swipe right OR left dismisses the card while keeping total dots fixed at 4.
    const panTarget = () =>
      renderer.root.find(
        (n) => (n.type as unknown) === "AnimatedView" && typeof n.props.onPanResponderRelease === "function",
      );
    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: 90, dy: 0, vx: 0.7 });
    });
    expect(indicatorLabel()).toBe("Recommendation 2 of 4");
    expect(dotViews()).toHaveLength(4);

    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: -90, dy: 0, vx: -0.7 });
    });
    expect(indicatorLabel()).toBe("Recommendation 3 of 4");
    expect(jsonText()).toContain("Good things are in motion.");

    // Tap Monday's logged stop on the route card
    const monChip = renderer.root.find(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.includes("5.2 km logged"),
    );
    await act(async () => {
      monChip.props.onPress();
    });
    expect(onOpenActivities).toHaveBeenCalledTimes(1);

    // Dismiss card 3 -> card 4 still keeps all 4 dots; swiping the last card enters Reset state.
    const dismissBtn = () =>
      renderer.root.find(
        (n) =>
          (n.type as unknown) === "Pressable" &&
          typeof n.props.accessibilityLabel === "string" &&
          n.props.accessibilityLabel.startsWith("Dismiss "),
      );
    await act(async () => {
      dismissBtn().props.onPress();
    });
    expect(indicatorLabel()).toBe("Recommendation 4 of 4");
    expect(dotViews()).toHaveLength(4);

    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: -90, dy: 0, vx: -0.7 });
    });
    expect(jsonText()).toContain("You’re all caught up.");
    const resetBtn = renderer.root.find(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        n.props.accessibilityLabel === "Reset recommendations",
    );
    await act(async () => {
      resetBtn.props.onPress();
    });
    expect(indicatorLabel()).toBe("Recommendation 1 of 4");
    expect(jsonText()).not.toContain("You’re all caught up.");

    // Dismiss all 4 cards and leave Reset untouched for 3 seconds -> disappears until next app open.
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        dismissBtn().props.onPress();
      });
    }
    expect(jsonText()).toContain("You’re all caught up.");
    await act(async () => {
      vi.advanceTimersByTime(3100);
    });
    expect(renderer.root.findAll((n) => n.props.accessibilityLabel === "Recommendations")).toHaveLength(0);
  });
});

it("never resets the dismissed native view when the next card takes its place", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.reduced = false;
  const state = freshState(new Date("2026-11-09T15:00:00Z"));
  state.demoNow = "2026-11-09T15:00:00Z";
  await act(async () => { renderer = create(createElement(HomeDeck, { accountKey: "animated-dismissal", state, onOpenTodaySession() {}, onOpenActivities() {} })); });
  const top = renderer.root.findAllByType("AnimatedView" as never).find(node => node.props.panHandlers === undefined && node.props.pointerEvents === "auto")!;
  const style = top.props.style.at(-1);
  const outgoingX = style.transform[0].translateX, outgoingOpacity = style.opacity;
  const dismiss = renderer.root.find(node => (node.type as unknown) === "Pressable" && node.props.accessibilityLabel?.startsWith("Dismiss "));
  await act(async () => dismiss.props.onPress());
  expect(outgoingX.value).toBe(-460);
  expect(outgoingOpacity.value).toBe(0);
  const incoming = renderer.root.findAllByType("AnimatedView" as never).find(node => node.props.pointerEvents === "auto")!;
  expect(incoming.props.style.at(-1).opacity).not.toBe(outgoingOpacity);
  expect(incoming.props.style.at(-1).opacity.value).toBe(1);
});
