vi.mock("../ui/arena-3d", () => ({ Arena3D: "Arena3D" }));
vi.mock("react-native-reanimated", () => ({ default: { View: "AnimatedRow" }, LinearTransition: { duration: () => ({}) } }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));
import { ReplayTimeline } from "./replay-timeline";
import { FieldOverlayView } from "../ui/field-overlay-motion";
import { CompetitionTimelineProvider, CompetitionTimelineControls } from "./competition-timeline-context";
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: null, offlineMode: true }) }));
const experimentsState = vi.hoisted(() => ({ enrolled: false }));
vi.mock("../lib/use-experiments", () => ({
  useExperiments: () => ({
    enrolled: experimentsState.enrolled,
    saving: false,
    setExperimentsEnrolled: vi.fn(),
    mapbox3dAvatars: experimentsState.enrolled,
    flagKey: "mapbox_3d_avatars",
  }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => {}) } }));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "" } }));
vi.mock("../lib/api", () => ({ requestApi: vi.fn() }));
const blocksState = vi.hoisted(() => ({ rows: [] as { id: string }[] }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: blocksState.rows, ready: true, setBlocked: vi.fn() }) }));
vi.mock("./athlete-profile-sheet", () => ({ AthleteProfileSheet: "AthleteProfileSheet" }));
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { competePeriodWindow, competeNow, defaultFieldAppearance, freshState, reduceCompete, DEMO_RACE_COURSE } from "@fitness-battle/shared";
const mocks = vi.hoisted(() => ({ fly: vi.fn(), path: "/arena", appState: null as null | ((status: string) => void) }));
const roster = vi.hoisted(() => ({ withPeers: false }));
vi.mock("@fitness-battle/shared", async importOriginal => {
  const shared = await importOriginal<typeof import("@fitness-battle/shared")>();
  return {
    ...shared,
    buildArenaModel: (...args: Parameters<typeof shared.buildArenaModel>) => {
      const arena = shared.buildArenaModel(...args);
      if (!roster.withPeers) return arena;
      return { ...arena, lanes: [
        ...arena.lanes,
        { id: "priya", name: "Priya", you: false, ghost: false, values: [1, 1, 1] },
        { id: "noah", name: "Noah", you: false, ghost: false, values: [2, 2, 2] },
      ] };
    },
  };
});
vi.mock("expo-router", () => ({ usePathname: () => mocks.path }));
vi.mock("react-native", () => ({useColorScheme: () => "light",
  Platform: { OS: "ios" }, Modal: "Modal", PanResponder: { create: () => ({ panHandlers: {} }) },
  Animated: { View: "View", Value: class { constructor(public value: number) {} setValue(next: number) { this.value = next; } interpolate(config: unknown) { return config; } }, timing: () => ({ start() {}, stop() {} }), createAnimatedComponent: () => "AnimatedGroup" },
  Easing: { out: (fn: unknown) => fn, cubic: (x: number) => x }, Pressable: "Pressable", ScrollView: "ScrollView", Switch: "Switch", Text: "Text", View: "View",
  StyleSheet: { create: (v: unknown) => v },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  AppState: { addEventListener: (_name: string, fn: (status: string) => void) => { mocks.appState = fn; return { remove() { mocks.appState = null; } }; } },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", G: "SvgG", Circle: "Circle", Line: "Line", Path: "Path", Rect: "Rect" }));
vi.mock("./queued-field", () => ({ QueuedField: "QueuedField" }));
vi.mock("./geographic-course", () => ({ GeographicCourse: "GeographicCourse" }));
vi.mock("./use-competition-course", () => ({ useCompetitionCourse: () => ({ course: DEMO_RACE_COURSE, error: "", retry() {} }) }));
vi.mock("../ui/field-view-switcher", () => ({
  FieldViewSwitcher: ({ value, onChange }: { value: string; onChange: (v: string) => void }) =>
    createElement("FieldViewSwitcher", { value, onChange }),
}));
vi.mock("../ui/field-ground-switcher", () => ({ FieldGroundSwitcher: "FieldGroundSwitcher" }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));
vi.mock("../ui/rank-symbol", () => ({ RankAvatar: "RankAvatar", RankSymbol: "RankSymbol" }));
vi.mock("../ui/section", () => ({ AppText: "AppText", textStyle: () => ({}) }));
vi.mock("../ui/rank-badge", () => ({ RankBadge: "RankBadge" }));
vi.mock("../ui/use-field-flight", () => ({ useFieldFlight: () => ({ cancel() {}, fly: mocks.fly }) }));
vi.mock("../ui/lane-track", () => ({ LaneTrack: "LaneTrack" }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/polished-racer", () => ({ PolishedRacer: "PolishedRacer" }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
const stableSetAppearance = vi.hoisted(() => vi.fn());
vi.mock("../ui/field-course", () => ({ FieldOverview: "FieldOverview", useFieldAppearance: () => [defaultFieldAppearance, stableSetAppearance] }));
vi.mock("../ui/focus", () => ((()=>{const mock={ f: {} };return {...mock,useFocusStyles:()=>("f" in mock ? mock.f : {})};})()));
vi.mock("../lib/haptics", () => ({ playCue() {} }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state: fieldState, accountKey: "test" }) }));
const fieldState = reduceCompete(freshState(new Date("2026-10-26T18:00:00Z")), { type: "opt-in", sport: "running", now: "2026-10-26T09:00:00Z" });
fieldState.activities = [{ id: "counted-run", sport: "running", startedAt: "2026-10-26T16:00:00Z", distanceM: 1000, movingSec: 300, avgHr: null, verified: true, source: "strava" }];
import { CompetitionField, forgetFieldViews } from "./competition-field";
let renderer: ReactTestRenderer;
const field = () => renderer.root.findByType("LaneTrack" as never);
const scene = () => renderer.root.findAllByType("View" as never).find(node => node.props.onTouchStart && node.props.onTouchEnd)!;
const root = () => renderer.root.findAllByType("View" as never).find(node => node.props.onTouchStartCapture)!;
const button = (label: string) => renderer.root.findAllByType("Pressable" as never).find(node => node.props.accessibilityLabel === label)!;
const touch = (x = 10) => ({ nativeEvent: { pageX: x, pageY: 20, touches: [{}] } });
beforeEach(async () => {
  forgetFieldViews();
  blocksState.rows = [];
  roster.withPeers = false;
  experimentsState.enrolled = false;
  mocks.path = "/arena";
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-26T18:00:00Z")); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); mocks.fly.mockClear();
  await act(async () => { renderer = create(createElement(CompetitionField, { sport: "running", track: "verified" })); });
  expect(renderer.root.findAllByType("FieldViewSwitcher" as never)[0].props.value).toBe("4d");
  await act(async () => renderer.root.findAllByType("FieldViewSwitcher" as never)[0].props.onChange("2d"));
  await act(async () => field().props.onExpand());
});
afterEach(async () => { await act(async () => renderer.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
it("omits redundant floating live standings panel in immersive field while standings use the sheet", async () => {
  const onDetails = vi.fn();
  const onOptionsChange = vi.fn();
  await act(async () => renderer.update(createElement(CompetitionField, { sport: "running", track: "verified", persistent: true, backgroundMode: true, onDetails, onOptionsChange })));
  expect(renderer.root.findAllByType("IconButton" as never).filter(node => node.props.label === "Back to events")).toHaveLength(1);
  expect(renderer.root.findAll(node => node.props.label === "live standings")).toHaveLength(0);
  expect(renderer.root.findAll(node => node.props.label === "athlete panel")).toHaveLength(0);
  expect(renderer.root.findAllByType("Pressable" as never).some(node => node.props.accessibilityLabel === "Expand standings")).toBe(false);
  expect(field().props.fullscreen).toBe(true);
  await act(async () => { root().props.onTouchStartCapture(); scene().props.onTouchStart(touch()); vi.advanceTimersByTime(450); });
  const hiddenOverlays = renderer.root.findAllByType(FieldOverlayView).filter(node => node.props.hidden);
  // Long press hides back button and distance rail (and published options wrap uses hidden=true), while leaving header visible outside FieldOverlayView.
  expect(hiddenOverlays.length).toBeGreaterThanOrEqual(2);
  const header = renderer.root.findByProps({ accessibilityRole: "header" });
  expect(hiddenOverlays.some(overlay => overlay.findAllByProps({ accessibilityRole: "header" }).includes(header))).toBe(false);
  expect(onOptionsChange.mock.calls.at(-1)?.[0]?.props?.hidden).toBe(true);
});
it("restores HUD and consumes a held athlete release without blocking the next gesture", async () => {
  await act(async () => { root().props.onTouchStartCapture(); scene().props.onTouchStart(touch()); vi.advanceTimersByTime(450); });
  expect(field().props.overlaysHidden).toBe(true);
  await act(async () => scene().props.onTouchEnd());
  expect(field().props.overlaysHidden).toBe(false);
  vi.advanceTimersByTime(500);
  await act(async () => field().props.onSelect(field().props.lanes[0]));
  expect(mocks.fly).not.toHaveBeenCalled();
  await act(async () => { root().props.onTouchStartCapture(); scene().props.onTouchStart(touch()); scene().props.onTouchEnd(); });
  await act(async () => field().props.onSelect(field().props.lanes[0]));
  expect(mocks.fly).toHaveBeenCalledTimes(1);
});
it("cancels a pending hold for small drags and app backgrounding", async () => {
  await act(async () => { scene().props.onTouchStart(touch()); scene().props.onTouchMove(touch(14)); vi.advanceTimersByTime(500); });
  expect(field().props.overlaysHidden).toBe(false);
  await act(async () => { scene().props.onTouchStart(touch()); vi.advanceTimersByTime(450); });
  expect(field().props.overlaysHidden).toBe(true);
  await act(async () => mocks.appState?.("inactive"));
  expect(field().props.overlaysHidden).toBe(false);
});
it("isolates timeline touches from scene holds", async () => {
  expect(button("Zoom in")).toBeUndefined();
  const replay = renderer.root.findAllByType("View" as never).find(node => node.props.onTouchStart && !node.props.onTouchEnd)!;
  const stopPropagation = vi.fn();
  replay.props.onTouchStart({ stopPropagation });
  expect(stopPropagation).toHaveBeenCalledTimes(1);
});

it("keeps 4D inside the fullscreen host without redundant floating standings panel", async () => {
  const switchTo = async (mode: string) => act(async () => {
    const switcher = renderer.root.findAllByType("FieldViewSwitcher" as never)[0];
    switcher.props.onChange(mode.toLowerCase());
  });
  await switchTo("4D");
  const map = () => renderer.root.findByType("GeographicCourse" as never);
  const course = DEMO_RACE_COURSE;
  expect(map().props.course).toBe(course);
  expect(map().props.onCourseChange).toBeUndefined();
  expect(renderer.root.findAllByType("LaneTrack" as never)).toHaveLength(0);
  await act(async () => map().props.onSelect(map().props.lanes.find((lane: { you?: boolean }) => lane.you).id));
  expect(map().props.distanceTarget).toBeNull();
  expect(renderer.root.findAllByType("Modal" as never)).toHaveLength(1);
  expect(renderer.root.findAll(node => node.props.label === "live standings")).toHaveLength(0);
  const peer = map().props.lanes.find((lane: { you: boolean }) => !lane.you);
  if (peer) {
    await act(async () => map().props.onSelect(peer.id));
    expect(map().props.selectedId).toBe(peer.id);
    expect(map().props.distanceTarget).toBeNull();
  }
  expect(mocks.fly).not.toHaveBeenCalled();
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Competition timeline" }).length).toBeGreaterThan(0);
  await act(async () => { root().props.onTouchStartCapture(); scene().props.onTouchStart(touch()); vi.advanceTimersByTime(450); });
  expect(map().props.overlaysHidden).toBe(true);
  await act(async () => scene().props.onTouchEnd());
  await switchTo("2D");
  expect(renderer.root.findAllByType("GeographicCourse" as never)).toHaveLength(0);
  expect(renderer.root.findAllByType("LaneTrack" as never)).toHaveLength(1);
  await switchTo("4D");
  expect(map().props.course).toBe(course);
});

it("keeps the inline race overview in 2D below the lanes", async () => {
  const close = renderer.root.findAllByType("IconButton" as never).find(node => node.props.label === "Close full screen field")!;
  await act(async () => close.props.onPress());
  const overview = () => renderer.root.findByType("FieldOverview" as never);
  expect(overview()).toBeDefined();
  await act(async () => overview().props.onNavigate(5));
  expect(field().props.view.center).toBe(5);
});
it("focuses an athlete when selected on the scene without opening their profile", async () => {
  const lane = field().props.lanes[0];
  expect(lane).toBeDefined();
  await act(async () => field().props.onSelect(lane));
  const sheet = renderer.root.findByType("AthleteProfileSheet" as never);
  expect(sheet.props.athlete).toBeNull();
  expect(field().props.lanes.length).toBeGreaterThan(0);
});

it("expands the whole 3D preview and only exposes course options in full screen", async () => {
  const map = () => renderer.root.findByType("GeographicCourse" as never);
  const choose = async (value: string) => act(async () => renderer.root.findAllByType("FieldViewSwitcher" as never)[0].props.onChange(value));
  await choose("4d");
  const close = renderer.root.findAllByType("IconButton" as never).find(node => node.props.label === "Close full screen field")!;
  await act(async () => close.props.onPress());
  expect(map().props.optionsTop).toBeNull();
  expect(map().parent!.props.pointerEvents).toBe("none");
  expect(renderer.root.findAllByType("IconButton" as never).some(node => node.props.icon === "expand")).toBe(false);
  expect(renderer.root.findAllByType("Text" as never).some(node => node.props.children === "Tap to open full screen")).toBe(true);
  await act(async () => button("Open 3D course in full screen").props.onPress());
  expect(map().parent!.props.pointerEvents).toBe("auto");
  expect(map().props.optionsTop).toBe(50);
  expect(button("Open 3D course in full screen")).toBeUndefined();
});


it("retains the fullscreen scene across tab blur and exits without collapsing it", async () => {
  await act(async () => renderer.unmount());
  const onExit = vi.fn();
  const onDetails = vi.fn();
  const props = { sport: "running" as const, track: "verified" as const, persistent: true, onExit, onDetails };
  await act(async () => { renderer = create(createElement(CompetitionField, props)); });
  const map = renderer.root.findByType("GeographicCourse" as never);
  expect(map.props.cardSessionKey).toBe(true);
  expect(renderer.root.findAll(node => /^.+, place \d+,/.test(node.props.accessibilityLabel ?? ""))).toHaveLength(0);
  const details = renderer.root.findAllByType("Pressable" as never).find(node => node.props.accessibilityLabel === "Events & standings")!;
  await act(async () => details.props.onPress());
  expect(onDetails).toHaveBeenCalledOnce();
  expect(renderer.root.findAllByType("Modal" as never)).toHaveLength(0);
  mocks.path = "/today";
  await act(async () => renderer.update(createElement(CompetitionField, props)));
  expect(renderer.root.findByType("GeographicCourse" as never)).toBe(map);
  expect(map.props.cardSessionKey).toBe(true);
  mocks.path = "/arena";
  await act(async () => renderer.update(createElement(CompetitionField, props)));
  const exit = renderer.root.findAllByType("IconButton" as never).find(node => node.props.label === "Close full screen field")!;
  await act(async () => exit.props.onPress());
  expect(onExit).toHaveBeenCalledOnce();
  expect(renderer.root.findByType("GeographicCourse" as never)).toBe(map);
});

it("scrubs the current field and preserves its cursor across dimensions and fullscreen", async () => {
  const liveValues = field().props.lanes.filter((lane: { ghost?: boolean }) => !lane.ghost).map((lane: { values: number[] }) => lane.values[2]);
  const timeline = () => renderer.root.findAllByProps({ accessibilityLabel: "Competition timeline" })[0];
  expect(timeline().props.accessibilityValue.max).toBeGreaterThan(0);
  await act(async () => timeline().props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } }));
  const at = timeline().props.accessibilityValue.now;
  expect(at).toBeLessThan(timeline().props.accessibilityValue.max);
  await act(async () => renderer.root.findAllByType("FieldViewSwitcher" as never)[0].props.onChange("4d"));
  expect(timeline().props.accessibilityValue.now).toBe(at);
  await act(async () => renderer.root.findByType("IconButton" as never).props.onPress());
  expect(timeline().props.accessibilityValue.now).toBe(at);
  await act(async () => button("Latest").props.onPress());
  const map = renderer.root.findByType("GeographicCourse" as never);
  expect(map.props.lanes.map((lane: { value: number }) => lane.value)).toEqual(liveValues);
});

it("leaves the redesigned immersive sheet free of the legacy timeline", async () => {
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(createElement(CompetitionField, { sport: "running", track: "verified", persistent: true, backgroundMode: true })); });
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Competition timeline" })).toHaveLength(0);
});

