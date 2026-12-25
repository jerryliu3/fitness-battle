import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { freshState, indexCompetitionReplay } from "@fitness-battle/shared";
import { RaceUpdates } from "./race-updates";

const mocks = vi.hoisted(() => ({ timeline: {} as Record<string, unknown>, blocks: [] }));
vi.mock("react-native", () => ({
  View: "View",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock("react-native-svg", () => ({ default: "Svg", Defs: "Defs", LinearGradient: "LinearGradient", Rect: "Rect", Stop: "Stop" }));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: {},
}));
vi.mock("../ui/fade-mask", () => ({ FadeMask: "FadeMask" }));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedRow" },
  FadeIn: { duration: () => "fade" },
  FadeInUp: { duration: () => "fadeUp" },
  LinearTransition: { duration: () => "slide" },
  cancelAnimation: () => {},
  useSharedValue: (v: number) => ({ value: v }),
  useAnimatedStyle: (fn: () => unknown) => fn(),
  withTiming: (v: number) => v,
}));
vi.mock("./competition-timeline-context", () => ({ useCompetitionTimeline: () => mocks.timeline }));
vi.mock("./use-event-activity", () => ({ useEventActivity: () => ({ rows: [], loading: false }) }));
vi.mock("./use-field-messages", () => ({ useFieldMessages: () => [] }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: mocks.blocks }) }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("../ui/rank-symbol", () => ({ RankAvatar: "Avatar" }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));
vi.mock("../ui/section", () => ({ AppText: "AppText" }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../theme", () => ({ useThemeColors: () => ({}) }));

it("fades newly revealed rows, keeps older rows keyed for layout motion, and reserves timestamp width", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const index = indexCompetitionReplay({
    sport: "running", track: "open", scope: "field",
    periodStart: "2026-12-07T05:00:00Z", periodEnd: "2026-12-14T05:00:00Z", through: "2026-12-08T05:00:00Z",
    athletes: [{ id: "you", name: "You", you: true }],
    events: [
      { id: "one", athleteId: "you", at: "2026-12-07T06:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
      { id: "two", athleteId: "you", at: "2026-12-07T07:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
    ],
  }, "metric");
  const props = { state: freshState(new Date(index.replay.through)), sport: "running" as const, active: true };
  mocks.timeline = { index, cursor: 1, ready: true, timeMs: Date.parse("2026-12-07T15:45:00Z") };
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(RaceUpdates, props)); });
  try {
    const rows = () => renderer.root.findAllByType("AnimatedRow" as never);
    const first = rows()[0]!;
    expect(first.props.entering).toBeUndefined();
    const stamp = () => first.findAllByType("AppText" as never).find(node => node.props.numberOfLines === 1)!;
    const width = stamp().props.style.width;
    expect(stamp().props.children).toBe("9h 45m ago");
    mocks.timeline = { ...mocks.timeline, cursor: 2, timeMs: Date.parse("2026-12-07T16:15:00Z") };
    await act(async () => renderer.update(createElement(RaceUpdates, props)));
    expect(rows()[0]!.props.entering).toBe("fade");
    expect(rows()[1]).toBe(first);
    expect(first.props.layout).toBe("slide");
    expect(stamp().props.style.width).toBe(width);
    expect(stamp().props.children).toBe("10h ago");
  } finally {
    await act(async () => renderer.unmount());
    vi.unstubAllGlobals();
  }
});

