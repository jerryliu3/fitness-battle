import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { freshState, reduceCompete, type CompeteState, type CompeteEvent } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({ state: null as CompeteState | null, dispatch: vi.fn(), close: vi.fn(), enter: vi.fn(), immersive: false, event: "walking" as CompeteEvent }));
vi.mock("react-native", () => ({ useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 3 }), Platform: { OS: "ios" }, StyleSheet: { create: (s: unknown) => s }, View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", BackHandler: { addEventListener: () => ({ remove() {} }) }, AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } }));
vi.mock("react-native-gesture-handler", () => {
  const makeGesture = () => {
    const gesture: Record<string, unknown> = {};
    for (const method of ["cancelsTouchesInView", "shouldCancelWhenOutside", "manualActivation", "maxPointers", "simultaneousWithExternalGesture", "enabled", "activeOffsetY", "failOffsetX", "onTouchesDown", "onTouchesMove", "onTouchesUp", "onTouchesCancelled", "onStart", "onUpdate", "onEnd", "onFinalize"]) {
      gesture[method] = () => gesture;
    }
    return gesture;
  };
  return { GestureDetector: "GestureDetector", Gesture: { Manual: makeGesture, Pan: makeGesture, Tap: makeGesture, Native: makeGesture } };
});
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://test.local" } }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ useFocusEffect: () => {}, useGlobalSearchParams: () => ({}), usePathname: () => "/arena", useRouter: () => ({ navigate: vi.fn(), push: vi.fn() }) }));
vi.mock("../theme", () => ({ cardElevationStyle: () => ({}), useThemeColors: () => ({}), useAppTheme: () => ({ mode: "light", colors: {} }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Defs: "Defs", LinearGradient: "LinearGradient", Rect: "Rect", Stop: "Stop" }));
vi.mock("./use-competition-course", () => ({ useCompetitionCourse: () => ({ course: null, error: "" }) }));
vi.mock("../ui/ambient-gold-wash", () => ({ AmbientGoldWash: "AmbientGoldWash" }));
vi.mock("../ui/focus", () => ({ useFocusStyles: () => ({}), FocusSheet: "FocusSheet", FocusButton: "FocusButton" }));
vi.mock("react-native-reanimated", () => ({
  default: { View: "ReanimatedView" },
  cancelAnimation: () => {},
  Extrapolation: { CLAMP: "clamp" },
  interpolate: (v: number) => v,
  useAnimatedReaction: () => {},
  useAnimatedStyle: (fn: () => unknown) => fn(),
  useSharedValue: (v: number) => ({ value: v }),
  withDecay: () => 0,
  withTiming: (v: number) => v,
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) => fn(...args),
}));
vi.mock("../ui/ambient-gold-wash", () => ({ AmbientGoldWash: "AmbientGoldWash" }));
vi.mock("../ui/section", () => ({ SectionStack: "SectionStack", AppText: "AppText" }));
vi.mock("../ui/field-course", () => ({ FieldOverview: "FieldOverview" }));
vi.mock("../ui/material-back", () => ({ MaterialBack: "MaterialBack" }));
vi.mock("../ui/course-options", () => ({ GraphOptions: "GraphOptions", LayersMenu: "LayersMenu" }));
vi.mock("./competition-panel", () => ({ CompetitionPanel: "CompetitionPanel" }));
vi.mock("./race-updates", () => ({ RaceUpdates: "RaceUpdates" }));
vi.mock("../ui/ember-refresh-scroll", () => ({
  EmberRefreshScroll: "EmberRefreshScroll",
  EmberLaunchStage: "EmberLaunchStage",
  useEmberRefresh: () => ({
    reduced: true,
    width: { value: 390 },
    reveal: { value: 0 },
    launch: { value: 0 },
    impact: { value: 1 },
    bob: { value: 0 },
    exit: { value: 0 },
    busy: { value: false },
    applyPull: () => {},
    endPull: () => {},
    aperture: {},
  }),
}));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("../lib/use-activity-sync", () => ({ usePullRefresh: () => vi.fn() }));
vi.mock("../ui/compete-sheet", () => ({ CompeteSheet: "CompeteSheet" }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: [] }) }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: "alice" } }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state: mock.state, accountKey: "alice", dispatch: mock.dispatch, canWrite: true }) }));
vi.mock("./compete-experience", () => ({ useCompeteExperience: () => ({ event: { account: "alice", sport: mock.event }, immersive: mock.immersive, close: mock.close, enter: mock.enter }) }));
vi.mock("../ui/compete-time-series-chart", () => ({ CompeteTimeSeriesChart: "CompeteTimeSeriesChart" }));
vi.mock("./points-timeline", () => ({ PointsTimeline: "PointsTimeline" }));
vi.mock("./competition-field", () => ({ CompetitionField: () => null }));
vi.mock("./deferred-course-map", () => ({ nativeCourseMapAvailable: false, forgetCourseCameras() {} }));
vi.mock("./event-home", () => ({ EventHome: "EventHome", CoursePreview: "CoursePreview" }));
vi.mock("./sporting-world", () => ({ SportingWorld: "SportingWorld", sportingWorldStageHeight: () => 320 }));
vi.mock("./event-registration", () => ({ EventRegistration: "EventRegistration" }));
vi.mock("./compete-home-sections", () => ({ CompeteIcon: "CompeteIcon", CrewEvents: "CrewEvents", ExploreEvents: "ExploreEvents", CompeteResults: "CompeteResults" }));
vi.mock("./round-takeover", () => ({ RoundTakeover: () => null }));
vi.mock("./sleep-panel", () => ({ SleepPanel: () => null }));
vi.mock("../ui/wave-countdown", () => ({ WaveCountdown: "WaveCountdown" }));
vi.mock("./competition-timeline-context", () => ({ CompetitionTimelineProvider: ({ children }: { children: unknown }) => children, CompetitionTimelineControls: () => null }));
import { ArenaScreen } from "../../app/(tabs)/arena";
let renderer: ReactTestRenderer;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.immersive = false;
  mock.event = "walking";
  mock.state = freshState(new Date("2026-11-08T12:00:00Z"));
  mock.state.demoNow = "2026-11-08T12:00:00Z";
  mock.state.onboardingCompleted = true;
});
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
it("opens the chosen sport package without registering until entry is claimed", async () => {
  await act(async () => { renderer = create(createElement(ArenaScreen)); });
  await act(async () => renderer.root.findByType("ExploreEvents" as never).props.onChoose("walking"));
  expect(mock.dispatch).not.toHaveBeenCalled();
  expect(renderer.root.findByType("FocusSheet" as never).props.open).toBe(true);
  const entry = renderer.root.findByType("EventRegistration" as never);
  expect(entry.props.event).toBe("walking");
  await act(async () => { entry.props.onClaim(); entry.props.onClaim(); });
  expect(mock.dispatch.mock.calls.map(([action]) => action.type)).toEqual(["set-primary", "opt-in"]);
  expect(mock.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ sport: "walking", crewBoard: null, accountId: "alice" }));
  expect(renderer.root.findByType("FocusSheet" as never).props.open).toBe(true);
  await act(async () => entry.props.onView());
  expect(mock.enter).not.toHaveBeenCalled();
  await act(async () => renderer.root.findByType("FocusSheet" as never).props.onClosed());
  expect(mock.enter).toHaveBeenCalledWith("alice", "walking");
});
it("opens queued running on its course with cancellation in the standings sheet", async () => {
  mock.event = "running";
  mock.immersive = true;
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "running" });
  await act(async () => { renderer = create(createElement(ArenaScreen, { persistent: true })); });
  expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
  const cancel = renderer.root.findAllByType("FocusButton" as never).find(node => node.props.label === "Cancel registration");
  expect(cancel).toBeTruthy();
  await act(async () => cancel!.props.onPress());
  const confirm = renderer.root.findAllByType("FocusButton" as never).find(node => node.props.label === "Cancel");
  await act(async () => confirm!.props.onPress());
  expect(mock.dispatch).toHaveBeenCalledWith({ type: "opt-out", sport: "running" });
  expect(mock.close).not.toHaveBeenCalled();
});
it.each(["strength", "walking"] as const)("opens queued %s with waiting details in the field sheet", async sport => {
  mock.event = sport;
  mock.immersive = true;
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport });
  await act(async () => { renderer = create(createElement(ArenaScreen, { persistent: true })); });
  expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
  expect(renderer.root.findAllByType("FocusButton" as never).some(node => node.props.label === "Cancel registration")).toBe(true);
});
it("opens an existing event from Explore without opening registration", async () => {
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "walking" });
  await act(async () => { renderer = create(createElement(ArenaScreen)); });
  await act(async () => renderer.root.findByType("ExploreEvents" as never).props.onChoose("walking"));
  expect(mock.enter).toHaveBeenCalledWith("alice", "walking");
  expect(renderer.root.findByType("FocusSheet" as never).props.open).toBe(false);
  expect(mock.dispatch).not.toHaveBeenCalled();
});