it("shares historical positions between the retained map and standings and bounds the vertical course rail", async () => {
  await act(async () => renderer.unmount());
  const period = competePeriodWindow(fieldState, competeNow(fieldState), "running");
  await act(async () => { renderer = create(createElement(CompetitionTimelineProvider, {
    state: fieldState, selection: { sport: "running", track: "verified", periodStart: period.startsAt.toISOString(), periodEnd: period.endsAt.toISOString() }, enabled: true, active: true,
    children: createElement("View", null,
      createElement(CompetitionField, { sport: "running", track: "verified", persistent: true, backgroundMode: true }),
      createElement(CompetitionTimelineControls),
      createElement(CompetitionField, { sport: "running", track: "verified", standingsOnly: true })),
  })); });
  const timeline = () => renderer.root.findAllByProps({ accessibilityLabel: "Competition timeline" })[0];
  expect(timeline().props.accessibilityValue.max).toBeGreaterThan(0);
  const scrubber = () => renderer.root.findByType(ReplayTimeline);
  await act(async () => scrubber().props.onSeek(0));
  const map = renderer.root.findByType("GeographicCourse" as never);
  expect(map.props.lanes.every((lane: { value: number }) => lane.value === 0)).toBe(true);
  const railMax = () => renderer.root.findByProps({ accessibilityLabel: "Course position" }).props.accessibilityValue.max;
  expect(railMax()).toBeGreaterThan(0);
  const rows = renderer.root.findAllByType("Pressable" as never).filter(node => /^.+, place \d+,/.test(node.props.accessibilityLabel ?? ""));
  expect(rows[0].props.accessibilityLabel).toContain("0.00");
  const midRunMinutes = scrubber().props.count / 2;
  await act(async () => scrubber().props.onSeek(midRunMinutes));
  const historicalValues = map.props.lanes.map((lane: { value: number }) => lane.value);
  const historicalStandings = rows[0].props.accessibilityLabel;
  expect(historicalValues.some((value: number) => value > 0)).toBe(true);
  expect(map.props.lightPresetOverride).toBe("day");
  expect(map.props.skipDeadspots).toBe(true);
  const rail = () => renderer.root.findByProps({ accessibilityLabel: "Course position" });
  expect(rail().props.accessibilityValue.max).toBe(railMax());

  const selectedTime = scrubber().props.cursor;
  await act(async () => rail().props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } }));
  expect(map.props.distanceTarget.value).toBeLessThan(rail().props.accessibilityValue.max);
  expect(map.props.mapFollowing).toBe(false);
  expect(scrubber().props.cursor).toBe(selectedTime);
  expect(map.props.lanes.map((lane: { value: number }) => lane.value)).toEqual(historicalValues);
  expect(rows[0].props.accessibilityLabel).toBe(historicalStandings);

  await act(async () => scrubber().props.onSeek(scrubber().props.count));
  const extentMax = rail().props.accessibilityValue.max;
  expect(extentMax).toBeGreaterThanOrEqual(Math.max(...map.props.lanes.map((lane: { value: number }) => lane.value)));
  expect(map.props.lanes.some((lane: { value: number }, index: number) => lane.value > historicalValues[index])).toBe(true);
  await act(async () => scrubber().props.onSeek(midRunMinutes));
  expect(rail().props.accessibilityValue.max).toBe(extentMax);
});

