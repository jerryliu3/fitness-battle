/**
 * Platform-agnostic Mapbox Hybrid style config & FillExtrusion layer specs.
 * Shared identically between web (`mapbox-gl`) and native (`@rnmapbox/maps`).
 *
 * Visual language adapted from avatar-race-app's Mapbox Standard Toy + Painted Walls:
 *   - Mapbox Standard owns streets, 3D landmarks, street trees, and terrain.
 *   - Mapbox's default 3D buildings are hidden (transparent colorBuildings removes 2m stubs).
 *   - Five `fill-extrusion` layers on `mapbox-streets-v8` render regional roofs & painted walls.
 */

export const HYBRID_FLOOR = 3.2;
export const HYBRID_STOREY = 4;
export const HYBRID_HOMES = 12;
export const HYBRID_TOWERS = 7;
export const HYBRID_FIRST_ZOOM = 15;
export const HYBRID_FINAL_ZOOM = 22;

export const HYBRID_GLASS_COLORS = [
  "#8fb4d0",
  "#a8c6d8",
  "#7f9fc4",
  "#9ec4c4",
  "#b9c4d6",
  "#d8cdbf",
  "#c9d6de",
] as const;

export type RegionalHabitId =
  | "america"
  | "britain"
  | "europe"
  | "south"
  | "desert"
  | "tropics"
  | "asia"
  | "north";

export interface RegionalHabit {
  id: RegionalHabitId;
  walls: readonly string[];
  caps: readonly string[];
  flat: readonly string[];
  slope: number;
  style: readonly number[];
  stuff: readonly number[];
}

export const REGIONAL_HABITS: Record<RegionalHabitId, RegionalHabit> = {
  america: {
    id: "america",
    walls: ["#e9dcc6", "#d9c9b4", "#c98f78", "#b5654f", "#cfd6dc", "#e6cfae", "#a9bcc9"],
    caps: ["#8c8794", "#7d7a88", "#a58d80", "#96a0a8"],
    flat: ["#e3dcd8", "#d5d0d8", "#ead9cf"],
    slope: 0.75,
    style: [0, 0, 3],
    stuff: [1, 0, 2],
  },
  britain: {
    id: "britain",
    walls: ["#b5654f", "#c27b62", "#e9dcc6", "#d8b48c", "#f1e8d8", "#a65a4a"],
    caps: ["#7d7a88", "#8c6a62", "#9a5f50", "#6f6d7c"],
    flat: ["#d5d0d8", "#e3dcd8"],
    slope: 0.9,
    style: [3, 3, 0],
    stuff: [2, 2, 0],
  },
  europe: {
    id: "europe",
    walls: ["#f0dfc0", "#ead0a8", "#f3e6d0", "#e2b98f", "#d9c9b4", "#eec9a4", "#dfe0d6"],
    caps: ["#c1735a", "#b5654f", "#7d7a88", "#a5604e"],
    flat: ["#d5d0d8", "#cfc8d0", "#e3dcd8"],
    slope: 0.85,
    style: [5, 4, 0, 5],
    stuff: [0, 3, 0],
  },
  south: {
    id: "south",
    walls: ["#f0c99a", "#eab98a", "#f3dcb4", "#e8a981", "#f5e8d2", "#f1d5b0", "#ffffff"],
    caps: ["#d08562", "#c97a5a", "#d99470", "#bf6f52"],
    flat: ["#eadbc8", "#e6cfba", "#f0e5d5"],
    slope: 0.75,
    style: [4, 4, 5],
    stuff: [0, 0, 3],
  },
  desert: {
    id: "desert",
    walls: ["#f0dcb4", "#ead0a0", "#f5e8d2", "#e2c08f", "#ffffff", "#ecd2ac"],
    caps: ["#d9b98c"],
    flat: ["#f0e0c2", "#ead6b4", "#f5ead6"],
    slope: 0.04,
    style: [0, 5],
    stuff: [0, 3],
  },
  tropics: {
    id: "tropics",
    walls: ["#f3dcb4", "#a9d6c4", "#f2b9a0", "#ffe3a3", "#f5f0e6", "#9fc6de", "#f0c99a"],
    caps: ["#c1735a", "#b08a78", "#93a5a8", "#a5604e"],
    flat: ["#e3dcd8", "#eadbc8", "#d8d5dc"],
    slope: 0.5,
    style: [0, 5, 6],
    stuff: [0],
  },
  asia: {
    id: "asia",
    walls: ["#f1ece2", "#e3dcd2", "#d8d5d0", "#e9d8c0", "#cfd6dc", "#c9b8a6"],
    caps: ["#6f7488", "#7d8494", "#8a7f80"],
    flat: ["#dedbe0", "#d2cfd8", "#e6e0dc"],
    slope: 0.55,
    style: [0, 5, 0],
    stuff: [4, 0],
  },
  north: {
    id: "north",
    walls: ["#c4574a", "#e8c06a", "#f1ece2", "#d9a05e", "#8fa9b8", "#e9dcc6"],
    caps: ["#5f6072", "#7a4b45", "#6f6d7c"],
    flat: ["#d5d0d8", "#dedbe0"],
    slope: 0.92,
    style: [0, 3, 4],
    stuff: [1, 0, 2],
  },
};

