import { describe, expect, it } from "vitest";
import {
  HYBRID_BUILDING_LAYER_IDS,
  buildHybridBuildingLayers,
  habitIdOf,
  habitOf,
  hybridBasemapConfig,
  softenRoofColor,
} from "./mapbox-hybrid-style";

describe("mapbox-hybrid-style", () => {
  it("resolves regional palettes deterministically across major cities", () => {
    expect(habitIdOf(-73.97, 40.77)).toBe("america"); // NYC
    expect(habitIdOf(-122.42, 37.77)).toBe("america"); // SF
    expect(habitIdOf(-0.12, 51.5)).toBe("britain"); // London
    expect(habitIdOf(6.14, 46.2)).toBe("europe"); // Geneva
    expect(habitIdOf(12.49, 41.89)).toBe("south"); // Rome
    expect(habitIdOf(139.69, 35.69)).toBe("asia"); // Tokyo
    expect(habitIdOf(151.21, -33.86)).toBe("america"); // Sydney
    expect(habitIdOf(10.75, 59.91)).toBe("north"); // Oslo
    expect(habitOf(-73.97, 40.77).walls.length).toBeGreaterThan(3);
  });

  it("hides Mapbox default 3D buildings and stubs while keeping landmarks", () => {
    const light = hybridBasemapConfig(false);
    const dark = hybridBasemapConfig(true);
    expect(light.show3dBuildings).toBe(false);
    expect(light.show3dLandmarks).toBe(true);
    expect(light.colorBuildings).toBe("rgba(242, 224, 207, 0)");
    expect(light.lightPreset).toBe("day");
    expect(dark.lightPreset).toBe("night");
    expect(dark.colorLand).not.toBe(light.colorLand);
  });

  it("builds all 5 fill-extrusion layers with valid ground base >= 0.01m", () => {
    const webLayers = buildHybridBuildingLayers(-73.97, 40.77, { nearZoom: 15 });
    expect(webLayers.map((l) => l.id)).toEqual([...HYBRID_BUILDING_LAYER_IDS]);
    const ground = webLayers.find((l) => l.id === "hybrid-ground")!;
    expect(ground.paint["fill-extrusion-base"]).toBe(0.01);
    expect(Array.isArray(ground.paint["fill-extrusion-pattern"])).toBe(true);

    const nativeLayers = buildHybridBuildingLayers(-73.97, 40.77, {
      nearZoom: 16,
      staticSprites: { homes: 4, towers: 3 },
    });
    const floors = nativeLayers.find((l) => l.id === "hybrid-floors")!;
    expect(floors.minzoom).toBe(16);
    expect((floors.paint["fill-extrusion-pattern"] as unknown[])[0]).toBe("case");
  });

  it("softens roof colors into valid 6-digit hex strings", () => {
    expect(softenRoofColor("#8c8794", false)).toMatch(/^#[0-9a-f]{6}$/);
    expect(softenRoofColor("#8c8794", true)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
