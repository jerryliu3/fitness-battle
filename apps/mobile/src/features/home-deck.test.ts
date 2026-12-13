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
  it("supports finite swipe, elongated indicator, dismissal persistence, and Reset", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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
    expect(jsonText()).toContain("RECOVERY-FRIENDLY");
    expect(jsonText()).not.toContain("Match a normal recent session.");
    expect(jsonText()).toContain("Recommendations");
    expect(jsonText()).toContain("Recommendation 1 of 4");

    const dotButtons = () =>
      renderer.root.findAll(
        (n) =>
          (n.type as unknown) === "Pressable" &&
          typeof n.props.accessibilityLabel === "string" &&
          n.props.accessibilityLabel.startsWith("Recommendation "),
      );

    expect(dotButtons()[0]!.findByType("View" as never).props.style[1].width).toBe(15);
    expect(dotButtons()[1]!.findByType("View" as never).props.style[1].width).toBe(5);

    // Finite swipe right on first card stays at index 0; swipe left advances cleanly without wrapping past last card.
    const panTarget = () =>
      renderer.root.find(
        (n) => (n.type as unknown) === "AnimatedView" && typeof n.props.onPanResponderRelease === "function",
      );
    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: 90, dy: 0, vx: 0.7 });
    });
    expect(dotButtons()[0]!.props.accessibilityState).toEqual({ selected: true });
    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: -90, dy: 0, vx: -0.7 });
    });
    expect(dotButtons()[1]!.props.accessibilityState).toEqual({ selected: true });
    await act(async () => {
      dotButtons()[2]!.props.onPress();
    });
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

    // Dismiss all 4 cards -> shows caught-up state with Reset button.
    const dismissBtn = () =>
      renderer.root.find(
        (n) =>
          (n.type as unknown) === "Pressable" &&
          typeof n.props.accessibilityLabel === "string" &&
          n.props.accessibilityLabel.startsWith("Dismiss "),
      );
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        dismissBtn().props.onPress();
      });
    }
    expect(jsonText()).toContain("You’re all caught up.");
    const resetBtn = renderer.root.find(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        n.props.accessibilityLabel === "Reset recommendations",
    );
    await act(async () => {
      resetBtn.props.onPress();
    });
    expect(dotButtons()).toHaveLength(4);
    expect(jsonText()).not.toContain("You’re all caught up.");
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

it("navigates finite swipe bounds forward without wrapping at the end", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.reduced = true;
  const now = new Date("2026-10-22T14:00:00.000Z");
  const state = freshState(now);
  state.demoNow = now.toISOString();
  await act(async () => {
    renderer = create(
      createElement(HomeDeck, {
        accountKey: "swipe-finite-mobile",
        state,
        onOpenTodaySession() {},
        onOpenActivities() {},
      }),
    );
  });

  const dotButtons = () =>
    renderer.root.findAll(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith("Recommendation "),
    );

  expect(dotButtons()).toHaveLength(4);
  const panTarget = () =>
    renderer.root.find(
      (n) => (n.type as unknown) === "AnimatedView" && typeof n.props.onPanResponderRelease === "function",
    );
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      panTarget().props.onPanResponderRelease(null, { dx: -80, dy: 0, vx: -0.6 });
    });
  }
  expect(dotButtons()[3]!.props.accessibilityState).toEqual({ selected: true });
});