/** Select regional wall & roof palette for any geographic coordinate. */
export function habitIdOf(lon: number, lat: number): RegionalHabitId {
  const a = Math.abs(lat);
  if (lon < -30) return lat > 25 ? "america" : a > 30 ? "south" : "tropics";
  if (lat > 57 && lon < 60) return "north";
  if (lon < 2 && lon > -11 && lat > 49.8) return "britain";
  if (lon < 45 && lat > 45.5) return "europe";
  if (lon < 40 && lat > 35.5) return "south";
  if (lat > 12 && lat <= 38 && lon < 62) return "desert";
  if (lat > 50) return "north";
  if (lon > 110 && lat < -10) return "america";
  if ((lon > 95 && lat > 21) || (lon > 62 && lat > 33)) return "asia";
  if (lat < -22) return "south";
  return "tropics";
}

export function habitOf(lon: number, lat: number): RegionalHabit {
  return REGIONAL_HABITS[habitIdOf(lon, lat)];
}

/** Mapbox Standard basemap config bringing it into our warm toy palette (day). */
export const MAPBOX_HYBRID_TOY_LIGHT = {
  theme: "default",
  lightPreset: "day",
  colorLand: "#f0e5d5",
  colorWater: "#6cc6e4",
  colorGreenspace: "#79c08c",
  colorRoads: "#8f90ab",
  colorMotorways: "#7f80a0",
  colorTrunks: "#8889a6",
  colorCommercial: "#f0dfd6",
  colorIndustrial: "#ddd6df",
  colorEducation: "#efdcc0",
  colorMedical: "#f1d9d6",
} as const;

/** Curated twilight basemap palette for Dark Mode so ground stays calm and legible. */
export const MAPBOX_HYBRID_TOY_DARK = {
  theme: "default",
  lightPreset: "night",
  colorLand: "#1e2430",
  colorWater: "#17324a",
  colorGreenspace: "#233c36",
  colorRoads: "#394256",
  colorMotorways: "#434c63",
  colorTrunks: "#3d465c",
  colorCommercial: "#252b38",
  colorIndustrial: "#222733",
  colorEducation: "#272d3a",
  colorMedical: "#2a2836",
} as const;

/**
 * Hides Mapbox's own 3D buildings (including the 2m fallback stubs via transparent
 * colorBuildings) while keeping Mapbox's 3D landmarks, streets, and street trees.
 */
export const MAPBOX_HYBRID_OWN = {
  show3dObjects: true,
  show3dBuildings: false,
  show3dLandmarks: true,
  show3dTrees: true,
  show3dFacades: true,
  showPointOfInterestLabels: false,
  showTransitLabels: false,
  showAdminBoundaries: false,
  colorBuildings: "rgba(242, 224, 207, 0)",
  colorMode3dLandmarks: "custom",
  color3dLandmarkWalls: "#efdcc0",
  color3dLandmarkRoofs: "#c98f78",
  color3dLandmarkWindows: "#8fb0d6",
} as const;

