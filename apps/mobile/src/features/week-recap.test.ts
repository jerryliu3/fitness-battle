import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshState, type Activity, type CompetitionReplay, type PeriodResult } from "@fitness-battle/shared";
import { WeekRecap } from "./week-recap";

const mock = vi.hoisted(() => ({ cue: vi.fn(), dark: false }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("react-native", async () => import("../../vitest/react-native-shim"));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaProvider: "Provider", SafeAreaView: "SafeArea", initialWindowMetrics: null }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("../theme", () => ({ useAppTheme: () => ({ mode: mock.dark ? "dark" : "light" }) }));
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("../ui/boot-readiness", () => ({ useBootOpened: () => true }));
vi.mock("../lib/haptics", () => ({ playCue: mock.cue }));
vi.mock("./competition-replay", () => ({ CompetitionReplayModal: "Replay" }));
vi.mock("./deferred-course-map", () => ({ nativeCourseMapAvailable: false }));
vi.mock("./use-competition-course", () => ({ useCompetitionCourse: () => ({ course: null }) }));

const running: PeriodResult = {
  id: "running", sport: "running", track: "open", periodStart: "2026-11-02T05:00:00Z", periodEnd: "2026-11-09T05:00:00Z",
  place: 1, fieldSize: 2, effort: 5, movingSec: 1800, distanceM: 5000, eloBefore: 1100, eloAfter: 1105,
  frozen: false, settledAt: "2026-11-09T05:00:00Z",
};
const activity: Activity = { id: "run", sport: "running", startedAt: "2026-11-04T15:00:00Z", distanceM: 5000,
  movingSec: 1800, avgHr: null, verified: true, source: "strava" };
const replay: CompetitionReplay = {
  ...running, through: running.periodEnd, scope: "field",
  athletes: [{ id: "self", name: "Alex", you: true }, { id: "peer", name: "Sam", you: false }],
  events: [
    { id: "a", athleteId: "self", at: activity.startedAt, distanceM: 5000, movingSec: 1800, effort: 5 },
    { id: "b", athleteId: "peer", at: activity.startedAt, distanceM: 4000, movingSec: 1600, effort: 4 },
  ],
};

let view: ReactTestRenderer | undefined;
afterEach(() => { if (view) act(() => view!.unmount()); view = undefined; mock.dark = false; vi.clearAllMocks(); });
const control = (label: string | RegExp) => view!.root.findAllByType("Pressable" as never).find(el =>
  typeof label === "string" ? el.props.accessibilityLabel === label : label.test(el.props.accessibilityLabel))!;
const press = (label: string | RegExp) => act(() => control(label).props.onPress());
const step = () => view!.root.findByProps({ accessibilityRole: "progressbar" }).props.accessibilityValue.now;
const text = () => view!.root.findAllByType("Text" as never).map(el => el.props.children).join(" ");

describe("The Overtaek Post", () => {
  it("lists events without links, navigates with the recap controls, and dismisses once", () => {
    const cycling = { ...running, id: "cycling", sport: "cycling" as const };
    const state = { ...freshState(), primary: "running" as const, periodResults: [running, cycling] };
    const close = vi.fn();
    act(() => { view = create(createElement(WeekRecap, { state, results: [cycling, running], onClose: close })); });
    expect(step()).toBe(1);
    expect(text()).toContain("The Overtaek Post");
    expect(text()).not.toContain("1st place");
    expect(text()).toContain("Cycling");
    expect(control(/^Open .* results$/)).toBeUndefined();
    press("Reveal my results →");
    expect(step()).toBe(2);
    press("Cycling results →");
    expect(step()).toBe(3);
    press("Back");
    expect(step()).toBe(2);
    press("Cycling results →");
    press("Week in review →");
    expect(step()).toBe(4);
    expect(close).not.toHaveBeenCalled();
    press("Done");
    press("Done");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("opens a quiet edition with no events and supports explicit exit", () => {
    const close = vi.fn();
    act(() => { view = create(createElement(WeekRecap, {
      state: freshState(), results: [], nonRaceWeek: running, onClose: close,
    })); });
    expect(text()).toContain("A quiet week");
    press("Week in review →");
    expect(text()).toContain("No training\nrecorded");
    expect(control("Reveal training minutes")).toBeUndefined();
    press("Exit recap");
    expect(close).toHaveBeenCalledOnce();
  });

  it("keeps the score readable while fetching, avoids repeating podium scores, and restores story inspection after replay", async () => {
    let finish!: (value: CompetitionReplay) => void;
    const loadReplay = vi.fn(() => new Promise<CompetitionReplay>(resolve => { finish = resolve; }));
    await act(async () => { view = create(createElement(WeekRecap, {
      state: { ...freshState(), units: "metric" }, results: [running], loadReplay, onClose: vi.fn(),
    })); });
    await act(async () => control("Reveal my results →").props.onPress());
    expect(text()).toContain("5 km");
    expect(view!.root.findAllByProps({ accessibilityLabel: "Loading results" })).toHaveLength(1);
    await act(async () => finish(replay));
    expect(text()).toContain("On the podium");
    expect(text().match(/5 km/g)).toHaveLength(1);
    press("Next field story: Together");
    press("Wednesday, 9 km");
    press("Replay standings");
    const modal = view!.root.findByType("Replay" as never);
    act(() => modal.props.onClose());
    expect(step()).toBe(2);
    expect(control("Wednesday, 9 km").props.accessibilityState.selected).toBe(true);
    expect(loadReplay).toHaveBeenCalledOnce();
  });

  it("reveals and focuses the 30-minute Iris, keeps all strokes, and uses the updated appearance", () => {
    const props = { state: { ...freshState(), activities: [activity] }, results: [], nonRaceWeek: running, onClose: vi.fn() };
    act(() => { view = create(createElement(WeekRecap, props)); });
    press("Week in review →");
    expect(text()).not.toContain("Total minutes");
    press("Reveal training minutes");
    expect(text()).toContain("30 Total minutes");
    press(/Close iris$/);
    expect(text()).toContain("Tap to reveal");
    expect(text()).not.toContain("Total minutes");
    press("Reveal training minutes");
    press("Monday, 0 minutes");
    expect(text()).toContain("0 Monday · min");
    const allMarks = view!.root.findAllByType("Path" as never).flatMap(el => el.props.d.match(/M/g) ?? []);
    expect(allMarks).toHaveLength(60);
    press("About the iris minute marks");
    expect(text()).toContain("Two lines = one training minute");
    mock.dark = true;
    act(() => view!.update(createElement(WeekRecap, props)));
    expect(text()).toContain("0 Monday · min");
    expect(view!.root.findByType("SafeArea" as never).props.style.backgroundColor).toBe("#12342b");
    press("Back");
    press("Week in review →");
    expect(text()).toContain("0 Monday · min");
  });
});

it("stays on the same chapter when a pending event settles", () => {
  const state = { ...freshState(), enrollments: [{
    sport: running.sport, waveStart: running.periodStart, weekEnd: running.periodEnd,
    capacity: 8, peerIds: [], syntheticIds: [], autoEnrollNext: false,
  }] };
  const props = { state, nonRaceWeek: running, onClose: vi.fn() };
  act(() => { view = create(createElement(WeekRecap, { ...props, results: [] })); });
  press("Reveal my results →");
  expect(text()).toContain("Pending");
  act(() => view!.update(createElement(WeekRecap, { ...props, results: [running] })));
  expect(step()).toBe(2);
  expect(text()).toContain("1st place");
});
