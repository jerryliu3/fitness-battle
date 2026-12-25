import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRaceCourse, raceCourseLineWidthExpression, raceCoursePosition, raceEffortMetres } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({ instances: [] as any[] }));
vi.mock("@/lib/env", () => ({ webEnv: { mapboxAccessToken: "public-test-token" } }));
vi.mock("mapbox-gl", () => ({ default: { Map: class {
  events = new Map<string, Function[]>(); sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  addControl = vi.fn();
  jumpTo = vi.fn(); fitBounds = vi.fn(); easeTo = vi.fn(); stop = vi.fn(); remove = vi.fn(); resize = vi.fn(); setPaintProperty = vi.fn(); setLayoutProperty = vi.fn(); setConfigProperty = vi.fn();
  constructor(public options: any) { mock.instances.push(this); }
  getCenter() { return { toArray: () => [.005, 0] }; } getZoom() { return 15; } getPitch() { return 30; } getBearing() { return 20; }
  on(name: string, layer: Function | string, callback?: Function) { const handlers = this.events.get(name) ?? []; handlers.push(callback ?? layer as Function); this.events.set(name, handlers); }
  emit(name: string, event = {}) { this.events.get(name)?.forEach(callback => callback(event)); }
  addSource(id: string) { this.sources.set(id, { setData: vi.fn() }); } getSource(id: string) { return this.sources.get(id); } addLayer = vi.fn(); removeLayer = vi.fn(); hasImage = vi.fn(() => false); addImage = vi.fn(); removeImage = vi.fn(); off = vi.fn(); once = vi.fn();
  getLayer = vi.fn((id: string) => (id === "course-baseline-line" ? {} : null));
}, AttributionControl: class {} } }));
vi.mock("./course-callout", () => ({ CourseCallout: "CourseCallout" }));
vi.mock("@fitness-battle/pursuit/racer", () => ({
  MapboxTileGate: class {
    passing = false;
    ask = vi.fn((url: string) => ({ url }));
    refuse = vi.fn();
    close = vi.fn();
  },
  attachHybridFacades: vi.fn(() => vi.fn()),
  attachMapboxHygiene: vi.fn(() => vi.fn()),
  createMapboxRacersLayer: vi.fn(() => ({
    layer: { id: "overtaek-hybrid-racers", type: "custom", renderingMode: "3d", onAdd: vi.fn(), render: vi.fn(), onRemove: vi.fn() },
    setRunners: vi.fn(),
    setVisualScale: vi.fn(),
    dispose: vi.fn(),
  })),
}));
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

afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); mock.instances.length = 0; vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("keeps one map instance, suspends following for user input and resumes on selection", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const props = { course: createRaceCourse("City", [[0, 0], [.02, 0]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }, { id: "peer", name: "Peer", initials: "P", value: 1 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "div" ? {} : null }); });
  const instance = mock.instances[0];
  await act(async () => instance.emit("load"));
  expect(instance.setConfigProperty).toHaveBeenCalledWith("basemap", "lightPreset", "day");
  expect(instance.easeTo.mock.lastCall[0].duration).toBe(0);
  expect(instance.setPaintProperty).toHaveBeenCalledWith("completed-line", "line-width", [...raceCourseLineWidthExpression(true)]);
  await act(async () => renderer.root.findAllByType("button").find(node => node.props.children === "Shared lane: on")!.props.onClick());
  expect(instance.setPaintProperty).toHaveBeenCalledWith("completed-line", "line-width", [...raceCourseLineWidthExpression(false)]);
  expect(instance.setPaintProperty).toHaveBeenCalledWith("completed-line", "line-opacity", 1);
  expect(renderer.root.findAllByType("CourseCallout" as never).every(label => label.props.anchorMode === "shadow" && label.props.hideCard)).toBe(true);
  await act(async () => renderer.root.findAllByType("button").find(node => node.props.children === "Shared lane: off")!.props.onClick());
  instance.getSource("completed").setData.mockClear();
  await act(async () => instance.emit("idle"));
  instance.easeTo.mockClear();
  await act(async () => instance.emit("movestart", { originalEvent: {} }));
  const updated = { ...props, lanes: props.lanes.map(lane => ({ ...lane, value: lane.value + .1 })) };
  await act(async () => renderer.update(createElement(CourseMap, updated)));
  expect(instance.easeTo).not.toHaveBeenCalled();
  instance.getSource("completed").setData.mockClear();
  await act(async () => renderer.update(createElement(CourseMap, { ...updated, selectedId: "peer", focusRequest: 1 })));
  expect(instance.easeTo).toHaveBeenCalledTimes(1);
  expect(instance.easeTo.mock.lastCall[0].duration).toBeGreaterThan(500);
  expect(instance.easeTo.mock.lastCall[0].zoom).toBe(15);
  const labels = renderer.root.findAllByType("CourseCallout" as never);
  const peerCoordinate = labels.find(label => label.props.lane.id === "peer")!.props.coordinate;
  expect(instance.easeTo.mock.lastCall[0].center).toEqual(peerCoordinate);
  expect(mock.instances).toHaveLength(1);
  expect(instance.getSource("course")).toBeUndefined();
  expect(instance.getSource("completed").setData).toHaveBeenCalledTimes(1);
  await act(async () => renderer.root.findAllByType("button").find(node => node.props.children === "2D map")!.props.onClick());
  expect(instance.easeTo.mock.lastCall[0]).toMatchObject({ center: peerCoordinate, pitch: 0 });
  await act(async () => renderer.root.findAllByType("button").find(node => node.props.children === "Race overview")!.props.onClick());
  expect(instance.fitBounds.mock.lastCall[0][1][0]).toBeLessThan(.02);
  expect(instance.fitBounds.mock.lastCall[1].maxZoom).toBe(20);
  await act(async () => labels.find(label => label.props.lane.id === "you")!.props.onSelect("you"));
  expect(props.onSelect).toHaveBeenCalledWith("you");
  expect(labels).toHaveLength(2);

});