it("keeps the new vertical chrome and clears map controls when switching to lanes without redundant 3D toggles", async () => {
  const onOptionsChange = vi.fn();
  await act(async () => renderer.update(createElement(CompetitionField, {
    sport: "running", track: "verified", persistent: true, backgroundMode: true, onOptionsChange,
  })));
  const slots = () => onOptionsChange.mock.calls.filter(([value]) => value).at(-1)![0].props.slots;
  await act(async () => slots().view.props.onChange("4d"));
  const map = renderer.root.findByType("GeographicCourse" as never);
  expect(map.props.onChoose2D).toBeUndefined();
  await act(async () => map.props.onMapChromeChange({
    options: createElement("MapOptions"), follow: createElement("FollowChip"),
  }));
  expect(slots().view.props.event).toBe("running");
  expect(slots().options.type).toBe("MapOptions");
  expect(slots().follow.type).toBe("FollowChip");
  await act(async () => slots().view.props.onChange("2d"));
  expect(slots().options).toBeNull();
  expect(slots().ground.type).toBe("FieldGroundSwitcher");
  expect(slots().follow).toBeNull();
  expect(field()).toBeDefined();
});


it("keeps a newer map selection after the standings request and hidden roster are refreshed", async () => {
  const props = { sport: "running" as const, track: "verified" as const, persistent: true, onOptionsChange: vi.fn() };
  const map = () => renderer.root.findByType("GeographicCourse" as never);
  roster.withPeers = true;
  await act(async () => { renderer.unmount(); renderer = create(createElement(CompetitionField, props)); });
  const selection = { id: "priya", request: 1 };
  await act(async () => renderer.update(createElement(CompetitionField, { ...props, externalAthleteFocus: selection })));
  expect(map().props.selectedId).toBe("priya");

  await act(async () => map().props.onFollowChipPress());
  await act(async () => map().props.onSelect("noah"));
  expect(map().props.selectedId).toBe("noah");
  expect(map().props.mapFollowing).toBe(true);

  blocksState.rows = [{ id: "unrelated-athlete" }];
  await act(async () => renderer.update(createElement(CompetitionField, { ...props, externalAthleteFocus: { ...selection } })));
  expect(map().props.selectedId).toBe("noah");
  expect(map().props.mapFollowing).toBe(true);

  await act(async () => map().props.onFollowChipPress());
  const chooseView = (view: string) => {
    const slots = props.onOptionsChange.mock.calls.filter(([value]) => value).at(-1)![0].props.slots;
    slots.view.props.onChange(view);
  };
  await act(async () => chooseView("2d"));
  await act(async () => chooseView("4d"));
  expect(map().props.selectedId).toBe("noah");
  expect(map().props.mapFollowing).toBe(false);

  await act(async () => map().props.onFollowChipPress());
  expect(map().props.selectedId).toBe("noah");
  expect(map().props.mapFollowing).toBe(true);
});

