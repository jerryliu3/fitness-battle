vi.mock("./course-liquid-surge", () => ({
  CourseLiquidAvatar: "CourseLiquidAvatar",
  CourseLiquidRoute: "CourseLiquidRoute",
  courseLiquidTrimDistances: (course: { coordinates: unknown[] }) =>
    course.coordinates.map((_, i, all) => (all.length > 1 ? i / (all.length - 1) : 0)),
  courseTrimAtPosition: (course: { length: number }, _trim: number[], position: { metres: number }) =>
    Math.max(0, Math.min(1, position.metres / course.length)),
}));
vi.mock("./user-avatar", () => ({ UserAvatar: "UserAvatar" }));
vi.mock("./map-attribution", () => ({ MapAttribution: "MapAttribution" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("./app-icon", () => ({ AppIcon: "AppIcon" }));
const activity = vi.hoisted(() => ({ active: true }));
vi.mock("./use-scene-active", () => ({ useSceneActive: () => activity.active }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: "camera-test" } }) }));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn(), playPattern: vi.fn(() => vi.fn()) }));
import { cloneElement, createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { courseForwardHeading, coursePortraitRadius, createRaceCourse, RACE_START_CHECKER_HALF_ACROSS_METRES, RACE_START_LINEUP_HALF_WIDTH_METRES, raceCoursePosition, raceCourseRacerPosition, raceCourseScene, raceEffortMetres } from "@fitness-battle/shared";
const calls = vi.hoisted(() => ({ setCamera: vi.fn(), os: "ios" }));
vi.mock("react-native", () => ({
  Animated: {
    Value: class { constructor(public value = 0) {} setValue(v: number) { this.value = v; } interpolate() { return 1; } },
    timing: () => ({ start() {}, stop() {} }),
    View: "AnimatedView",
  },
  Easing: { out: () => (t: number) => t, cubic: (t: number) => t },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  useColorScheme: () => "light",
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Switch: "Switch",
  Platform: { get OS() { return calls.os; } },
  Modal: ({ visible, ...props }: { visible: boolean }) => visible ? createElement("Modal", { visible, ...props }) : null,
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
vi.mock("./athlete-node", async importOriginal => ({ ...await importOriginal<typeof import("./athlete-node")>(), AthleteNode: "AthleteNode" }));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  G: "G",
  Line: "Line",
  Path: "Path",
  Rect: "Rect",
  Circle: "Circle",
  Text: "SvgText",
}));
vi.mock("./field-overlay-motion", () => ({ FieldOverlayView: "FieldOverlayView" }));
vi.mock("./section", () => ({ AppText: "AppText", textStyle: () => ({}) }));
vi.mock("./use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", Text: "AnimatedText" },
  interpolateColor: (_v: number, _i: number[], o: string[]) => o[0]!,
  useAnimatedStyle: () => ({}),
}));
vi.mock("../lib/env", () => ({ mobileEnv: { mapboxAccessToken: "public-test-token" } }));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: {
    Native: () => ({ enabled: () => ({}) }),
    Simultaneous: (_native: unknown, pan: unknown) => pan,
    Pan: () => {
      const pan = {
        minDistance: () => pan, maxPointers: () => pan, cancelsTouchesInView: () => pan,
        runOnJS: () => pan, enabled: () => pan, onTouchesDown: () => pan, onStart: (start: () => void) => ({ start }),
      };
      return pan;
    },
  },
}));
vi.mock("@rnmapbox/maps", () => ({ default: { setAccessToken: vi.fn() }, MapView: "Map", Camera: "Camera", StyleImport: "StyleImport", ShapeSource: "ShapeSource", LineLayer: "Line", FillLayer: "Fill", SymbolLayer: "Symbol", CircleLayer: "Circle", MarkerView: "MarkerView", CameraGestureObserver: "Observer", RasterDemSource: "RasterDemSource", Terrain: "Terrain", VectorSource: "VectorSource", FillExtrusionLayer: "FillExtrusionLayer", Images: "Images", Image: "MapImage", Models: "Models", ModelLayer: "ModelLayer" }));
vi.mock("./hybrid-facade-images", () => ({ HYBRID_FACADE_IMAGES: { home0: 1 }, HYBRID_STATIC_SPRITE_COUNTS: { homes: 4, towers: 3 } }));
vi.mock("./hybrid-racer-models", () => ({
  HYBRID_RACER_PRESET_COUNT: 4,
  defaultRacerMeshKeyForIndex: (i: number) => `racer${i % 4}`,
  resolveRacerMeshUris: (keys: Iterable<string>) =>
    Object.fromEntries([...keys].map((k) => [k, `file:///bundle/${k}.rmesh`])),
}));
vi.mock("../lib/racer-glb-cache", () => ({ getCustomRacerGlbUri: () => null, getCustomRacerGlbUris: () => null, subscribeCustomRacerModels: () => () => {} }));
import CourseMap from "./course-map";
let renderer: ReactTestRenderer;
type TestFrame = (time: number) => void;
const scheduledFrames = new Map<number, TestFrame>();
let frameId = 0, frameTime = 0;
beforeEach(() => {
  scheduledFrames.clear(); frameId = 0; frameTime = 0;
  vi.spyOn(Date, "now").mockImplementation(() => frameTime);
  vi.spyOn(performance, "now").mockImplementation(() => frameTime);
  vi.stubGlobal("requestAnimationFrame", (callback: TestFrame) => { scheduledFrames.set(++frameId, callback); return frameId; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => scheduledFrames.delete(id));
});
async function finishCameraTravel() {
  await act(async () => { for (let frame = 0; scheduledFrames.size && frame < 500; frame++) { frameTime += 16; const pending = [...scheduledFrames]; scheduledFrames.clear(); for (const [, callback] of pending) callback(frameTime); } });
}

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  calls.os = "ios";
  activity.active = true;
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("delegates native camera frames, pauses following on gestures, and flies from the observed position", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("City", [[0, 0], [.02, 0]]);
  const props = { course, optionsTop: 110, onReplay: vi.fn(), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }, { id: "peer", name: "Peer", initials: "P", value: 1 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  expect(renderer.root.findAllByType("ShapeSource" as never).some(node => node.props.id === "course")).toBe(false);
  calls.setCamera.mockClear();
  const map = renderer.root.findByType("Map" as never);
  expect(renderer.root.findByType("StyleImport" as never).props).toMatchObject({ id: "basemap", existing: true, config: { lightPreset: expect.stringMatching(/^(dawn|day|dusk|night)$/) } });
  expect(map.props.scaleBarEnabled).toBe(true);
  expect(map.props.scaleBarPosition).toEqual({ bottom: 10, left: 194 });
  await act(async () => { map.props.onTouchStart(); renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [.005, 0], zoom: 15, pitch: 30, heading: 20, isUserInteraction: true } } }); });
  expect(calls.setCamera).not.toHaveBeenCalled();
  calls.setCamera.mockClear();
  const updated = { ...props, lanes: props.lanes.map(lane => ({ ...lane, value: lane.value + .1 })) };
  await act(async () => renderer.update(createElement(CourseMap, updated)));
  expect(calls.setCamera).not.toHaveBeenCalled();
  const trails = renderer.root.findAllByType("ShapeSource" as never).find(node => node.props.id === "completed")!.props.shape;
  await act(async () => renderer.update(createElement(CourseMap, { ...updated, selectedId: "peer", focusRequest: 1 })));
  const flight = calls.setCamera.mock.lastCall![0];
  expect(flight.animationDuration).toBeGreaterThan(500);
  const peerCoordinate = raceCoursePosition(course, raceEffortMetres(1.1, "km")!).coordinate;
  expect(flight.centerCoordinate).toEqual(peerCoordinate);
  expect(flight.zoomLevel).toBe(15);
  expect(flight.centerCoordinate[0]).toBeGreaterThan(.005);
  expect(renderer.root.findAllByType("Map" as never)).toHaveLength(1);
  expect(renderer.root.findAllByType("ShapeSource" as never).find(node => node.props.id === "completed")!.props.shape.features).toHaveLength(1);
  expect(renderer.root.findByType("Camera" as never).props.maxZoomLevel).toBe(22);
  const button = (label: string) => renderer.root.findAllByType("Pressable" as never).find(node => node.props.accessibilityLabel === label);
  expect(button("See overview")).toBeUndefined();
  await act(async () => button("Course options")!.props.onPress());
  const toggle = (label: string) => renderer.root.findAllByType("Switch" as never).find(node => node.props.accessibilityLabel === label)!;
  expect(button("View replay")).toBeUndefined();
  expect(button("See overview")).toBeDefined();
  expect(["Following", "Recenter", "Zoom in", "Zoom out", "2D map"].every(label => !button(label))).toBe(true);
  expect(toggle("Perspective view").props.value).toBe(true);
  expect(toggle("Shared lane").props.value).toBe(true);
  await act(async () => toggle("Shared lane").props.onValueChange(false));
  expect(toggle("Shared lane").props.value).toBe(false);
  expect(button("See overview")).toBeDefined();
  expect(renderer.root.findAllByType("ShapeSource" as never).some(node => node.props.id === "athletes")).toBe(false);
  expect(renderer.root.findAllByType("AthletePennant" as never)).toHaveLength(0);
  expect(renderer.root.findAllByType("AthleteNode" as never)).toHaveLength(2);
  await act(async () => toggle("Shared lane").props.onValueChange(true));
  await act(async () => toggle("Perspective view").props.onValueChange(false));
  expect(toggle("Perspective view").props.value).toBe(false);
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({ centerCoordinate: peerCoordinate, pitch: 0 });
  await act(async () => button("See overview")!.props.onPress());
  expect(button("See overview")).toBeUndefined();
  expect(calls.setCamera.mock.lastCall![0].bounds.ne[0]).toBeLessThan(.02);
  await act(async () => button("Focus You, 2nd · 0.6 km")!.props.onPress());
  expect(props.onSelect).toHaveBeenCalledWith("you");
  const cards = renderer.root.findAllByType("MarkerView" as never);
  expect(cards).toHaveLength(2);
  expect(cards.every(card => card.props.allowOverlap && card.props.allowZElevate === false)).toBe(true);
  const labels = renderer.root.findAllByType("AthleteNode" as never);
  expect(labels.map(label => label.props.detail)).toEqual(["2nd · 0.6 km", "1st · 1.1 km"]);

});