export function hybridBasemapConfig(dark: boolean): Record<string, unknown> {
  return {
    ...(dark ? MAPBOX_HYBRID_TOY_DARK : MAPBOX_HYBRID_TOY_LIGHT),
    ...MAPBOX_HYBRID_OWN,
    ...(dark
      ? {
          color3dLandmarkWalls: "#394154",
          color3dLandmarkRoofs: "#5c4a47",
          color3dLandmarkWindows: "#f2c879",
        }
      : {}),
  };
}

/** Blend dark roof colors with warm cream so Mapbox's sun doesn't crush them. */
export function softenRoofColor(hex: string, dark = false): string {
  const mix = dark ? [46, 52, 68] : [255, 244, 232];
  const weight = dark ? 0.45 : 0.65;
  return (
    "#" +
    [1, 3, 5]
      .map((i, idx) =>
        Math.round(
          parseInt(hex.slice(i, i + 2), 16) * weight +
            mix[idx]! * (1 - weight),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export const HYBRID_BUILDING_LAYER_IDS = [
  "hybrid-blocks",
  "hybrid-body",
  "hybrid-caps",
  "hybrid-ground",
  "hybrid-floors",
] as const;

export interface HybridBuildingLayerSpec {
  id: (typeof HYBRID_BUILDING_LAYER_IDS)[number];
  type: "fill-extrusion";
  source: "houses";
  "source-layer": "building";
  slot: "middle";
  minzoom: number;
  maxzoom?: number;
  filter: unknown[];
  paint: Record<string, unknown>;
}

export interface BuildHybridLayersOptions {
  dark?: boolean;
  /** Zoom threshold where plain blocks transition to painted walls (15 desktop, 16 mobile). */
  nearZoom?: number;
  /**
   * When true, references fixed-name static facade sprites (e.g. `home0`..`home3`)
   * instead of zoom-keyed dynamic `home0-15`..`home11-22` sprites. Used on native mobile.
   */
  staticSprites?: { homes: number; towers: number };
}

/**
 * Builds the 5 Mapbox `fill-extrusion` layers for painted walls & regional roofs:
 *   1. `hybrid-blocks` — plain colored blocks far out (< nearZoom)
 *   2. `hybrid-body`   — solid core (AO=0) filling slope gaps underneath wall sprites
 *   3. `hybrid-caps`   — 2m roof cap with AO preventing wall pattern bleed on roofs
 *   4. `hybrid-ground` — ground floor starting at 0.01m (avoids Mapbox's 5m stretch)
 *   5. `hybrid-floors` — upper storeys aligned to whole FLOOR/STOREY multiples
 */
export function buildHybridBuildingLayers(
  lon: number,
  lat: number,
  options: BuildHybridLayersOptions = {},
): HybridBuildingLayerSpec[] {
  const dark = Boolean(options.dark);
  const nearZoom = options.nearZoom ?? 15;
  const h = habitOf(lon, lat);

  const idExpr = ["to-number", ["id"], 0];
  const nth = (n: number, by = 1) => [
    "%",
    ["floor", ["/", idExpr, by]],
    n,
  ];
  const deal = (list: readonly string[], by = 1) => [
    "to-color",
    ["at", nth(list.length, by), ["literal", [...list]]],
  ];
  const tall = ["coalesce", ["get", "est_height"], ["get", "height"], 6];
  const from = ["coalesce", ["get", "min_height"], 0];
  const glassy = ["all", [">", tall, 42], ["<", nth(10), 7]];
  const unit = ["case", glassy, HYBRID_STOREY, HYBRID_FLOOR];
  // Never use ["zoom"] inside `filter` — Mapbox Maps SDK v11 (iOS Metal) rejects
  // zoom expressions in layer filters. Use `minzoom` / `maxzoom` instead.
  const above = [
    "all",
    ["==", ["get", "extrude"], "true"],
    ["==", ["get", "underground"], "false"],
  ];
  const shadow = { "fill-extrusion-ambient-occlusion-intensity": 0.2 };
  const level = { ...shadow, "fill-extrusion-base-alignment": "flat" };

  // Snap to integer floor multiples so windows are never sliced in half.
  const low = ["*", unit, ["floor", ["/", from, unit]]];
  const top = ["max", ["+", low, unit], ["*", unit, ["round", ["/", tall, unit]]]];
  const first = ["case", ["==", low, 0], unit, low];

  const small = ["all", ["<", tall, 14], ["<", nth(97), h.slope * 97]];
  const wallPalette = dark
    ? h.walls.map((c) => softenRoofColor(c, true))
    : h.walls;
  const glassPalette = dark
    ? ["#3b5169", "#465c75", "#354b66", "#3e5861", "#4c586e"]
    : ["#9db9dc", "#b3c6df", "#8fb3c9", "#c4cfe4", "#a9b6d6"];
  const roofColor = [
    "case",
    small,
    deal(h.caps.map((c) => softenRoofColor(c, dark)), 3),
    deal(dark ? h.flat.map((c) => softenRoofColor(c, true)) : h.flat, 3),
  ];

  const patternExpr = (homes: unknown[], towers: string): unknown => {
    if (options.staticSprites) {
      const { homes: hc, towers: tc } = options.staticSprites;
      return [
        "case",
        glassy,
        ["concat", towers, ["to-string", nth(tc, 10)]],
        ["concat", ...homes, ["to-string", nth(hc)]],
      ];
    }
    const nameAt = (z: number) => [
      "case",
      glassy,
      ["concat", towers, ["to-string", nth(HYBRID_TOWERS, 10)], `-${z}`],
      ["concat", ...homes, ["to-string", nth(HYBRID_HOMES)], `-${z}`],
    ];
    return [
      "step",
      ["zoom"],
      nameAt(HYBRID_FIRST_ZOOM),
      ...Array.from(
        { length: HYBRID_FINAL_ZOOM - HYBRID_FIRST_ZOOM },
        (_, i) => [HYBRID_FIRST_ZOOM + 1 + i, nameAt(HYBRID_FIRST_ZOOM + 1 + i)],
      ).flat(),
    ];
  };

  const over = ["case", ["<", tall, 5], 1.2, 0.8];

  return [
    {
      id: "hybrid-blocks",
      type: "fill-extrusion",
      source: "houses",
      "source-layer": "building",
      slot: "middle",
      minzoom: 13,
      maxzoom: nearZoom,
      filter: above,
      paint: {
        ...shadow,
        "fill-extrusion-base": from,
        "fill-extrusion-height": tall,
        "fill-extrusion-color": [
          "interpolate",
          ["linear"],
          0.65,
          0,
          ["case", glassy, deal(glassPalette), deal(wallPalette)],
          1,
          roofColor,
        ],
      },
    },
    {
      id: "hybrid-body",
      type: "fill-extrusion",
      source: "houses",
      "source-layer": "building",
      slot: "middle",
      minzoom: nearZoom,
      filter: above,
      paint: {
        "fill-extrusion-ambient-occlusion-intensity": 0,
        "fill-extrusion-base": low,
        "fill-extrusion-height": ["+", top, 0.5],
        "fill-extrusion-color": roofColor,
      },
    },
    {
      id: "hybrid-caps",
      type: "fill-extrusion",
      source: "houses",
      "source-layer": "building",
      slot: "middle",
      minzoom: nearZoom,
      filter: above,
      paint: {
        ...level,
        "fill-extrusion-base": ["+", top, ["-", over, 2]],
        "fill-extrusion-height": ["+", top, over],
        "fill-extrusion-color": roofColor,
      },
    },
    {
      id: "hybrid-ground",
      type: "fill-extrusion",
      source: "houses",
      "source-layer": "building",
      slot: "middle",
      minzoom: nearZoom,
      filter: ["all", above, ["==", low, 0]],
      paint: {
        ...shadow,
        "fill-extrusion-base": 0.01,
        "fill-extrusion-height": unit,
        "fill-extrusion-pattern": patternExpr(
          [["case", ["<", tall, 9], "hut", "door"]],
          "lobby",
        ),
      },
    },
    {
      id: "hybrid-floors",
      type: "fill-extrusion",
      source: "houses",
      "source-layer": "building",
      slot: "middle",
      minzoom: nearZoom,
      filter: ["all", above, [">", top, first]],
      paint: {
        ...level,
        "fill-extrusion-base": first,
        "fill-extrusion-height": top,
        "fill-extrusion-pattern": patternExpr(["home"], "tower"),
      },
    },
  ];
}