it("keeps queued cancellation off the event home", async () => {
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "walking" });
  await act(async () => { renderer = create(createElement(ArenaScreen)); });
  expect(renderer.root.findAllByType("FocusButton" as never).some(node => node.props.label === "Cancel registration")).toBe(false);
  await act(async () => renderer.root.findByType("EventHome" as never).props.onEnter("alice", "walking"));
  expect(mock.enter).toHaveBeenCalledWith("alice", "walking");
  const globe = renderer.root.findByType("SportingWorld" as never);
  const strengthPin = globe.props.model.pins.find((p: { sport: string }) => p.sport === "strength");
  await act(async () => globe.props.onSelectPin(strengthPin, "tap"));
  expect(renderer.root.findByType("ExploreEvents" as never).props.selectedEventKey).toBe("strength");
});
it("keeps Your Events steady during a map pan and commits when the gesture ends", async () => {
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "walking" });
  await act(async () => { renderer = create(createElement(ArenaScreen)); });
  const globe = renderer.root.findByType("SportingWorld" as never);
  const strengthPin = globe.props.model.pins.find((p: { sport: string }) => p.sport === "strength");
  expect(renderer.root.findByType("ExploreEvents" as never).props.selectedEventKey).not.toBe("strength");
  await act(async () => globe.props.onSelectPin(strengthPin, "auto"));
  expect(renderer.root.findByType("ExploreEvents" as never).props.selectedEventKey).not.toBe("strength");
  await act(async () => globe.props.onMapGestureEnd());
  expect(renderer.root.findByType("ExploreEvents" as never).props.selectedEventKey).toBe("strength");
});
it("opens queued Recovery as a destination and cancels its health registration", async () => {
  mock.event = "sleep";
  mock.immersive = true;
  mock.state = reduceCompete(mock.state!, { type: "opt-in-health", metric: "sleep" });
  await act(async () => { renderer = create(createElement(ArenaScreen, { persistent: true })); });
  expect(mock.close).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
  const cancel = renderer.root.findAllByType("FocusButton" as never).find(node => node.props.label === "Cancel registration");
  await act(async () => cancel!.props.onPress());
  const confirm = renderer.root.findAllByType("FocusButton" as never).find(node => node.props.label === "Cancel");
  await act(async () => confirm!.props.onPress());
  expect(mock.dispatch).toHaveBeenCalledWith({ type: "opt-out-health", metric: "sleep" });
  expect(mock.close).not.toHaveBeenCalled();
});
it("keeps the waiting-for-field destination open after the start without cancellation", async () => {
  mock.event = "running";
  mock.immersive = true;
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "running" });
  mock.state.enrollments[0]!.waveStart = "2026-11-08T11:00:00Z";
  mock.state.enrollments[0]!.awaitingField = true;
  await act(async () => { renderer = create(createElement(ArenaScreen, { persistent: true })); });
  expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
  expect(renderer.root.findAllByType("FocusButton" as never).some(node => node.props.label === "Cancel registration")).toBe(false);
  expect(mock.close).not.toHaveBeenCalled();
});

it("keeps the home background unchanged while a claimed registration panel remains open", async () => {
  const background = mock.state;
  await act(async () => { renderer = create(createElement(ArenaScreen)); });
  await act(async () => renderer.root.findByType("ExploreEvents" as never).props.onChoose("walking"));
  mock.state = reduceCompete(mock.state!, { type: "opt-in", sport: "walking" });
  await act(async () => renderer.update(createElement(ArenaScreen)));
  expect(renderer.root.findByType("EventHome" as never).props.state).toBe(background);
  await act(async () => renderer.root.findByType("FocusSheet" as never).props.onClosed());
  expect(renderer.root.findByType("EventHome" as never).props.state).toBe(mock.state);
});