it.each(["km", "mi"])("seeks %s overview targets after loading and allows repeated targets and recentering", async unit => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const course = createRaceCourse("Corner", [[0, 0], [.01, 0], [.01, .01]]);
  const value = course.length * 1.25 / (unit === "mi" ? 1609.344 : 1000);
  const props = { course, lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 4 }], unit, selectedId: "you", focusRequest: 0, onSelect: vi.fn(), onResumeFollow: vi.fn(), followAthlete: false, distanceTarget: { value, request: 1 } };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "div" ? {} : null }); });
  const instance = mock.instances[0];
  await act(async () => instance.emit("load"));
  const target = raceCoursePosition(course, raceEffortMetres(value, unit)!).coordinate;
  expect(instance.easeTo.mock.lastCall[0]).toMatchObject({ center: target, zoom: 15, pitch: 85, duration: 0 });
  const trails = instance.getSource("completed").setData;
  trails.mockClear(); instance.easeTo.mockClear();
  await act(async () => instance.emit("movestart", { originalEvent: {} }));
  const repeated = { ...props, distanceTarget: { value, request: 2 } };
  await act(async () => renderer.update(createElement(CourseMap, repeated)));
  expect(instance.easeTo).toHaveBeenCalledOnce();
  expect(instance.easeTo.mock.lastCall[0].center).toEqual(target);
  expect(trails).not.toHaveBeenCalled();
  instance.easeTo.mockClear();
  await act(async () => renderer.update(createElement(CourseMap, { ...repeated, lanes: [{ ...props.lanes[0], value: 5 }] })));
  expect(instance.easeTo).not.toHaveBeenCalled();
  instance.easeTo.mockClear();
  await act(async () => renderer.root.findAllByType("button").find(node => node.props.children === "Recenter")!.props.onClick());
  expect(props.onResumeFollow).toHaveBeenCalledOnce();
  expect(instance.easeTo).toHaveBeenCalled();
  expect(props.onSelect).not.toHaveBeenCalled();
  expect(mock.instances).toHaveLength(1);
});

it("renders shadow-only no-card markers on shared lanes and switches selection without recreating the map", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const props = { course: createRaceCourse("Street", [[0, 0], [.02, 0]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }, { id: "peer", name: "Peer", initials: "P", value: 1 }], unit: "km", selectedId: "peer", focusRequest: 1, cardSessionKey: true, onSelect: vi.fn() };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "div" ? {} : null }); });
  await act(async () => mock.instances[0].emit("load"));
  const peer = () => renderer.root.findAllByType("CourseCallout" as never).find(node => node.props.lane.id === "peer");
  expect(peer()!.props.anchorMode).toBe("shadow");
  expect(peer()!.props.hideCard).toBe(true);
  expect(peer()!.props.selected).toBe(true);
  expect(peer()!.props.onDismiss).toBeUndefined();
  await act(async () => renderer.update(createElement(CourseMap, { ...props, selectedId: "you", focusRequest: 2 })));
  expect(peer()!.props.selected).toBe(false);
  await act(async () => renderer.update(createElement(CourseMap, { ...props, selectedId: "peer", focusRequest: 3, cardSessionKey: false })));
  expect(peer()!.props.selected).toBe(true);
  expect(mock.instances).toHaveLength(1);
});

it("mounts painted hybrid building layers and 3D racers only when stylizedHybrid is enabled", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const props = { course: createRaceCourse("NYC", [[-73.9735, 40.7681], [-73.9645, 40.7812]]), lanes: [{ id: "you", name: "You", initials: "Y", you: true, value: 0.5 }], unit: "km", selectedId: "you", focusRequest: 0, onSelect: vi.fn(), stylizedHybrid: true };
  await act(async () => { renderer = create(createElement(CourseMap, props), { createNodeMock: element => element.type === "div" ? {} : null }); });
  const instance = mock.instances[0];
  await act(async () => instance.emit("load"));
  expect(instance.setConfigProperty).toHaveBeenCalledWith("basemap", "show3dBuildings", false);
  expect(instance.setConfigProperty).toHaveBeenCalledWith("basemap", "colorLand", "#f0e5d5");
  expect(instance.getSource("houses")).toBeDefined();
  const addedLayerIds = instance.addLayer.mock.calls.map((c: any[]) => c[0]?.id);
  expect(addedLayerIds).toEqual(expect.arrayContaining(["hybrid-blocks", "hybrid-body", "hybrid-caps", "hybrid-ground", "hybrid-floors", "overtaek-hybrid-racers"]));
  expect(typeof instance.options.transformRequest).toBe("function");
  expect(instance.events.has("rotate")).toBe(false);
});
