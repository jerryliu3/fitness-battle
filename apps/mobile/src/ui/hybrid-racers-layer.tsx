import { memo, useEffect, useMemo, useState } from "react";
import { ModelLayer, Models, ShapeSource } from "@rnmapbox/maps";
import { courseForwardHeading, type RaceCourse } from "@fitness-battle/shared";
import {
  DEFAULT_RACER_MODELS,
  HYBRID_RACER_PRESET_COUNT,
  defaultRacerModelIdForIndex,
} from "./hybrid-racer-models";
import {
  getCustomRacerGlbUri,
  subscribeCustomRacerModels,
} from "../lib/racer-glb-cache";

export interface HybridRacerCallout {
  id: string;
  coordinate: [number, number];
  metres: number;
  you?: boolean;
}

export interface HybridRacersLayerProps {
  course: RaceCourse;
  callouts: readonly HybridRacerCallout[];
  userId?: string | null;
  active: boolean;
  /** True when the 3D models are actually on-screen (`!flat && cameraZoom >= 15.6`). */
  visible: boolean;
  closeUp?: boolean;
  reduced: boolean;
  replayActive: boolean;
}

/**
 * Isolated native Mapbox `<Models>` + `<ModelLayer>` racer layer.
 * - Zero high-frequency GeoJSON re-tiling: renders a calm standing pose when
 *   stationary and a dynamic mid-stride pose only when moving (`replayActive`).
 * - Proportional street scale (`2.4`) with `modelType: "location-indicator"` and
 *   `modelOpacity: 1` so racers stay 100% opaque.
 * - Adds 180° heading offset so glTF `+Z` forward aligns with Mapbox North (`0°`).
 * - Only registers the preset `.glb` models used by the active field.
 */
export const HybridRacersLayer = memo(function HybridRacersLayer({
  course,
  callouts,
  userId,
  replayActive,
}: HybridRacersLayerProps) {
  const [customTick, setCustomTick] = useState(0);
  useEffect(() => subscribeCustomRacerModels(() => setCustomTick((t) => t + 1)), []);

  const customUri = getCustomRacerGlbUri(userId);
  const presetKey = useMemo(() => {
    const used = new Set<number>();
    callouts.forEach((lane, index) => {
      if (lane.you && customUri) return;
      used.add(
        ((index % HYBRID_RACER_PRESET_COUNT) + HYBRID_RACER_PRESET_COUNT) %
          HYBRID_RACER_PRESET_COUNT,
      );
    });
    return [...used].sort((a, b) => a - b).join(",");
  }, [callouts, customUri]);

  const models = useMemo<Record<string, string | number>>(() => {
    const next: Record<string, string | number> = {};
    if (presetKey) {
      for (const part of presetKey.split(",")) {
        const preset = Number(part);
        const standId = `racer${preset}_stand`;
        const runId = `racer${preset}_run`;
        if (DEFAULT_RACER_MODELS[standId] !== undefined) next[standId] = DEFAULT_RACER_MODELS[standId]!;
        if (DEFAULT_RACER_MODELS[runId] !== undefined) next[runId] = DEFAULT_RACER_MODELS[runId]!;
      }
    }
    if (customUri) {
      next["custom-self"] = customUri;
    }
    return next;
  }, [presetKey, customUri, customTick]);

  const geoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: callouts.map((lane, index) => ({
        type: "Feature" as const,
        id: lane.id,
        properties: {
          id: lane.id,
          modelId:
            lane.you && customUri
              ? "custom-self"
              : defaultRacerModelIdForIndex(index, replayActive),
          // Baked glTF faces +Z (South in Mapbox); +180° aligns with forward route heading.
          bearing: (courseForwardHeading(course, lane.metres) + 180) % 360,
        },
        geometry: {
          type: "Point" as const,
          coordinates: lane.coordinate,
        },
      })),
    }),
    [callouts, course, customUri, replayActive],
  );

  return (
    <>
      <Models models={models} />
      <ShapeSource id="hybrid-racers" shape={geoJson}>
        <ModelLayer
          id="hybrid-racer-models"
          slot="top"
          minZoomLevel={15.6}
          style={{
            modelId: ["get", "modelId"] as never,
            modelRotation: [0, 0, ["get", "bearing"]] as never,
            modelScale: [2.4, 2.4, 2.4] as never,
            modelOpacity: 1 as never,
            modelType: "location-indicator" as never,
            modelCastShadows: true as never,
          }}
        />
      </ShapeSource>
    </>
  );
});
