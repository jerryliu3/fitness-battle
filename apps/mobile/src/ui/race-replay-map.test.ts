import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReplayCourse } from "@fitness-battle/shared";
import { ReplayMap } from "./race-replay-map";

vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable", StyleSheet: { absoluteFill: {} } }));
vi.mock("../appearance", () => ({ useAppTheme: () => ({ mode: "light", colors: {} }) }));
vi.mock("../lib/env", () => ({ mobileEnv: { mapboxAccessToken: "test" } }));
vi.mock("./section", () => ({ AppText: "AppText" }));
vi.mock("./map-attribution", () => ({ MapAttribution: "MapAttribution" }));
vi.mock("@rnmapbox/maps", () => ({
  default: { setAccessToken: vi.fn() },
  MapView: "MapView", Camera: "Camera", StyleImport: "StyleImport", ShapeSource: "ShapeSource",
  LineLayer: "LineLayer", CircleLayer: "CircleLayer", MarkerView: "MarkerView",
}));

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

it("applies a complete camera pose, respects gestures, and restores the field when the target is absent", async () => {
  const camera = { setCamera: vi.fn() };
  const course: ReplayCourse = { points: [[0, 0, 0], [0.02, 0, 2000]], sourceUrl: "", attribution: "" };
  const view = (longitude: number | null, followId: number | null = 1) => createElement(ReplayMap, {
    course, focused: 1, tracked: [1], followId, tilted: true, overlayTop: 60, overlayBottom: 100,
    profileId: null, profile: null, onSelect: vi.fn(), onError: vi.fn(),
    features: { type: "FeatureCollection", features: longitude === null ? [] : [{
      type: "Feature", id: 1, geometry: { type: "Point", coordinates: [longitude, 0] },
      properties: { id: 1, distanceM: 1000 },
    }] },
  });

  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(view(0.01), {
      createNodeMock: element => element.type === "Camera" ? camera : null,
    });
  });
  try {
    await act(async () => renderer.root.findByType("View" as never).props.onLayout({
      nativeEvent: { layout: { width: 400, height: 500 } },
    }));
    const map = renderer.root.findByType("MapView" as never);
    await act(async () => map.props.onDidFinishLoadingMap());
    expect(camera.setCamera).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      centerCoordinate: [0.01, 0], pitch: 55, heading: 90, zoomLevel: 14, animationMode: "none", animationDuration: 0,
    }));

    await act(async () => renderer.update(view(0.01)));
    expect(camera.setCamera).toHaveBeenCalledTimes(1);

    await act(async () => map.props.onCameraChanged({ gestures: { isGestureActive: true } }));
    await act(async () => renderer.update(view(0.012)));
    expect(camera.setCamera).toHaveBeenCalledTimes(1);

    await act(async () => map.props.onMapIdle());
    expect(camera.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({ centerCoordinate: [0.012, 0], pitch: 55 }));

    await act(async () => renderer.update(view(null)));
    expect(camera.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({ bounds: expect.any(Object), heading: 0, pitch: 0 }));

    await act(async () => renderer.update(view(0.015)));
    expect(camera.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({ centerCoordinate: [0.015, 0], zoomLevel: 14 }));
  } finally {
    await act(async () => renderer.unmount());
  }
});

it("moves the followed runner and camera between bulk field updates", async () => {
  const camera = { setCamera: vi.fn() };
  const frames = new Map<number, FrameRequestCallback>();
  let sequence = 0;
  let clock = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const sample = (id: number, time: number) => ({
    type: "Feature" as const, id, properties: { id, distanceM: time },
    geometry: { type: "Point" as const, coordinates: [time / 100_000, 0] as [number, number] },
  });
  const features = { type: "FeatureCollection" as const, features: [sample(1, 1000), sample(2, 900)] };
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(ReplayMap, {
      course: { points: [[0, 0, 0], [0.02, 0, 2000]], sourceUrl: "", attribution: "" },
      features, focused: 1, tracked: [1], followId: 1, tilted: false,
      profileId: null, profile: null, onSelect: vi.fn(), onError: vi.fn(), overlayTop: 60, overlayBottom: 100,
      motion: { running: true, readTime: () => clock, sample },
    }), { createNodeMock: element => element.type === "Camera" ? camera : null });
  });
  try {
    await act(async () => renderer.root.findByType("View" as never).props.onLayout({ nativeEvent: { layout: { width: 400, height: 500 } } }));
    await act(async () => renderer.root.findByType("MapView" as never).props.onDidFinishLoadingMap());
    for (const time of [1020, 1040, 1060]) {
      clock = time;
      await act(async () => {
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach(callback => callback(time));
      });
      const coordinate = sample(1, time).geometry.coordinates;
      expect(renderer.root.findByType("MarkerView" as never).props.coordinate).toEqual(coordinate);
      expect(camera.setCamera).toHaveBeenLastCalledWith(expect.objectContaining({ centerCoordinate: coordinate }));
      expect(renderer.root.findAllByType("ShapeSource" as never).find(source => source.props.id === "race-runners")!.props.shape).toBe(features);
    }
  } finally {
    await act(async () => renderer.unmount());
  }
});