it.each(["km", "mi"])("seeks %s overview targets without changing map pose or athlete selection", async unit => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Corner", [[0, 0], [.01, 0], [.01, .01]]);
  const value = course.length * 1.25 / (unit === "mi" ? 1609.344 : 1000);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 4 }], unit, selectedId: "you", focusRequest: 0, onSelect: vi.fn(), followAthlete: false, distanceTarget: { value, request: 1 } };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [.005, 0], zoom: 15, pitch: 30, heading: 20, isUserInteraction: true } } }));
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  const target = raceCoursePosition(course, raceEffortMetres(value, unit)!).coordinate;
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({ centerCoordinate: target, zoomLevel: 15, pitch: 85, animationDuration: 0 });
  calls.setCamera.mockClear();
  const repeated = { ...props, distanceTarget: { value, request: 2 } };
  await act(async () => renderer.update(createElement(CourseMap, repeated)));
  expect(calls.setCamera.mock.lastCall![0].centerCoordinate).toEqual(target);
  calls.setCamera.mockClear();
  await act(async () => renderer.update(createElement(CourseMap, { ...repeated, lanes: [{ ...props.lanes[0], value: 5 }] })));
  expect(calls.setCamera).not.toHaveBeenCalled();
  const progressed = [{ ...props.lanes[0], value: 5 }];
  calls.setCamera.mockClear();
  await act(async () => renderer.update(createElement(CourseMap, { ...repeated, followAthlete: true, lanes: progressed, distanceTarget: null, focusRequest: 1 })));
  expect(calls.setCamera).toHaveBeenCalled();
  expect(props.onSelect).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType("Map" as never)).toHaveLength(1);
});
it("hides a blocked racer without changing the other racer's position or place", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("City", [[0, 0], [.02, 0]]);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }, { id: "peer", name: "Peer", initials: "P", value: 1 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props)); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  expect(renderer.root.findAllByType("ScrollView" as never)).toHaveLength(0);
  expect(renderer.root.findAllByType("Pressable" as never).some(node => node.props.accessibilityLabel === "Course options")).toBe(true);
  expect(renderer.root.findByType("Map" as never).props.zoomEnabled).toBe(true);
  expect(renderer.root.findByType("Map" as never).props.accessibilityLabel).not.toContain(course.name);
  const markerCoord = (id: string) => {
    const nodes = renderer.root.findAllByType("AthleteNode" as never);
    const index = nodes.findIndex(node => node.props.lane.id === id);
    return renderer.root.findAllByType("MarkerView" as never)[index]!.props.coordinate;
  };
  const yourCoord = markerCoord("you");
  await act(async () => renderer.update(createElement(CourseMap, { ...props, hiddenIds: ["peer"] })));
  expect(renderer.root.findAllByType("MarkerView" as never)).toHaveLength(1);
  expect(renderer.root.findByType("AthleteNode" as never).props.lane.id).toBe("you");
  expect(markerCoord("you")).toEqual(yourCoord);
  expect(renderer.root.findByType("AthleteNode" as never).props.detail).toContain("2nd");
});

it("follows automatic progress along the route and settles on the racer", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Replay", [[0, 0], [.1, 0]]);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  for (const value of [.501, .55, 5]) {
    calls.setCamera.mockClear();
    await act(async () => renderer.update(createElement(CourseMap, { ...props, lanes: [{ ...props.lanes[0]!, value }] })));
    expect(scheduledFrames.size).toBeGreaterThan(0);
    await finishCameraTravel();
    expect(calls.setCamera.mock.lastCall![0].animationDuration).toBe(0);
    const marker = renderer.root.findByType("MarkerView" as never).props.coordinate;
    expect(calls.setCamera.mock.lastCall![0].centerCoordinate).toEqual(marker);
  }
});