it("shades only the selected standings athlete", async () => {
  roster.withPeers = true;
  const draw = (standingsSelectedId: string) => createElement(CompetitionField, {
    sport: "running", track: "verified", standingsOnly: true, standingsSelectedId,
  });
  await act(async () => { renderer.unmount(); renderer = create(draw("priya")); });
  const rows = () => renderer.root.findAllByType("Pressable" as never).filter(node =>
    node.props.accessibilityLabel?.includes(", place "));
  expect(rows().filter(node => node.props.accessibilityState?.selected).map(node => node.props.accessibilityLabel)).toEqual([expect.stringMatching(/^Priya,/)]);

  await act(async () => renderer.update(draw("noah")));
  expect(rows().filter(node => node.props.accessibilityState?.selected).map(node => node.props.accessibilityLabel)).toEqual([expect.stringMatching(/^Noah,/)]);
});

it("enables 5d (UI 4D) hybrid GeographicCourse when enrolled while keeping 4d and 2d untouched", async () => {
  experimentsState.enrolled = true;
  await act(async () => { renderer.unmount(); renderer = create(createElement(CompetitionField, { sport: "running", track: "verified" })); });
  const switcher = () => renderer.root.findAllByType("FieldViewSwitcher" as never)[0];
  expect(switcher().props.value).toBe("4d");
  expect(renderer.root.findByType("GeographicCourse" as never).props.stylizedHybrid).toBe(false);

  await act(async () => switcher().props.onChange("5d"));
  expect(switcher().props.value).toBe("5d");
  expect(renderer.root.findByType("GeographicCourse" as never).props.stylizedHybrid).toBe(true);

  await act(async () => switcher().props.onChange("2d"));
  expect(renderer.root.findAllByType("LaneTrack" as never)).toHaveLength(1);
});
