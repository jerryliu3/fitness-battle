import { createElement, useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshState, reduceCompete, type Activity, type CompeteState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  state: null as CompeteState | null,
  account: "one",
  signedIn: true,
  push: vi.fn(),
  params: {} as { view?: string; horizon?: string },
  atlas: [] as unknown[],
}));

vi.mock("@gorhom/bottom-sheet", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    default: forwardRef(({ children, handleComponent: Handle, index, onChange }: any, ref) => {
      useImperativeHandle(ref, () => ({
        close: () => onChange(-1), snapToIndex: onChange, expand: () => onChange(1), collapse: () => onChange(0),
      }));
      return createElement("BottomSheet", { index, onChange }, index >= 0 ? [createElement(Handle, { key: "handle" }), ...children] : null);
    }),
    BottomSheetSectionList: ({ sections, renderItem }: any) =>
      createElement("SectionList", { sections, renderItem }),
    BottomSheetScrollView: "ScrollView",
  };
});

vi.mock("../ui/activity-list-row", () => ({
  CompactActivityRow: ({ accessibilityLabel, onPress }: { accessibilityLabel: string; onPress: () => void }) =>
    createElement("Pressable", { accessibilityLabel, onPress }),
}));

vi.mock("react-native", () => ({
  useColorScheme: () => "light",
  AppState: { currentState: "active", addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Platform: { OS: "ios" },
  NativeModules: {},
  AccessibilityInfo: {
    isReduceMotionEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Easing: {
    out: vi.fn(),
    in: vi.fn(),
    inOut: vi.fn(),
    ease: vi.fn(),
    cubic: vi.fn(),
  },
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  Modal: "Modal",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  SectionList: "SectionList",
  Text: "Text",
  View: "View",
  Image: "Image",
  StyleSheet: { create: (value: unknown) => value },
  findNodeHandle: vi.fn(),
  TurboModuleRegistry: { get: vi.fn(), getEnforcing: vi.fn(() => ({})) },
  UIManager: { getViewManagerConfig: vi.fn() },
  Animated: {
    View: "AnimatedView",
    createAnimatedComponent: (c: unknown) => c,
    Value: class {
      constructor(public value: number) {}
      setValue(v: number) {
        this.value = v;
      }
      interpolate() {
        return 0;
      }
    },
    timing: () => ({ start: (cb?: () => void) => cb?.(), stop: () => {} }),
    loop: () => ({ start: () => {}, stop: () => {} }),
  },
}));

vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: "GestureHandlerRootView",
}));

vi.mock("../lib/haptics", () => ({
  playCue: vi.fn(),
  playPattern: vi.fn(() => vi.fn()),
}));

vi.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 100,
}));

vi.mock("./activity-focused-report", () => ({
  ActivityFocusedReport: "ActivityFocusedReport",
}));

vi.mock("react-native-svg", () => ({
  default: "Svg",
  Ellipse: "Ellipse",
  G: "G",
  Path: "Path",
  Polygon: "Polygon",
  Text: "SvgText",
  Circle: "Circle",
  Line: "Line",
  Rect: "Rect",
  Polyline: "Polyline",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  RadialGradient: "RadialGradient",
  Stop: "Stop",
  ClipPath: "ClipPath",
}));

vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://example.test" } }));

vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: mock.push }),
  useLocalSearchParams: () => mock.params,
  useGlobalSearchParams: () => mock.params,
  useFocusEffect: (cb: () => void | (() => void)) => {
    useEffect(() => {
      const cleanup = cb();
      return () => {
        if (typeof cleanup === "function") cleanup();
      };
    }, []);
  },
}));

vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({
    state: mock.state,
    accountKey: mock.account,
    canWrite: true,
    saveError: null,
  }),
}));

vi.mock("../lib/auth", () => ({
  useAuth: () => ({
    user: mock.signedIn ? { id: "test-user", mode: "supabase" } : null,
    offlineMode: false,
    accessToken: "tok",
  }),
}));

vi.mock("../lib/supabase", () => ({
  supabase: { rpc: () => ({ abortSignal: async () => ({ data: mock.atlas, error: null }) }) },
}));

vi.mock("../lib/score-track-lens", () => ({
  useScoreTrackLens: () => ["open", vi.fn()],
}));

vi.mock("../ui/use-reduced-motion", () => ({
  useReducedMotion: () => false,
}));

vi.mock("../ui/compete-time-series-chart", () => ({
  CompeteTimeSeriesChart: "CompeteTimeSeriesChart",
}));

vi.mock("./competition-replay", () => ({
  CompetitionReplayButton: "CompetitionReplayButton",
}));

vi.mock("../ui/activity-route", () => ({
  ActivityRoute: "ActivityRoute",
}));