it.each(["ios", "android"])("keeps %s lock during two-finger gestures and unlocks on a one-finger pan", async os => {
  calls.os = os;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const props = {
    course: createRaceCourse("Street", [[.1, .1], [.12, .1]]),
    lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }],
    unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(),
    onFollowChange: vi.fn(), followAthlete: true, mapFollowing: true,
  };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  await act(async () => map.props.onDidFinishLoadingMap());
  expect(map.props).toMatchObject({ scrollEnabled: true, zoomEnabled: true, rotateEnabled: true, pitchEnabled: true, gestureSettings: { pinchPanEnabled: false, centerGestures: true } });
  calls.setCamera.mockClear();
  await act(async () => {
    map.props.onTouchStart({ nativeEvent: { touches: [{ pageX: 30, pageY: 25 }] } });
    map.props.onTouchMove({ nativeEvent: { touches: [{ pageX: 44, pageY: 25 }] } });
    map.props.onTouchStart({ nativeEvent: { touches: [{ pageX: 44, pageY: 25 }, { pageX: 55, pageY: 25 }] } });
    renderer.root.findByType("Observer" as never).props.onCameraChanged({
      nativeEvent: { properties: { center: [.105, .1], zoom: 15, pitch: 35, heading: 50, isUserInteraction: true } },
    });
  });
  await act(async () => { vi.advanceTimersByTime(100); });
  expect(props.onFollowChange).not.toHaveBeenCalled();
  expect(calls.setCamera).not.toHaveBeenCalled();

  await act(async () => map.props.onTouchCancel({ nativeEvent: { touches: [{}, {}] } }));

  calls.setCamera.mockClear();
  await act(async () => {
    map.props.onTouchStart({ nativeEvent: { touches: [{ pageX: 30, pageY: 25 }] } });
    map.props.onTouchMove({ nativeEvent: { touches: [{ pageX: 44, pageY: 25 }] } });
    expect(props.onFollowChange).not.toHaveBeenCalled();
    renderer.root.findByType("Observer" as never).props.onCameraChanged({
      nativeEvent: {
        properties: { center: [.108, .1], zoom: 15, pitch: 35, heading: 50, isUserInteraction: true },
        gestures: { isGestureActive: true },
      },
    });
  });
  await act(async () => { vi.advanceTimersByTime(80); });
  expect(props.onFollowChange).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => renderer.update(createElement(CourseMap, { ...props, followAthlete: false, mapFollowing: false })));
  expect(calls.setCamera).not.toHaveBeenCalled();
  expect(map.props.gestureSettings).toMatchObject({ centerGestures: false, pinchPanEnabled: true });
});

it("does not issue corrective native camera writes when a gesture updates Fixed mode", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const props = { course: createRaceCourse("Street", [[0, 0], [.02, 0]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), onFollowChange: vi.fn(), followAthlete: true, initialFlat: true };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  expect(calls.setCamera.mock.lastCall![0].pitch).toBe(0);
  calls.setCamera.mockClear();
  const map = renderer.root.findByType("Map" as never);
  await act(async () => { map.props.onTouchStart(); renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [.005, 0], zoom: 15, pitch: 0, heading: 0, isUserInteraction: true } } }); });
  expect(props.onFollowChange).toHaveBeenCalledWith(false);
  await act(async () => renderer.update(createElement(CourseMap, { ...props, followAthlete: false })));
  expect(calls.setCamera).not.toHaveBeenCalled();
});

it("frames both racers during slow motion and pulses only visible passed athletes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let nextFrame: (() => void) | undefined;
  let time = 0;
  vi.spyOn(Date, "now").mockImplementation(() => time);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => { nextFrame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const advance = (frames = 1) => { for (let i = 0; i < frames; i++) { time += 16; nextFrame?.(); } };
  const props = { course: createRaceCourse("Finish", [[0,0],[.02,0]]), lanes: [{id:"you",name:"You",initials:"Y",you:true,value:.51},{id:"peer",name:"Peer",initials:"P",value:.5}], overlaysHidden:true, unit:"km", selectedId:"you", focusRequest:0, onSelect:vi.fn(), replay:{nearestId:"peer",focus:1,passEffects:[{id:"peer",strength:.8}]} };
  await act(async () => { renderer = create(createElement(CourseMap, props), {createNodeMock: element => element.type === "Camera" ? calls : null}); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  advance();
  const initialZoom = calls.setCamera.mock.lastCall![0].zoomLevel;
  expect(initialZoom).toBeGreaterThan(21);
  expect(calls.setCamera.mock.lastCall![0].pitch).toBe(85);
  advance(90);
  expect(calls.setCamera.mock.lastCall![0].zoomLevel).toBeGreaterThan(19);
  expect(calls.setCamera.mock.lastCall![0].pitch).toBeCloseTo(85);
  expect(calls.setCamera.mock.lastCall![0].animationDuration).toBe(0);
  const markers = renderer.root.findAllByType("MarkerView" as never);
  expect(markers).toHaveLength(3);
  const callouts = markers.filter(marker => marker.props.anchor.y !== .5);
  expect(callouts).toHaveLength(2);
  expect(renderer.root.findAllByType("AthleteNode" as never).filter(node => node.props.expanded).map(node => node.props.lane.id).sort()).toEqual(["peer", "you"]);
  await act(async () => renderer.update(createElement(CourseMap, {...props,hiddenIds:["peer"]})));
  expect(renderer.root.findAllByType("MarkerView" as never)).toHaveLength(1);
  await act(async () => renderer.update(createElement(CourseMap, {...props,replay:{...props.replay,focus:0,passEffects:[]}})));
  const before = calls.setCamera.mock.lastCall![0].zoomLevel;
  advance();
  expect(calls.setCamera.mock.lastCall![0].zoomLevel).toBeLessThanOrEqual(before);
  advance(100);
  expect(calls.setCamera.mock.lastCall![0].zoomLevel).toBeCloseTo(initialZoom, 1);
  vi.restoreAllMocks();
  expect(renderer.root.findAllByType("MarkerView" as never)).toHaveLength(2);
});

it("defers native camera writes while inactive and follows the latest position on return", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Inactive follow", [[0, 0], [.02, 0]]);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  calls.setCamera.mockClear(); activity.active = false;
  const next = { ...props, lanes: [{ ...props.lanes[0]!, value: 1 }] };
  await act(async () => renderer.update(createElement(CourseMap, next)));
  expect(calls.setCamera).not.toHaveBeenCalled();
  activity.active = true;
  await act(async () => renderer.update(createElement(CourseMap, next)));
  await finishCameraTravel();
  expect(calls.setCamera).toHaveBeenCalled();
});
it("cancels the retained replay camera loop on inactivity and restarts it on return", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const frames = new Map<number, () => void>(); let serial = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => { frames.set(++serial, fn); return serial; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const props = { course: createRaceCourse("City", [[0, 0], [.02, 0]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), replay: { nearestId: "you", focus: 0, passEffects: [] } as never };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  expect(frames.size).toBe(1); calls.setCamera.mockClear();
  activity.active = false;
  await act(async () => renderer.update(createElement(CourseMap, { ...props })));
  expect(frames.size).toBe(0); expect(calls.setCamera).not.toHaveBeenCalled();
  activity.active = true;
  await act(async () => renderer.update(createElement(CourseMap, { ...props })));
  expect(frames.size).toBe(1);
  await act(async () => { const callback = [...frames.values()][0]!; frames.clear(); callback(); });
  expect(calls.setCamera).toHaveBeenCalledOnce();
});

it("ignores [0, 0] null island camera changes and preserves camera pose across tab transitions without shifting", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Null Island Guard", [[0.1, 0.1], [0.12, 0.1]]);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0.5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), followAthlete: true };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  calls.setCamera.mockClear();

  // Simulate user gesturing to a specific vantage point
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [0.11, 0.105], zoom: 17, pitch: 45, heading: 90, isUserInteraction: true } } }));

  // Simulate Mapbox native emitting [0, 0] or zoom 0 on unmount/tab switch
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [0, 0], zoom: 0, pitch: 0, heading: 0, isUserInteraction: false } } }));

  // Simulate tab switch: inactive -> active with same athlete state
  activity.active = false;
  await act(async () => renderer.update(createElement(CourseMap, { ...props, followAthlete: false })));
  activity.active = true;
  calls.setCamera.mockClear();
  await act(async () => renderer.update(createElement(CourseMap, { ...props, followAthlete: false })));

  // Camera must not re-fly or reset to [0, 0]
  expect(calls.setCamera).not.toHaveBeenCalled();
});