it("reveals Steps rows one at a time during playback and preserves their actual date", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const day = "2026-12-07T05:00:00Z";
  const midnight = Date.parse("2026-12-08T05:00:00Z");
  const index = indexCompetitionReplay({
    sport: "walking", track: "open", scope: "field", periodStart: day,
    periodEnd: "2026-12-14T05:00:00Z", through: "2026-12-08T15:00:00Z",
    athletes: [{ id: "you", name: "You", you: true }, { id: "peer", name: "Peer", you: false }],
    events: ["you", "peer"].map(athleteId => ({ id: athleteId, athleteId, at: day, effort: 8200, distanceM: 0, movingSec: 0 })),
  }, "metric");
  const props = { state: freshState(new Date(index.replay.through)), sport: "walking" as const, active: true };
  mocks.timeline = { index, cursor: 2, ready: true, playing: true, timeMs: midnight - 1 };
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(RaceUpdates, props)); });
  try {
    const rows = () => renderer.root.findAllByType("AnimatedRow" as never);
    expect(rows()).toHaveLength(0);
    mocks.timeline = { ...mocks.timeline, timeMs: midnight };
    await act(async () => renderer.update(createElement(RaceUpdates, props)));
    expect(rows()).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(180); });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.props.entering).toBe("fade");
    await act(async () => { vi.advanceTimersByTime(180); });
    expect(rows()).toHaveLength(2);
    expect(rows().map(row => row.findAllByType("AppText" as never).map(node => node.props.children))).toEqual([
      ["You logged +8.2K steps", "Daily total", "Mon, Dec 7"], ["Peer logged +8.2K steps", "Daily total", "Mon, Dec 7"],
    ]);
  } finally {
    await act(async () => renderer.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it("renders overlay updates inside FadeMask with avatars, 2-line captions, no timestamps, and transparent rows", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const index = indexCompetitionReplay({
    sport: "running", track: "open", scope: "field",
    periodStart: "2026-12-07T05:00:00Z", periodEnd: "2026-12-14T05:00:00Z", through: "2026-12-08T05:00:00Z",
    athletes: [{ id: "you", name: "You", you: true }],
    events: [
      { id: "one", athleteId: "you", at: "2026-12-07T06:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
      { id: "two", athleteId: "you", at: "2026-12-07T07:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
      { id: "three", athleteId: "you", at: "2026-12-07T08:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
      { id: "four", athleteId: "you", at: "2026-12-07T09:00:00Z", distanceM: 1000, movingSec: 400, effort: 1 },
    ],
  }, "metric");
  mocks.timeline = { index, cursor: 4, ready: true, timeMs: Date.parse("2026-12-07T15:45:00Z") };
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(RaceUpdates, {
      state: freshState(new Date(index.replay.through)),
      sport: "running",
      active: true,
      variant: "overlay",
      maxRows: 3,
    }));
  });
  try {
    const fadeMask = renderer.root.findByType("FadeMask" as never);
    expect(fadeMask.props.fadeHeight).toBe(0);
    const scroll = renderer.root.findByType("ScrollView" as never);
    await act(async () => {
      scroll.props.onContentSizeChange(340, 40);
    });
    expect(renderer.root.findByType("FadeMask" as never).props.fadeHeight).toBe(0);
    await act(async () => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 40 } } });
    });
    expect(renderer.root.findByType("FadeMask" as never).props.fadeHeight).toBe(0);
    await act(async () => {
      scroll.props.onContentSizeChange(340, 180);
      scroll.props.onLayout({ nativeEvent: { layout: { height: 162 } } });
    });
    expect(renderer.root.findByType("FadeMask" as never).props.fadeHeight).toBe(18);
    await act(async () => {
      scroll.props.onContentSizeChange(340, 240);
    });
    expect(renderer.root.findByType("FadeMask" as never).props.fadeHeight).toBe(38);
    expect(scroll.props.showsVerticalScrollIndicator).toBe(false);
    expect(scroll.props.bounces).toBe(false);
    expect(scroll.props.overScrollMode).toBe("never");
    expect(renderer.root.findAllByType("LinearGradient" as never)).toHaveLength(1);
    const stops = renderer.root.findAllByType("Stop" as never);
    expect(stops.map((stop) => stop.props.stopOpacity)).toEqual([0, 0.1, 0.2]);
    const handle = renderer.root.findAllByType("View" as never).find((v) => v.props.accessibilityLabel === "Resize live feed");
    expect(handle).toBeDefined();
    const rows = renderer.root.findAllByType("AnimatedRow" as never).filter((row) => row.props.style?.flexDirection === "row");
    expect(rows).toHaveLength(4);
    expect(rows[0]!.props.style.backgroundColor).toBe("transparent");
    expect(rows[0]!.findByType("UserAvatar" as never).props.size).toBe(28);
    const bodyText = rows[0]!.findAllByType("AppText" as never).find((node) => node.props.role === "body" && node.props.numberOfLines === 2)!;
    expect(bodyText.props.numberOfLines).toBe(2);
  } finally {
    await act(async () => renderer.unmount());
    vi.unstubAllGlobals();
  }
});