vi.mock("../ui/route-static-preview", () => ({
  RouteStaticPreview: "RouteStaticPreview",
}));

vi.mock("../ui/award-shelf", () => ({
  AwardShelf: "AwardShelf",
}));

vi.mock("./vitals-lab-body-scan", () => ({
  VitalsLabBodyScan: "VitalsLabBodyScan",
}));

vi.mock("../ui/compete-sheet", () => ({
  CompeteSheet: ({ children }: any) => createElement("View", null, children),
}));

vi.mock("../ui/ambient-gold-wash", () => ({
  AmbientGoldWash: "AmbientGoldWash",
}));

vi.mock("../ui/choice-picker", () => ({
  ChoicePicker: ({ label, value, options }: any) =>
    createElement(
      "Text",
      { accessibilityLabel: label },
      options?.find((o: any) => o.value === value)?.label ?? String(value),
    ),
}));

vi.mock("../ui/focus", () => ({
  FocusTextButton: ({ label, accessibilityLabel = label, onPress }: { label: string; accessibilityLabel?: string; onPress: () => void }) =>
    createElement("Pressable", { accessibilityLabel, onPress }, label),
  useFocusStyles: () => ({ safe: {}, content: {}, chip: {}, chipActive: {}, row: {} }),
  FocusSegments: ({ options, value, onChange }: any) =>
    createElement(
      "View",
      null,
      options?.map((o: any) =>
        createElement(
          "Pressable",
          {
            key: o.value,
            accessibilityLabel: o.label,
            onPress: () => onChange(o.value),
          },
          createElement("Text", null, o.label),
        ),
      ),
    ),
  FocusSheet: ({ children, open }: any) => (open ? createElement("View", null, children) : null),
  FocusButton: "FocusButton",
}));

import { ProgressScreen } from "./progress-screen";
import { PerformanceSpace } from "./performance-space";
import { JourneySpace } from "./journey-space";
import { HealthLabSpace } from "./health-lab-space";

let renderer: ReactTestRenderer;
const now = new Date("2026-11-10T12:00:00Z");

const recordedActivity = (
  id: string,
  movingSec: number,
  sport: Activity["sport"] = "running",
  distanceM = 5000,
): Activity => ({
  id,
  movingSec,
  sport,
  startedAt: now.toISOString(),
  distanceM,
  avgHr: 145,
  verified: true,
  source: "strava",
  provenance: "recorded",
  disposition: "counted",
});