it("publishes working course controls without rendering local duplicates", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const publish = vi.fn(), onFollowChipPress = vi.fn();
  await act(async () => { renderer = create(createElement(CourseMap, {
    course: createRaceCourse("City", [[0, 0], [.02, 0]]), lanes: [], unit: "km", selectedId: "", focusRequest: 0, onSelect() {}, onFollowChipPress,
    onMapChromeChange: publish,
  })); });
  const slots = () => publish.mock.calls.at(-1)![0];
  expect(renderer.root.findAllByType("FieldOverlayView" as never)).toHaveLength(0);
  expect(slots().follow.props.onPress).toBeTypeOf("function");
  await act(async () => slots().follow.props.onPress());
  expect(onFollowChipPress).toHaveBeenCalledOnce();
  expect(slots().options.props.sharedLane).toBe(true);
  await act(async () => slots().options.props.onToggleSpacing());
  expect(slots().options.props.sharedLane).toBe(false);
  await act(async () => renderer.unmount());
  expect(publish).toHaveBeenLastCalledWith(null);
});

it("allows pinch zoom during replay without fighting the gesture or resetting its zoom", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const props = { course: createRaceCourse("Pinch replay", [[.1, .1], [.12, .1]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), replay: { nearestId: "you", focus: 0, passEffects: [] } as never };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  expect(map.props.zoomEnabled).toBe(true);
  await act(async () => map.props.onDidFinishLoadingMap());
  calls.setCamera.mockClear();
  await act(async () => {
    map.props.onTouchStart();
    renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: { properties: { center: [.105, .1], zoom: 14, pitch: 60, heading: 0, isUserInteraction: true } } });
  });
  const tick = () => { const frames = [...scheduledFrames.values()]; scheduledFrames.clear(); frameTime += 16; frames.forEach(frame => frame(frameTime)); };
  await act(async () => tick());
  expect(calls.setCamera).not.toHaveBeenCalled();
  await act(async () => { map.props.onTouchEnd(); vi.advanceTimersByTime(200); tick(); });
  expect(calls.setCamera.mock.lastCall![0].zoomLevel).toBe(14);
  vi.useRealTimers();
});

it("anchors the queued row across the course and scales it with the closer perspective default", async () => {
  const course = createRaceCourse("Queue", [[.1, .1], [.12, .1]]);
  const lanes = [
    { id: "you", name: "You", initials: "Y", you: true, value: 0 },
    ...Array.from({ length: 7 }, (_, i) => ({ id: `peer-${i}`, name: `Athlete ${i + 2}`, initials: "?", mystery: true, value: 0 })),
  ];
  const lineupSpanMetres = 2 * RACE_START_LINEUP_HALF_WIDTH_METRES;
  const checkerSpanMetres = 2 * RACE_START_CHECKER_HALF_ACROSS_METRES;
  const expectStartRowSpan = (points: [number, number][]) => {
    const span = spanMetres(points);
    expect(span).toBeGreaterThan(checkerSpanMetres * 0.95);
    expect(span).toBeLessThan(lineupSpanMetres);
  };
  await act(async () => { renderer = create(createElement(CourseMap, { course, lanes, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() })); });
  const coordinates = () => renderer.root.findAllByType("MarkerView" as never).map(node => node.props.coordinate as [number, number]);
  const spanMetres = (points: [number, number][]) => Math.abs(points.at(-1)![1] - points[0][1]) * 111195;
  const mysteryNode = () => renderer.root.findAllByType("AthleteNode" as never).find(node => node.props.lane.id === "peer-0")!;
  const defaults = () => renderer.root.findByType("Camera" as never).props.defaultSettings;
  const initialDefaults = defaults();
  const zoom = initialDefaults.zoomLevel;
  const initial = coordinates();
  expect(initial).toHaveLength(8);
  expect(new Set(initial.map(point => point[1])).size).toBe(8);
  for (const [longitude] of initial) expect(longitude).toBeCloseTo(.1, 7);
  expectStartRowSpan(initial);
  expect(mysteryNode().props.nodeRadius).toBe(coursePortraitRadius(zoom, false));
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  const moveCamera = (level: number) => act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({
    nativeEvent: { properties: { center: [.1, .1], zoom: level, pitch: 60, heading: 180 } },
  }));
  await moveCamera(zoom + 0.01);
  expect(defaults()).toBe(initialDefaults);

  await moveCamera(22);
  const close = coordinates();
  expectStartRowSpan(close);
  for (const [longitude] of close) expect(longitude).toBeCloseTo(.1, 7);
  expect(mysteryNode().props.nodeRadius).toBe(coursePortraitRadius(22, false));

  await moveCamera(11);
  expectStartRowSpan(coordinates());
  expect(mysteryNode().props.nodeRadius).toBe(coursePortraitRadius(11, false));
  expect(mysteryNode().props.nodeRadius).toBeLessThan(coursePortraitRadius(22, false));
});

it("shrinks active course bubbles when zoomed out and caps them at max size when zoomed in", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Bubble zoom", [[.1, .1], [.12, .1]]);
  const lanes = [
    { id: "you", name: "You", initials: "Y", you: true, value: 1 },
    { id: "peer", name: "Peer", initials: "P", value: .8 },
  ];
  await act(async () => {
    renderer = create(createElement(CourseMap, { course, lanes, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() }), {
      createNodeMock: element => element.type === "Camera" ? calls : null,
    });
  });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  const radiusFor = (id: string) =>
    renderer.root.findAllByType("AthleteNode" as never).find(node => node.props.lane.id === id)!.props.nodeRadius as number;
  const moveZoom = (zoom: number) => act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({
    nativeEvent: { properties: { center: [.11, .1], zoom, pitch: 85, heading: 0 } },
  }));

  expect(radiusFor("you")).toBeLessThanOrEqual(20);
  expect(radiusFor("peer")).toBeLessThanOrEqual(18);
  await moveZoom(22);
  expect(radiusFor("you")).toBe(20);
  await moveZoom(14);
  expect(radiusFor("you")).toBeLessThan(20);
  expect(radiusFor("you")).toBeGreaterThan(10);
  await moveZoom(10);
  expect(radiusFor("you")).toBe(10);
});

