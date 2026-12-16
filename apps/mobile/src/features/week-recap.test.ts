import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshState, type PeriodResult } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({ earned: vi.fn(), cue: vi.fn(), push: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("react-native", async () => import("../../vitest/react-native-shim"));
vi.mock("./deferred-course-map", () => ({ DeferredCourseMap: "DeferredCourseMap" }));
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("../lib/env", () => ({
  mobileEnv: {
    apiUrl: "https://test.local",
    supabaseUrl: "http://test",
    supabaseAnonKey: "x",
    mapboxAccessToken: "",
  },
}));
vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaProvider: "Provider", SafeAreaView: "SafeArea", initialWindowMetrics: null }));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  Path: "Path",
  Polygon: "Polygon",
  Rect: "Rect",
  Stop: "Stop",
}));
vi.mock("../theme", async () => {
  const { getAppColors } = await import("@fitness-battle/shared");
  const colors = getAppColors("light");
  return {
    useThemeColors: () => colors,
    useAppTheme: () => ({ mode: "light" as const, colors }),
    createThemedStyles: <T,>(factory: (c: typeof colors) => T) => () => factory(colors),
    useThemedStyles: <T,>(factory: (c: typeof colors) => T) => factory(colors),
    cardElevationStyle: () => ({}),
  };
});
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: mock.push }) }));
vi.mock("../ui/section", () => ({ AppText: "Text" }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/focus", () => ({ FocusButton: "Button", FocusSheet: "Sheet" }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("../ui/mascot/animated-ember", () => ({ AnimatedEmber: "Mascot" }));
vi.mock("../ui/standard-line-chart", () => ({ StandardLineChart: "Chart" }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));
vi.mock("../ui/activity-route", () => ({ ActivityRoute: "ActivityRoute" }));
vi.mock("./notification-opt-in", () => ({ NotificationOptInStrip: "NotificationOptInStrip" }));
vi.mock("../lib/haptics", () => ({ playPattern: mock.earned, playCue: mock.cue }));
vi.mock("./athlete-preferences", () => ({ AthletePreferencesFields: "AthletePreferencesFields" }));
vi.mock("./competition-replay", () => ({ CompetitionReplayButton: "Replay" }));
vi.mock("./result-card", () => ({ ResultCard: "ResultCard", formatPeriodDateRange: () => "Nov 2 – Nov 8" }));
vi.mock("./week-recap-background", () => ({ WeekRecapBackground: "Background" }));
vi.mock("./week-recap-fit", () => ({ WeekRecapFit: ({ children }: { children: unknown }) => children }));
import { WeekRecap } from "./week-recap";

const running: PeriodResult = {
  id: "running", sport: "running", track: "open", periodStart: "2026-11-02T05:00:00Z", periodEnd: "2026-11-09T05:00:00Z",
  place: 1, fieldSize: 8, effort: 5, movingSec: 1800, distanceM: 5000, eloBefore: 1100, eloAfter: 1105,
  frozen: false, settledAt: "2026-11-09T05:00:00Z",
};
let view: ReactTestRenderer | undefined;
afterEach(() => { if (view) act(() => view!.unmount()); view = undefined; vi.clearAllMocks(); });
const press = (label: string) => act(() => {
  const node = view!.root.find((el) => el.props.label === label || el.props.accessibilityLabel === label);
  node.props.onPress();
});
const step = () => view!.root.findByProps({ accessibilityRole: "progressbar" }).props.accessibilityValue.now;

describe("native week recap navigation", () => {
  it("shows sport results before one breakdown, supports Back and acknowledges only after the last page", () => {
    const cycling = { ...running, id: "cycling", sport: "cycling" as const };
    const state = { ...freshState(), periodResults: [running, cycling] };
    const close = vi.fn();
    act(() => { view = create(createElement(WeekRecap, { state, results: [cycling, running], onClose: close })); });
    expect(step()).toBe(1);
    press("Reveal my finish →");
    expect(view!.root.findByType("ResultCard" as never).props.result.id).toBe("running");
    expect(view!.root.findByType("ResultCard" as never).props.variant).toBe("recap");
    press("Cycling results →");
    expect(step()).toBe(3);
    press("Back");
    expect(step()).toBe(2);
    expect(close).not.toHaveBeenCalled();
    press("Cycling results →");
    expect(view!.root.findByType("ResultCard" as never).props.result.id).toBe("cycling");
    press("See breakdown");
    expect(step()).toBe(4);
    expect(close).not.toHaveBeenCalled();
    press("Done");
    expect(close).toHaveBeenCalledTimes(1);
    expect(mock.earned).toHaveBeenCalledTimes(1);
  });
  it("waits for the archived replay before showing a podium", async () => {
    let finish!: (value: null) => void;
    const loadReplay = vi.fn(() => new Promise<null>(resolve => { finish = resolve; }));
    act(() => { view = create(createElement(WeekRecap, {
      state: freshState(), results: [running], loadReplay, onClose: vi.fn(),
    })); });
    press("Reveal my finish →");
    expect(view!.root.findAllByType("ResultCard" as never)).toHaveLength(0);
    expect(view!.root.findAllByProps({ accessibilityLabel: "Loading results" })).toHaveLength(1);
    await act(async () => finish(null));
    expect(view!.root.findByType("ResultCard" as never).props.result.id).toBe("running");
  });
  it("opens Preferences sheet directly on top without leaving or resetting the breakdown page", () => {
    const state = { ...freshState(), periodResults: [running] };
    const close = vi.fn();
    const dispatch = vi.fn();
    act(() => {
      view = create(createElement(WeekRecap, {
        state, results: [running], dispatch, onClose: close,
      }));
    });
    press("Reveal my finish →");
    press("See breakdown");
    expect(step()).toBe(3);
    press("Update settings");
    const sheet = view!.root.find((el) => el.type === ("Sheet" as never) && el.props.title === "Preferences");
    expect(sheet.props.open).toBe(true);
    expect(sheet.props.modal).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(mock.push).not.toHaveBeenCalled();
    act(() => sheet.props.onClose());
    expect(step()).toBe(3);
  });
  it("does not celebrate already acknowledged results when reopening their recap", () => {
    const state = { ...freshState(), periodResults: [{ ...running, acknowledgedAt: "2026-11-09T08:00:00Z" }] };
    act(() => { view = create(createElement(WeekRecap, { state, results: [{ ...running, acknowledgedAt: null }], onClose: vi.fn() })); });
    press("Reveal my finish →");
    expect(mock.earned).not.toHaveBeenCalled();
  });
});

it("shows the Training XP that feeds the weekly Effort Score", () => {
  const state = { ...freshState(), periodResults: [running] };
  state.activities = [{ id: "run", sport: "running", startedAt: "2026-11-04T15:00:00Z", distanceM: 5000,
    movingSec: 1800, avgHr: null, verified: true, source: "strava" }];
  act(() => { view = create(createElement(WeekRecap, { state, results: [running], onClose: vi.fn() })); });
  press("Reveal my finish →");
  press("See breakdown");
  const tab = view!.root.findAllByProps({ accessibilityRole: "tab" })
    .find(node => node.findByType("Text" as never).props.children === "Training XP")!;
  act(() => tab.props.onPress());
  const chart = view!.root.findByType("Chart" as never);
  expect(chart.props.accessibilityLabel).toBe("Cumulative Training XP in the settled week");
  expect(chart.props.formatY(8)).toBe("8 Training XP");
});