beforeEach(() => {
  mock.atlas = [];
  mock.signedIn = true;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mock.account = "one";
  mock.params = {};

  const base = freshState(now);
  const opted = reduceCompete(base, {
    type: "opt-in",
    sport: "running",
    now: "2026-11-10T09:00:00Z",
  });

  mock.state = {
    ...opted,
    activities: [
      recordedActivity("run-1", 1860, "running", 5000), // 31:00 5k PR
      recordedActivity("run-2", 3600, "running", 10000),
    ],
    recordAttempts: [
      {
        activityId: "run-0",
        sport: "running",
        distanceId: "5k",
        startedAt: "2026-08-03T10:00:00Z",
        seconds: 2060, // 34:20 baseline PR
        source: "strava",
        verified: true,
      },
      {
        activityId: "run-1",
        sport: "running",
        distanceId: "5k",
        startedAt: now.toISOString(),
        seconds: 1860, // 31:00 current PR
        source: "strava",
        verified: true,
      },
    ],
    periodResults: [
      {
        id: "period-1",
        sport: "running",
        periodStart: "2026-11-02T05:00:00Z",
        periodEnd: "2026-11-09T05:00:00Z",
        place: 1,
        fieldSize: 7,
        track: "open",
        effort: 12,
        distanceM: 15000,
        movingSec: 5460,
        frozen: false,
        eloBefore: 1000,
        eloAfter: 1024,
        settledAt: "2026-11-09T05:00:00Z",
      },
    ],
  };
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function pressJourneyControl(label: string) {
  await act(async () => renderer.root.findByProps({ accessibilityLabel: label }).props.onPress());
}

async function selectRaceLayer() {
  await pressJourneyControl("Map options, showing activities");
  await pressJourneyControl("Show race destinations");
}

describe("Revamped Progress Screen & Spaces", () => {
  it("opens Performance by default with Journey and Health Lab entry points", async () => {
    await act(async () => {
      renderer = create(createElement(ProgressScreen));
    });

    const json = JSON.stringify(renderer.toJSON());
    expect(renderer.root.findByType(PerformanceSpace)).toBeTruthy();
    expect(() => renderer.root.findByType(JourneySpace)).toThrow();
    expect(json).toContain("Training story");
    expect(json).toContain("Explore recent activities");
    expect(json).toContain("Health Lab");
  });

  it("navigates to Journey and Health Lab from Performance", async () => {
    await act(async () => {
      renderer = create(createElement(ProgressScreen));
    });

    expect(renderer.root.findByType(PerformanceSpace)).toBeTruthy();
    const journeyEntry = renderer.root.findAllByType("Pressable" as never).find((node) =>
      node.findAll((child) => child.children?.includes("Explore recent activities")).length > 0,
    );
    expect(journeyEntry).toBeTruthy();
    await act(async () => {
      journeyEntry!.props.onPress();
    });
    expect(mock.push).toHaveBeenCalledWith("/progress-journey");

    mock.push.mockClear();
    const healthEntry = renderer.root.findAllByType("Pressable" as never).find((node) =>
      node.findAll((child) => child.children?.includes("Health Lab")).length > 0,
    );
    expect(healthEntry).toBeTruthy();
    await act(async () => {
      healthEntry!.props.onPress();
    });
    expect(mock.push).toHaveBeenCalledWith("/progress-health");
  });

  it("explains how to add destinations when signed out", async () => {
    mock.signedIn = false;
    await act(async () => { renderer = create(createElement(JourneySpace, { state: mock.state! })); });

    await selectRaceLayer();
    const screen = JSON.stringify(renderer.toJSON());
    expect(screen).toContain("No race destinations in this period");
    expect(screen).toContain("Sign in and finish a GPS race");
  });

  it("opens Journey on the requested horizon", async () => {
    await act(async () => {
      renderer = create(createElement(JourneySpace, { state: mock.state!, initialHorizon: "year" }));
    });
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("2026");
    expect(json).not.toContain("Workouts");
  });

  it("PerformanceSpace displays Effort Score, Athlete Profile, Bentos, and Personal Bests with View activity CTA", async () => {
    await act(async () => {
      renderer = create(createElement(PerformanceSpace, { state: mock.state! }));
    });

    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("Effort score");
    expect(json).toContain("1M");
    expect(json).toContain("Athlete Profile");
    expect(json).toContain("Consistency");
    expect(json).toContain("Training story");
    expect(json).toContain("Training volume");
    expect(json).toContain("Training hours");

    expect(json).toContain("Personal Bests");
    expect(json).toContain("31:00"); // current PR
    expect(json).toContain("34:20"); // prior PR in activity list
    expect(json).toMatch(/-.*10.*%/); // time PR: step-over-step from 34:20

    const oldRow = renderer.root.findAllByType("Pressable" as never).find((node) =>
      node.findAll((child) => child.children?.includes("34:20")).length > 0,
    );
    expect(oldRow).toBeTruthy();
    await act(async () => {
      oldRow!.props.onPress();
    });
    expect(oldRow!.props.accessibilityState?.selected).toBe(true);

    const viewActivityBtn = renderer.root.findAllByType("Pressable" as never).find((node) =>
      node.props.accessibilityLabel?.startsWith("View activity from"),
    );
    expect(viewActivityBtn).toBeTruthy();
    await act(async () => {
      viewActivityBtn!.props.onPress();
    });
    const report = renderer.root.findByType("ActivityFocusedReport" as never);
    expect(report.props.activity).toMatchObject({ sport: "running", source: "strava" });
  });

  it("defaults to the Atlas in Journey and drills from country to recorded races", async () => {
    mock.atlas = [{
      sport: "running", periodStart: "2026-11-16T05:00:00Z", periodEnd: "2026-11-23T05:00:00Z",
      distanceM: 8400, place: 1, fieldSize: 8, courseName: "Central Park Outer Loop",
      city: "New York", countryCode: "US", coordinate: [-73.97, 40.76],
      courseCoordinates: [[-73.97, 40.76], [-73.96, 40.77]],
    }];
    await act(async () => {
      renderer = create(createElement(JourneySpace, { state: mock.state!, initialHorizon: "year" }));
    });
    expect(JSON.stringify(renderer.toJSON())).toContain("Map options, showing activities");
    await selectRaceLayer();
    await vi.waitFor(() => expect(JSON.stringify(renderer.toJSON())).toContain("Central Park Outer Loop"));
    await pressJourneyControl("Map options, showing race destinations");
    await pressJourneyControl("Group by country");
    expect(JSON.stringify(renderer.toJSON())).toContain("United States");
    expect(JSON.stringify(renderer.toJSON())).not.toContain("Central Park Outer Loop");
    const city = renderer.root.findByProps({ accessibilityLabel: "Explore New York races" });
    await act(async () => city.props.onPress());
    expect(JSON.stringify(renderer.toJSON())).toContain("Central Park Outer Loop");
    const race = renderer.root.findAllByType("Pressable" as never).find(node =>
      node.props.accessibilityLabel?.startsWith("Show Central Park Outer Loop route"));
    expect(race).toBeTruthy();
    await act(async () => race!.props.onPress());
    expect(race!.props.accessibilityState.selected).toBe(true);
  });

  it("keeps the date picker open when changing scope and filters the history", async () => {
    const activity = recordedActivity("old", 1800, "cycling", 8000);
    mock.state!.activities.push({ ...activity, startedAt: "2026-11-02T05:20:00Z" });
    await act(async () => { renderer = create(createElement(JourneySpace, { state: mock.state! })); });
    await pressJourneyControl("Date range, week");
    const month = renderer.root.findByProps({ accessibilityLabel: "Month", accessibilityRole: "radio" });
    const labelStyle = month.findByType("Text" as never).props.style;
    await pressJourneyControl("Month");
    expect(month.findAllByType("Text" as never)[0].props.style).toEqual(labelStyle);
    expect(renderer.root.findByProps({ accessibilityLabel: "Date range, month" }).props.accessibilityState.expanded).toBe(true);
    expect(renderer.root.findByType("SectionList" as never).props.sections.flatMap((section: {data: Activity[]}) => section.data).map((a: Activity) => a.id)).toContain("old");
    await pressJourneyControl("Week");
    const sections = renderer.root.findByType("SectionList" as never).props.sections;
    expect(sections.flatMap((section: {data: Activity[]}) => section.data).map((a: Activity) => a.id)).not.toContain("old");
    expect(sections[0].title).toContain("Tuesday, Nov 10");
  });

  it("returns an expanded history to its compact detent when fitting a new period", async () => {
    await act(async () => { renderer = create(createElement(JourneySpace, { state: mock.state! })); });
    const stage = renderer.root.findAllByType("View" as never).find(node => node.props.onLayout);
    await act(async () => stage!.props.onLayout({ nativeEvent: { layout: { height: 680 } } }));
    const sheet = renderer.root.findByType("BottomSheet" as never);
    await act(async () => sheet.props.onChange(1));
    await pressJourneyControl("Date range, week");
    await pressJourneyControl("Year");
    expect(sheet.props.index).toBe(0);
    expect(renderer.root.findByProps({ accessibilityLabel: "Date range, year" }).props.accessibilityState.expanded).toBe(true);
  });

  it("puts all six activities in the sheet and keeps the selected card compact", async () => {
    const activities = Array.from({ length: 6 }, (_, index) => recordedActivity(`route-${index}`, 1800, "running", 5000));
    const state = { ...mock.state!, activities };
    await act(async () => { renderer = create(createElement(JourneySpace, { state })); });
    const sheet = renderer.root.findByType("BottomSheet" as never);
    await act(async () => sheet.props.onChange(1));
    const list = renderer.root.findByType("SectionList" as never);
    const sections = list.props.sections;
    expect(sections.flatMap((section: {data: Activity[]}) => section.data)).toHaveLength(6);
    const row = list.props.renderItem({ item: activities[5] });
    await act(async () => row.props.onPress());
    const copy = JSON.stringify(renderer.toJSON());
    expect(copy).toContain("Tuesday, Nov 10");
    expect(copy).toContain("View activity");
    expect(copy).not.toContain("30m");
  });

  it("restores the sheet detent after activity details and from the compact button", async () => {
    await act(async () => { renderer = create(createElement(JourneySpace, { state: mock.state! })); });
    const sheet = renderer.root.findByType("BottomSheet" as never);
    await act(async () => sheet.props.onChange(1));
    const row = renderer.root.findByType("SectionList" as never).props.renderItem({ item: mock.state!.activities[0] });
    await act(async () => row.props.onPress());
    expect(renderer.root.findByProps({ importantForAccessibility: "no-hide-descendants" })).toBeTruthy();
    await pressJourneyControl("Close activity details");
    expect(sheet.props.index).toBe(1);
    await pressJourneyControl("Close history sheet");
    await pressJourneyControl("Open history, 2 activities");
    expect(sheet.props.index).toBe(1);
    expect(renderer.root.findAllByProps({ accessibilityLabel: "Open history, 2 activities" })).toHaveLength(0);
  });

  it("HealthLabSpace shows recorded measurements and an unavailable state without generated readings", async () => {
    await act(async () => {
      renderer = create(createElement(HealthLabSpace, { state: mock.state! }));
    });

    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("Overnight HRV");
    expect(json).toMatch(/sleep/i);
    expect(json).toContain("resting heart rate");
    expect(json).toContain("No recorded observations");
    expect(json).toContain("Advanced Analytics");
  });
});