it("renders shared-lane shadow-only athlete pins without floating metric cards and preserves tap focus", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("City", [[0, 0], [.02, 0]]);
  const onSelect = vi.fn();
  const props = {
    course,
    lanes: [{ id: "alice", name: "Alice", initials: "AL", you: true, value: 1 }],
    unit: "km",
    selectedId: "alice",
    focusRequest: 0,
    onSelect,
  };
  await act(async () => {
    renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null });
  });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());

  const closeCard = renderer.root.findAllByType("Pressable" as never).find(node => node.props.accessibilityLabel === "Close Alice card");
  expect(closeCard).toBeUndefined();

  const nodes = renderer.root.findAllByType("AthleteNode" as never);
  expect(nodes).toHaveLength(1);
  expect(nodes[0]!.props.anchorMode).toBe("shadow");
  expect(nodes[0]!.props.hideCard).toBe(true);
  expect(nodes[0]!.props.gold).toBe(true);

  const focusBubble = renderer.root.findAllByType("Pressable" as never).find(node => node.props.accessibilityLabel?.startsWith("Focus Alice"))!;
  await act(async () => focusBubble.props.onPress());
  expect(onSelect).toHaveBeenCalledWith("alice");
});

it("locks replay position to the selected athlete while leaving orientation and zoom to the map", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Position lock", [[.1, .1], [.127, .1], [.127, .2]]);
  const lanes = [
    { id: "jerry", name: "Jerry", initials: "J", value: 1, you: true },
    { id: "priya", name: "Priya", initials: "P", value: 2 },
    { id: "hannah", name: "Hannah", initials: "H", value: 3 },
    { id: "noah", name: "Noah", initials: "N", value: 4 },
  ];
  const replay = { nearestId: "hannah", focus: 1, passEffects: [] } as never;
  const publish = vi.fn();
  const draw = (selectedId: string, following: boolean, distanceTarget?: { value: number; request: number }, scrubbing = false, progress = lanes) => createElement(CourseMap, {
    course, lanes: progress, scrubbing, selectedId, followAthlete: following, mapFollowing: following,
    replay, distanceTarget, focusRequest: 0, onSelect: vi.fn(), unit: "km", onMapChromeChange: publish,
  });
  const tick = (elapsed = 16) => {
    const frames = [...scheduledFrames.values()];
    scheduledFrames.clear();
    frameTime += elapsed;
    frames.forEach(frame => frame(frameTime));
  };
  await act(async () => { renderer = create(draw("priya", true), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  await act(async () => map.props.onDidFinishLoadingMap());
  expect(map.props).toMatchObject({ scrollEnabled: true, pitchEnabled: true, rotateEnabled: true, zoomEnabled: true });
  expect(renderer.root.findAllByType("ShapeSource" as never).some(node => node.props.id === "crest-ribbons")).toBe(false);
  calls.setCamera.mockClear();

  await act(async () => { renderer.update(draw("noah", true)); });
  await act(async () => tick(375));
  expect(calls.setCamera).toHaveBeenLastCalledWith({
    centerCoordinate: raceCoursePosition(course, 3000).coordinate, animationMode: "none", animationDuration: 0,
      padding: { paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 },
  });
  await act(async () => tick(375));
  const camera = calls.setCamera.mock.lastCall![0];
  expect(camera).toEqual({
    centerCoordinate: raceCoursePosition(course, 4000).coordinate, animationMode: "linearTo", animationDuration: 64,
      padding: { paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 },
  });
  const paintedTrim = () => renderer.root.findAllByType("Line" as never).find(node => node.props.id === "compete-replay-painted")!.props.style.lineTrimOffset;
  expect(paintedTrim()[0]).toBeCloseTo(4000 / course.length, 4);
  expect(paintedTrim()[1]).toBe(1);
  for (const value of [3.2, 3.6]) {
    const progress = lanes.map(lane => lane.id === "noah" ? { ...lane, value } : lane);
    await act(async () => renderer.update(draw("noah", true, undefined, true, progress)));
    expect(calls.setCamera).toHaveBeenLastCalledWith({
      centerCoordinate: raceCoursePosition(course, value * 1000).coordinate, animationMode: "linearTo", animationDuration: 64,
      padding: { paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 },
    });
  }
  await act(async () => renderer.update(draw("noah", true)));
  const options = () => publish.mock.calls.filter(([slots]) => slots).at(-1)![0].options;
  await act(async () => options().props.onToggleDimension());
  expect(calls.setCamera).toHaveBeenLastCalledWith({ pitch: 0, animationMode: "none", animationDuration: 0 });
  expect(paintedTrim()[0]).toBeCloseTo(4000 / course.length, 4);
  expect(map.props).toMatchObject({ scrollEnabled: true, pitchEnabled: false });

  await act(async () => options().props.onToggleDimension());
  calls.setCamera.mockClear();
  await act(async () => { renderer.update(draw("priya", false)); });
  await act(async () => tick());
  expect(paintedTrim()[0]).toBeCloseTo(2000 / course.length, 4);
  expect(map.props).toMatchObject({ scrollEnabled: true, pitchEnabled: true, rotateEnabled: true });
  expect(calls.setCamera).not.toHaveBeenCalled();

  await act(async () => { renderer.update(draw("priya", false, { value: 1, request: 1 })); });
  expect(calls.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({
    centerCoordinate: raceCoursePosition(course, 1000).coordinate,
    animationDuration: 0,
  }));
  expect(paintedTrim()[0]).toBeCloseTo(2000 / course.length, 4);
});


it("sends iOS heading targets to the native replay clock through a pinch", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Bend", [[.1, .1], [.11, .1], [.11, .12]]);
  const draw = (value: number) => createElement(CourseMap, {
    course, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), replayPlaying: true, mapFollowing: true,
    lanes: [{ id: "you", name: "You", initials: "Y", value, you: true }],
    replay: { focus: 0, passEffects: [] },
  });
  await act(async () => { renderer = create(draw(.5), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  await act(async () => map.props.onDidFinishLoadingMap());
  expect(calls.setCamera).toHaveBeenCalledWith({ heading: courseForwardHeading(course, 500), animationMode: "easeTo", animationDuration: 0 });
  calls.setCamera.mockClear();
  await act(async () => {
    map.props.onTouchStart({ nativeEvent: { touches: [{}, {}] } });
    renderer.root.findByType("Observer" as never).props.onCameraChanged({
      nativeEvent: { properties: { center: [.105, .1], zoom: 16, pitch: 45, heading: 90, isUserInteraction: true } },
    });
    renderer.update(draw(1.5));
  });
  expect(calls.setCamera).toHaveBeenCalledWith({ heading: courseForwardHeading(course, 1500), animationMode: "linearTo", animationDuration: 0 });
});

it("sends android heading targets to the native replay clock through a pinch", async () => {
  calls.os = "android";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Bend", [[.1, .1], [.11, .1], [.11, .12]]);
  const draw = (value: number) => createElement(CourseMap, {
    course, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), replayPlaying: true, mapFollowing: true,
    lanes: [{ id: "you", name: "You", initials: "Y", value, you: true }],
    replay: { focus: 0, passEffects: [] },
  });
  await act(async () => { renderer = create(draw(.5), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  await act(async () => map.props.onDidFinishLoadingMap());
  expect(calls.setCamera).toHaveBeenCalledWith({ heading: courseForwardHeading(course, 500), animationMode: "easeTo", animationDuration: 0 });
  calls.setCamera.mockClear();
  await act(async () => {
    map.props.onTouchStart({ nativeEvent: { touches: [{}, {}] } });
    renderer.root.findByType("Observer" as never).props.onCameraChanged({
      nativeEvent: { properties: { center: [.105, .1], zoom: 16, pitch: 45, heading: 90, isUserInteraction: true } },
    });
    renderer.update(draw(1.5));
  });
  expect(calls.setCamera).toHaveBeenCalledWith({ heading: courseForwardHeading(course, 1500), animationMode: "linearTo", animationDuration: 0 });
  calls.os = "ios";
});

it("uses the same native motion for distance replays while allowing unlocked map gestures", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Running replay", [[.1, .1], [.12, .1]]);
  const draw = (mapFollowing: boolean) => createElement(CourseMap, {
    course, lanes: [{ id: "you", name: "You", initials: "Y", value: 1, you: true }],
    unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(),
    mapFollowing, replay: { focus: 0, passEffects: [] },
  });
  await act(async () => { renderer = create(draw(true), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = () => renderer.root.findByType("Map" as never);
  await act(async () => map().props.onDidFinishLoadingMap());
  expect(map().props.gestureSettings).toMatchObject({ syncReplayFollow: true, syncReplayMarkers: true, pinchPanEnabled: false });
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({ animationMode: "linearTo" });
  await act(async () => renderer.update(draw(false)));
  expect(map().props.gestureSettings).toMatchObject({ syncReplayFollow: false, syncReplayMarkers: true, pinchPanEnabled: true });
  expect(map().props).toMatchObject({ scrollEnabled: true, zoomEnabled: true, rotateEnabled: true, pitchEnabled: true });
});

it("commits the fueled portrait, route tip and camera without native replay interpolation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Running replay", [[.1, .1], [.12, .1]]);
  const draw = (value: number, zoomBoost: number) => createElement(CourseMap, {
    course, lanes: [{ id: "you", name: "You", initials: "Y", value, you: true }],
    unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), mapFollowing: true,
    replay: { focus: 0, passEffects: [], zoomBoost },
    liquidSurge: { power: 0.8, flowPhase: 0, overtakePulse: 0, arrived: false },
  });
  await act(async () => { renderer = create(draw(1, 0), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  expect(renderer.root.findByType("Camera" as never).props.defaultSettings.heading).toBeCloseTo(
    courseForwardHeading(course, raceEffortMetres(1, "km")!),
  );
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: {
    properties: { center: [.105, .1], zoom: 15, pitch: 75, heading: 90, isUserInteraction: false },
    gestures: { fuelTrailClock: true, fuelCameraClock: true },
  } }));
  const map = () => renderer.root.findByType("Map" as never);
  expect(map().props.gestureSettings).toMatchObject({ syncReplayFollow: false, syncReplayMarkers: false });
  expect(map().props.gestureSettings.fuelTrack).toBeUndefined();
  calls.setCamera.mockClear();
  await act(async () => renderer.update(draw(1.1, 0.6)));
  const route = () => renderer.root.findByType("CourseLiquidRoute" as never);
  const coordinate = raceCoursePosition(course, 1100).coordinate;
  expect(route().props.position.coordinate).toEqual(coordinate);
  expect(renderer.root.findByType("MarkerView" as never).props.coordinate).toEqual(coordinate);
  expect(calls.setCamera.mock.calls.filter(([command]) => command.centerCoordinate || command.zoomLevel)).toEqual([
    [expect.objectContaining({ centerCoordinate: coordinate, zoomLevel: 15.6, animationMode: "none" })],
  ]);
  await act(async () => renderer.update(draw(1, 0)));
  expect(route().props.position.metres).toBe(1000);
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({
    centerCoordinate: raceCoursePosition(course, 1000).coordinate, zoomLevel: 15, animationMode: "none",
  });
});

it("gives native fueling a fixed plan and removes the primary view annotation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Marin", [[.1, .1], [.12, .1]]);
  const onMode = vi.fn();
  const onProgress = vi.fn();
  const timeline: [number, number, number][] = [[0, 0, 0], [1500, 1, 0]];
  const passes: [number, number][] = [[900, 1]];
  const draw = (playing: boolean) => createElement(CourseMap, {
    course, lanes: [{ id: "you", name: "You", initials: "Y", value: .5, you: true }],
    unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), mapFollowing: true,
    replay: { focus: 0, passEffects: [], historical: false },
    liquidSurge: { power: 0, flowPhase: 0, overtakePulse: 0, arrived: false, nativePlayback: {
      timeline, passes, startMetres: 500, distanceMetres: 1000, position: { epoch: 2, progress: 0 }, playing,
      speed: 1, onMode, onProgress,
    } },
  });
  await act(async () => { renderer = create(draw(false), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = () => renderer.root.findByType("Map" as never);
  const observer = () => renderer.root.findByType("Observer" as never);
  await act(async () => map().props.onDidFinishLoadingMap());
  await act(async () => observer().props.onCameraChanged({ nativeEvent: { gestures: { fuelReplayClock: true } } }));
  expect(renderer.root.findAllByType("MarkerView" as never)).toHaveLength(0);
  expect(renderer.root.findByType("MapImage" as never).props.name).toBe("fuel-replay-portrait");
  const plan = map().props.fuelPlan;
  expect(plan[1]).toEqual([[0, 500, 0, 0], [1500, 1500, 0, 1]]);
  expect(plan[2]).toEqual([[900, 1]]);
  expect(onMode).toHaveBeenLastCalledWith(true);
  await act(async () => renderer.update(draw(true)));
  expect(map().props.fuelPlan).toBe(plan);
  expect(map().props.fuelControl).toEqual([2, 0, 1, 1, 0]);
  await act(async () => observer().props.onCameraChanged({ nativeEvent: { gestures: {
    fuelReplayClock: true, fuelReplayProgress: 0.5, fuelReplayEpoch: 2,
  } } }));
  expect(onProgress).toHaveBeenCalledWith(0.5, 2);
});

it("uses a static trail layer and native line-trim-offset for Compete replay when the native clock is available", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Compete static trail", [[.1, .1], [.12, .1]]);
  const draw = (value: number) => createElement(CourseMap, {
    course,
    lanes: [{ id: "you", name: "You", initials: "Y", value, you: true }, { id: "peer", name: "Peer", initials: "P", value: 1 }],
    unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), mapFollowing: true,
    replay: { nearestId: "peer", focus: 1, passEffects: [] },
  });
  await act(async () => { renderer = create(draw(0.5), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({
    nativeEvent: { gestures: { fuelReplayClock: true } },
  }));
  const painted = renderer.root.findAllByType("Line" as never).find(line => line.props.id === "compete-replay-painted");
  const initialStyle = painted?.props.style;
  const firstTrim = renderer.root.findByType("Map" as never).props.gestureSettings.replayTrailTrim;
  expect(firstTrim).toBeGreaterThan(0);
  expect(initialStyle.lineTrimOffset).toEqual([firstTrim, 1]);
  const baseline = renderer.root.findAllByType("Line" as never).find(line => line.props.id === "compete-replay-baseline");
  expect(baseline).toBeDefined();
  expect(renderer.root.findAllByType("Line" as never).some(line => line.props.id === "replay-remaining-line")).toBe(false);
  await act(async () => renderer.update(draw(1.0)));
  const updatedPainted = renderer.root.findAllByType("Line" as never).find(line => line.props.id === "compete-replay-painted");
  expect(updatedPainted?.props.style).toBe(initialStyle);
  const secondTrim = renderer.root.findByType("Map" as never).props.gestureSettings.replayTrailTrim;
  expect(secondTrim).toBeGreaterThan(firstTrim);
});

it("keeps the selected Steps portrait at the same geographic coordinate as the replay camera", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Steps replay", [[.1, .1], [.12, .1]]);
  const onSelect = vi.fn();
  const onFollowChange = vi.fn();
  const lanesAt = (value: number) => [{ id: "you", name: "You", initials: "Y", value, you: true }, { id: "peer", name: "Peer", initials: "P", value: 500 }];
  const youCoordinate = (value: number) =>
    raceCourseScene(course, lanesAt(value), "steps", "you", true, true).selected!.coordinate;
  const draw = (value: number, locked: boolean, scrubbing = true, focusRequest = 0) => createElement(CourseMap, {
    course, lanes: lanesAt(value),
    unit: "steps", selectedId: "you", focusRequest, onSelect, onFollowChange,
    mapFollowing: locked, scrubbing, replay: { nearestId: "peer", focus: 1, passEffects: [] },
  });
  await act(async () => { renderer = create(draw(300, true), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  const selected = () => renderer.root.findAllByType("AthleteNode" as never).filter(node => node.props.expanded);
  const nativeMarkers = () => renderer.root.findAllByType("MarkerView" as never);
  expect(selected().map(node => node.props.lane.id)).toEqual(["you"]);
  expect(nativeMarkers()).toHaveLength(2);
  await act(async () => renderer.update(draw(450, true)));
  const painted = renderer.root.findAllByType("Line" as never).find(line => line.props.id === "compete-replay-painted");
  expect(painted?.props.style.lineTrimOffset?.[0]).toBeGreaterThan(0);
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({
    centerCoordinate: youCoordinate(450),
    animationMode: "linearTo", animationDuration: 64,
  });
  expect(renderer.root.findByType("Map" as never).props.gestureSettings).toMatchObject({
    syncReplayFollow: true, syncReplayMarkers: true,
  });
  expect(nativeMarkers()).toHaveLength(2);
  expect(nativeMarkers().map(marker => marker.props.coordinate)).toContainEqual(youCoordinate(450));
  await act(async () => renderer.update(draw(450, true, false)));
  const map = renderer.root.findByType("Map" as never);
  await act(async () => {
    const frames = [...scheduledFrames.values()];
    scheduledFrames.clear();
    frames.forEach(frame => frame(16));
  });
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({ animationMode: "linearTo", animationDuration: 64 });
  expect(map.props.gestureSettings.syncReplayFollow).toBe(true);
  expect(nativeMarkers().filter(marker => marker.props.isSelected)).toHaveLength(1);
  await act(async () => map.props.onTouchStart({ nativeEvent: { touches: [{}, {}] } }));
  const pressRival = () => nativeMarkers().find(marker => !marker.props.isSelected)!
    .findAll(node => typeof node.props.onPress === "function")[0]!.props.onPress();
  await act(async () => pressRival());
  expect(onSelect).not.toHaveBeenCalled();
  await act(async () => renderer.update(draw(500, true, false)));
  // Native sync replay commits the target to Mapbox immediately; interpolation runs on the display clock.
  const target500 = youCoordinate(500);
  expect(calls.setCamera.mock.lastCall![0]).toMatchObject({
    centerCoordinate: target500,
    animationMode: "linearTo",
    animationDuration: 64,
  });
  expect(nativeMarkers().map(marker => marker.props.coordinate)).toContainEqual(target500);
  expect(selected()[0]!.props.detail).toMatch(/500 steps$/);
  expect(calls.setCamera.mock.lastCall![0]).not.toHaveProperty("zoomLevel");
  await finishCameraTravel();
  expect(calls.setCamera.mock.lastCall![0].centerCoordinate).toEqual(target500);
  // Lift from the pinch and verify that an intentional tap still works.
  await act(async () => map.props.onTouchEnd({ nativeEvent: { touches: [] } }));
  await act(async () => {
    map.props.onTouchStart({ nativeEvent: { touches: [{}] } });
    pressRival();
    map.props.onTouchEnd({ nativeEvent: { touches: [] } });
  });
  expect(onSelect).toHaveBeenCalledWith("peer");
  // Mapbox can recognize a pan even when React does not receive the map touch.
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({ nativeEvent: {
    properties: { center: [0.11, 0.1], zoom: 15, pitch: 0, heading: 0, isUserInteraction: true },
    gestures: { isGestureActive: true, isReplayPan: true },
  } }));
  expect(onFollowChange).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => renderer.update(draw(500, false, false)));
  expect(map.props.gestureSettings).toMatchObject({ syncReplayFollow: false, syncReplayMarkers: true });
  const selectedMarker = nativeMarkers().find(marker => marker.props.isSelected)!;
  const rivalMarker = nativeMarkers().find(marker => !marker.props.isSelected)!;
  expect(selectedMarker.props.priority).toBeGreaterThan(rivalMarker.props.priority);
  const rosterOrder = nativeMarkers().map(marker => marker.props.isSelected);
  const passed = draw(530, false, true);
  await act(async () => renderer.update(cloneElement(passed, { lanes: [...passed.props.lanes].reverse() })));
  expect(nativeMarkers().map(marker => marker.props.isSelected)).toEqual(rosterOrder);
  expect(map.props.gestureSettings).toMatchObject({ pinchPanEnabled: true, centerGestures: false, scrubbingReplay: true });
  expect(map.props).toMatchObject({ scrollEnabled: true, zoomEnabled: true, rotateEnabled: true, pitchEnabled: true });
  await act(async () => renderer.update(draw(500, false, false)));
  calls.setCamera.mockClear();
  await act(async () => renderer.update(draw(500, true, false)));
  expect(calls.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({
    centerCoordinate: youCoordinate(500),
  }));
  await act(async () => renderer.update(draw(500, false)));

  expect(nativeMarkers()).toHaveLength(2);
  expect(selected().map(node => node.props.lane.id)).toEqual(["you"]);
  await act(async () => renderer.update(draw(430, true, true, 1)));
  calls.setCamera.mockClear();
  await act(async () => renderer.update(draw(450, true, false, 1)));
  expect(calls.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({
    animationMode: "linearTo", animationDuration: 64,
  }));
  expect(calls.setCamera.mock.calls.map(([camera]) => camera).filter(camera => "centerCoordinate" in camera).map(camera => camera.centerCoordinate))
    .toEqual([raceCoursePosition(course, 450).coordinate]);
});

it("keeps all portraits visible at the shared Steps start even when following a selected athlete", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Steps start", [[.1, .1], [.12, .1]]);
  await act(async () => {
    renderer = create(createElement(CourseMap, {
      course, unit: "steps", selectedId: "you", focusRequest: 0, mapFollowing: true, onSelect: vi.fn(),
      lanes: [{ id: "you", name: "You", initials: "Y", value: 0, you: true }, { id: "peer", name: "Peer", initials: "P", value: 0 }],
    }));
  });
  expect(renderer.root.findAllByType("AthleteNode" as never).map(node => node.props.lane.id)).toEqual(["you", "peer"]);
  const markers = renderer.root.findAllByType("MarkerView" as never);
  expect(markers[0]?.props.priority).toBe(1);
  expect(markers[1]?.props.priority).toBe(0);
});

it("keeps athlete node radius and route width identical between live and replay scrubbing when zoomed in, and renders start checker plus goal pin", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("City", [[0, 0], [0.02, 0]]);
  const lanes = [
    { id: "you", name: "You", initials: "Y", you: true, value: 0.5 },
    { id: "peer", name: "Peer", initials: "P", value: 1.0 },
  ];
  const baseProps = { course, lanes, unit: "km", selectedId: "you", focusRequest: 0, finishRouteMetres: 1200, onSelect: vi.fn() };
  await act(async () => {
    renderer = create(createElement(CourseMap, baseProps), { createNodeMock: element => element.type === "Camera" ? calls : null });
  });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  await act(async () => renderer.root.findByType("Observer" as never).props.onCameraChanged({
    nativeEvent: { properties: { center: [0.005, 0], zoom: 21, pitch: 85, heading: 90, isUserInteraction: true } },
  }));

  const liveRadii = renderer.root.findAllByType("AthleteNode" as never).map(n => n.props.nodeRadius);
  const liveLineWidth = renderer.root.findAllByType("Line" as never).find(n => n.props.id === "completed-line")!.props.style.lineWidth;

  await act(async () => renderer.update(createElement(CourseMap, {
    ...baseProps,
    replay: { nearestId: "peer", focus: 1, passEffects: [{ id: "peer", strength: 1, kind: "gain", seq: 1 }] },
    scrubbing: true,
  })));

  const replayRadii = renderer.root.findAllByType("AthleteNode" as never).map(n => n.props.nodeRadius);
  const replayLineWidth = renderer.root.findAllByType("Line" as never).find(n => n.props.id === "completed-line")!.props.style.lineWidth;
  expect(replayRadii).toEqual(liveRadii);
  expect(replayRadii[0]).toBeLessThanOrEqual(20);
  expect(replayLineWidth).toEqual(liveLineWidth);
  expect(Array.isArray(liveLineWidth)).toBe(true);
  expect((liveLineWidth as number[]).at(-1)).toBe(26);

  const benchmarkPins = renderer.root.findAllByProps({ accessibilityLabel: "Race goal" } as never);
  expect(benchmarkPins.length).toBeGreaterThanOrEqual(1);
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Race start" } as never).length).toBe(0);
  expect(renderer.root.findAllByType("Fill" as never).some(n => n.props.id === "course-start-checker-fill")).toBe(true);
  expect(renderer.root.findAllByType("Symbol" as never).some(n => n.props.id === "course-start-label-text")).toBe(true);

  // Shared-lane start fan and pass offsets anchor the remaining route on the selected athlete.
  await act(async () => renderer.update(createElement(CourseMap, {
    course,
    lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }, { id: "peer", name: "Peer", initials: "P", value: 0 }],
    unit: "km",
    selectedId: "you",
    focusRequest: 0,
    onSelect: vi.fn(),
    replay: { nearestId: "peer", focus: 1, passEffects: [] },
  })));
  const remaining = renderer.root.findAllByType("ShapeSource" as never).find(n => n.props.id === "replay-remaining");
  const remainingCoords = remaining?.props.shape?.geometry?.coordinates ?? [];
  expect(remainingCoords.length).toBeGreaterThanOrEqual(2);
  const startLanes = [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }, { id: "peer", name: "Peer", initials: "P", value: 0 }];
  const youLateral = raceCourseScene(course, startLanes, "km", "you", true, true).callouts.find((lane) => lane.you)!.lateralMetres;
  const startOnRoad = raceCourseRacerPosition(course, 0, youLateral).coordinate;
  expect(remainingCoords[0]?.[0]).toBeCloseTo(startOnRoad[0], 5);
  expect(remainingCoords[0]?.[1]).toBeCloseTo(startOnRoad[1], 5);
});

