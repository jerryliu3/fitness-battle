import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@rnmapbox/maps", () => ({
  default: { setAccessToken: vi.fn() },
  MapView: "MapView",
  Camera: "Camera",
  StyleImport: "StyleImport",
  ShapeSource: "ShapeSource",
  LineLayer: "LineLayer",
  CircleLayer: "CircleLayer",
  SymbolLayer: "SymbolLayer",
}));

vi.mock("../lib/env", () => ({ mobileEnv: { mapboxAccessToken: "pk.test" } }));
vi.mock("../theme", () => ({
  useThemeColors: () => ({
    podiumGold: "#f00",
    white: "#fff",
  }),
}));
vi.mock("../ui/use-local-light-preset", () => ({ useLocalLightPreset: () => "day" }));
vi.mock("../ui/use-scene-active", () => ({ useSceneActive: () => true }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));

import type { AtlasRoute, LngLat } from "@fitness-battle/shared";
import ActivityAtlasMap from "./activity-atlas-map";

const route: AtlasRoute = {
  activity: {
    id: "a1",
    sport: "running",
    startedAt: "2026-12-01T12:00:00Z",
    distanceM: 5000,
    movingSec: 1800,
    avgHr: 145,
    verified: true,
    source: "strava",
    summaryPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
  },
  lines: [[[-73.99, 40.73], [-73.98, 40.74]]],
};

describe("ActivityAtlasMap", () => {
  it("seeds the camera at the provided initial frame instead of globe zoom", () => {
    const initialCamera = { center: [-73.985, 40.735] as LngLat, zoom: 11.4 };
    let renderer: ReactTestRenderer;
    act(() => {
      renderer = create(
        createElement(ActivityAtlasMap, {
          routes: [route],
          raceRoutes: [],
          selectedRaceRoute: "",
          onSelectRaceRoute: () => {},
          pins: [],
          layer: "activities",
          profile: null,
          initialCamera,
          target: null,
          selected: null,
          onSelect: () => {},
          raceId: "",
          replay: "idle",
          onReplayFinish: () => {},
          onSelectRace: () => {},
          onCameraIdle: () => {},
          paddingTop: 120,
          paddingBottom: 180,
          ornamentBottom: 160,
          onMapPress: () => {},
          onClusterPress: () => {},
          onError: () => {},
        }),
      );
    });
    const defaults = renderer!.root.findByType("Camera" as never).props.defaultSettings;
    expect(defaults.centerCoordinate).toEqual(initialCamera.center);
    expect(defaults.zoomLevel).toBe(initialCamera.zoom);
    expect(defaults.zoomLevel).toBeGreaterThan(3);
  });
});