it("logs non-critical map loading errors silently after ready and keeps the alert for style errors", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const course = createRaceCourse("City", [[0, 0], [.02, 0]]);
  await act(async () => {
    renderer = create(createElement(CourseMap, {
      course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0.5 }],
      unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(),
    }), { createNodeMock: element => element.type === "Camera" ? calls : null });
  });
  const map = renderer.root.findByType("Map" as never);
  const alerts = () => renderer.root.findAllByType("Text" as never).filter(node => node.props.accessibilityRole === "alert");

  await act(async () => map.props.onDidFinishLoadingMap());
  await act(async () => map.props.onMapLoadingError({ type: "tile", error: "HTTP 404" }));
  expect(alerts()).toHaveLength(0);
  expect(warn).toHaveBeenCalledWith("[CourseMap] non-critical map loading error", { type: "tile", error: "HTTP 404" });

  await act(async () => map.props.onMapLoadingError({ type: "style", error: "Style failed" }));
  expect(alerts()).toHaveLength(1);
});

it("keeps heading aligned forward during non-replay position-locked following", async () => {
  calls.os = "android";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("Live bends", [[.1, .1], [.11, .1], [.11, .12]]);
  const draw = (value: number) => createElement(CourseMap, {
    course, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), mapFollowing: true,
    lanes: [{ id: "you", name: "You", initials: "Y", value, you: true }],
  });
  await act(async () => { renderer = create(draw(0.5), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  const map = renderer.root.findByType("Map" as never);
  await act(async () => map.props.onDidFinishLoadingMap());
  await finishCameraTravel();
  calls.setCamera.mockClear();

  await act(async () => renderer.update(draw(1.5)));
  await finishCameraTravel();
  const headings = calls.setCamera.mock.calls.map(([camera]) => camera).filter(camera => "heading" in camera);
  expect(headings.length).toBeGreaterThan(0);
  expect(headings.at(-1)?.heading).toBeCloseTo(courseForwardHeading(course, 1500));
});

it("mounts Toy basemap config and 5 painted FillExtrusionLayers only when stylizedHybrid is enabled", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const course = createRaceCourse("NYC", [[-73.9735, 40.7681], [-73.9645, 40.7812]]);
  const props = {
    course, unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(),
    lightPresetOverride: "day" as const,
    lanes: [{ id: "you", name: "You", initials: "Y", value: 0.5, you: true }],
  };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "Camera" ? calls : null }); });
  await act(async () => renderer.root.findByType("Map" as never).props.onDidFinishLoadingMap());
  expect(renderer.root.findAllByType("FillExtrusionLayer" as never)).toHaveLength(0);
  expect(renderer.root.findByType("StyleImport" as never).props.config.colorLand).toBeUndefined();

  await act(async () => renderer.update(createElement(CourseMap, { ...props, stylizedHybrid: true })));
  expect(renderer.root.findByType("StyleImport" as never).props.config.show3dBuildings).toBe(false);
  expect(renderer.root.findByType("StyleImport" as never).props.config.colorLand).toBe("#f0e5d5");
  const layerIds = renderer.root.findAllByType("FillExtrusionLayer" as never).map((n) => n.props.id);
  expect(layerIds).toEqual(["hybrid-blocks", "hybrid-body", "hybrid-caps", "hybrid-ground", "hybrid-floors"]);
  const mapNode = renderer.root.findByType("Map" as never);
  expect(mapNode.props.hybridRacers).toMatchObject({
    visible: true,
    scale: 2.4,
    lightPreset: "day",
    meshes: { racer0: "file:///bundle/racer0.rmesh" },
  });
  expect(mapNode.props.hybridRacers.racers).toHaveLength(1);
});
